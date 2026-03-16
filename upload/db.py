import json
import time

from next_plaid_client import IndexConfig, NextPlaidClient
from tqdm import tqdm


def main():
    """
    Loads data from source JSON to the `next-plaid` vector db.
    Assumes that the `next-plaid` docker container is running
    and that a volume at `lds-search/next-plaid` exists.
    """

    client = NextPlaidClient("http://localhost:8080", timeout=3000)

    # Create a fresh index
    client.delete_index("docs")
    client.create_index("docs", IndexConfig(nbits=4))

    books = {
        "bom": "Book of Mormon",
        "dc": "Doctrine & Covenants",
        "pgp": "Pearl of Great Price",
        "nt": "New Testament",
        "ot": "Old Testament",
        "gc": "General Conference",
    }

    chunk_size = 100
    for abbr, library in books.items():
        print(f"Processing {library}...")
        with open(f"{abbr}.json", "r") as b:
            verses_data = json.load(b)

        verses_list = [
            [v["reference"], v["text"], v["url"]] for v in verses_data["verses"]
        ]

        loop = tqdm(total=len(verses_list) // chunk_size, position=0, leave=True)
        for i in range(0, len(verses_list), chunk_size):
            chunk = verses_list[i : i + chunk_size]

            documents = [item[1] for item in chunk]
            metadata = [
                {
                    "Library": library,
                    "Reference": item[0],
                    "Text": item[1],
                    "url": item[2],
                }
                for item in chunk
            ]

            try:
                client.add(
                    "docs",
                    documents=documents,
                    metadata=metadata,
                )
            except Exception as e:
                if "Update queue full" in str(e):
                    tqdm.write("Queue full, sleeping for 90 seconds...")
                    time.sleep(90)
                    client.add(
                        "docs",
                        documents=documents,
                        metadata=metadata,
                    )
                else:
                    tqdm.write(f"Failed on {library} chunk {i // chunk_size}: {e}")

            loop.update()


if __name__ == "__main__":
    main()
