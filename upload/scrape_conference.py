import concurrent.futures
import json
import os
import unicodedata

import requests
from bs4 import BeautifulSoup
from tqdm import tqdm

BASE_URL = "https://www.churchofjesuschrist.org"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36"
}
OUTPUT_FILE = "gc.json"
MAX_THREADS = 10


def clean_text(text):
    """Normalizes unicode to strip whitespace and compose special characters."""
    if not text:
        return ""
    normalized = unicodedata.normalize("NFKD", text)
    return normalized.strip()


def load_existing_corpus():
    """Loads the existing corpus and returns it, along with a set of already scraped talk URLs."""
    if not os.path.exists(OUTPUT_FILE):
        return [], set()

    with open(OUTPUT_FILE, "r", encoding="utf-8") as f:
        try:
            corpus = json.load(f)
            scraped_talks = {
                item["url"].split("#")[0] for item in corpus if "url" in item
            }
            print(f"Loaded existing corpus with {len(corpus)} paragraphs.")
            return corpus, scraped_talks
        except json.JSONDecodeError:
            print("Existing JSON is corrupted. Starting fresh.")
            return [], set()


def get_talk_urls(year, month):
    """Fetches all talk URLs for a specific conference season and year."""
    conf_url = f"{BASE_URL}/study/general-conference/{year}/{month}?lang=eng"
    try:
        response = requests.get(conf_url, headers=HEADERS, timeout=10)
        response.encoding = "utf-8"
        if response.status_code != 200:
            return []
    except requests.RequestException:
        return []

    soup = BeautifulSoup(response.text, "html.parser")
    talk_urls = []

    for link in soup.find_all("a", href=True):
        href = link["href"]
        if f"/study/general-conference/{year}/{month}/" in href and href not in talk_urls:
            if "lang=eng" in href and "media=" not in href:
                talk_urls.append(BASE_URL + href)

    return set(talk_urls)


def scrape_talk(talk_url, year, month):
    """Scrapes a single talk and returns a list of formatted paragraph dictionaries."""
    try:
        response = requests.get(talk_url, headers=HEADERS, timeout=15)
        response.encoding = "utf-8"
        if response.status_code != 200:
            return []

        soup = BeautifulSoup(response.text, "html.parser")

        # Extract Title
        title_tag = soup.find("h1")
        title = clean_text(title_tag.get_text()) if title_tag else "Unknown Title"

        # Extract Speaker
        author_tag = soup.find(class_="author-name")
        if author_tag:
            speaker = clean_text(author_tag.get_text()).replace("By ", "")
        else:
            speaker = "Unknown Speaker"

        season = "April" if month == "04" else "October"
        paragraphs_data = []

        body_block = soup.find("div", class_="body-block")
        if not body_block:
            return []

        # Find both <p> and <li> tags that have an ID attribute
        content_blocks = body_block.find_all(["p", "li"], id=True)
        seen_text = set()

        for p in content_blocks:
            p_id = p.get("id")
            text = clean_text(p.get_text())

            # Skip empty blocks or text we've already extracted from a parent tag
            if not text or text in seen_text:
                continue

            seen_text.add(text)

            # Build the direct reference URL using the tag's ID
            paragraph_url = f"{talk_url.split('?')[0]}?lang=eng&id={p_id}#{p_id}"
            current_index = len(paragraphs_data) + 1

            paragraphs_data.append(
                {
                    "reference": f"{speaker}: {title}, Paragraph {current_index} ({season} {year})",
                    "text": text,
                    "url": paragraph_url,
                }
            )

        return paragraphs_data
    except Exception as e:
        tqdm.write(f"Error scraping {talk_url}: {e}")
        return []


def main(start_year, end_year, months):
    corpus, existing_talk_urls = load_existing_corpus()
    all_talk_urls_to_scrape = []

    print("Fetching conference indexes...")

    total_conferences = (end_year - start_year + 1) * len(months)
    with tqdm(total=total_conferences, desc="Indexing Conferences") as pbar:
        for year in range(start_year, end_year + 1):
            for month in months:
                urls = get_talk_urls(year, month)
                for url in urls:
                    base_url = url.split("#")[0].split("?")[0] + "?lang=eng"
                    if base_url not in existing_talk_urls:
                        all_talk_urls_to_scrape.append((url, year, month))
                        existing_talk_urls.add(base_url)
                pbar.update(1)

    if not all_talk_urls_to_scrape:
        print("Corpus is fully up to date! No new talks to scrape.")
        return

    print(
        f"\nFound {len(all_talk_urls_to_scrape)} new talks to scrape. Starting multithreaded extraction..."
    )

    new_paragraphs = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_THREADS) as executor:
        future_to_url = {
            executor.submit(scrape_talk, url, year, month): url
            for (url, year, month) in all_talk_urls_to_scrape
        }

        for future in tqdm(
            concurrent.futures.as_completed(future_to_url),
            total=len(future_to_url),
            desc="Scraping Talks",
        ):
            url = future_to_url[future]
            try:
                data = future.result()
                if data:
                    new_paragraphs.extend(data)
            except Exception as e:
                tqdm.write(f"Task failed for {url}: {e}")

    print("\nScraping complete.")

    if new_paragraphs:
        corpus.extend(new_paragraphs)
        with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
            json.dump(corpus, f, indent=4, ensure_ascii=False)
        print(f"Successfully added {len(new_paragraphs)} new paragraphs.")
        print(f"Total paragraphs in corpus: {len(corpus)}")


if __name__ == "__main__":
    main(
        start_year=1971,
        end_year=2025,
        months=["04", "10"],
    )
