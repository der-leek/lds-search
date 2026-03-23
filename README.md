# [Smart Gospel Search](https://scriptures.ashbybase.click)

## Copyright Notice
**This repository may not be used for commercial purposes.** When the Church grants explicit approval for the use of its content in this project, the JSON source files will be shared in `uploads/`. These files will be subject to the Church's [copyright policy](https://www.churchofjesuschrist.org/legal/terms-of-use?lang=eng&country=go). All other content (source code, documentation, etc.) is open under the MIT license. 

## Report
This project is a specialized search engine for the LDS Standard Works and General Conference corpuses. It leverages **ColBERT (Contextualized Late Interaction over BERT)** via the NextPlaid engine to provide semantic search capabilities that go beyond simple keyword matching. 

While keyword search is useful for retrieving specific content, the Church's Gospel Library is vast and contains significant portions of archaic language. It can be challenging to remember content verbatim. Thus, my previous experiences with keyword search have been largely underwhelming. Similarly, traditional semantic search compresses the content of an entire document into a single, lossy vector embedding. This often results in poor retrieval quality and disappointing search results. Late-interaction is an emerging technique in information retrieval that seeks to resolve both of these challenges by utilizing a transformer-based language model (`answerai-colbert-small-v1-onnx`) to produce multi-vector embeddings for the documents in the project's database. As a machine learning researcher, I am interested in applying the latest methods to solve challenging problems like these. Furthermore, this project is more than an intellectual exercise: an upgraded semantic search experience is of significant value to me, as it significantly improves my personal study of the scriptures.

Building this search engine was a fulfilling learning experience that taught me about the latest in information retrieval and deploying software systems at scale. Below are the primary takeaways from the development process:
  - A deeper understanding of late-interaction vector search, as implemented by NextPlaid.
  - How to deploy my application to the public internet from a home server, including port forwarding and https certification via Caddy.
  - How to responsibly orchestrate the development of a repository through GitHub Copilot while maintaining investment in and comprehension of the codebase.
  - The process of implementing an information retrieval pipeline: 
    - Frontend design via React/Vite.
    - Backend implementation with FastAPI.
    - Semantic search through NextPlaid.
    - Deployment as a portable `docker-compose` application.

Explanations of failover strategy, scaling characteristics, performance characteristics, authentication, concurrency, etc. can be found in the [System Design](#system-design) section, and explanations of the data model, in addition to the technology behind NextPlaid, can be found in the [Data Modeling](#data-modeling) section.

![](images/lds-search.gif)

### Worklog

| **Date**  | **Time Worked** | **Notes**                                                                               |
| --------- | --------------- | --------------------------------------------------------------------------------------- |
| 1/10/26   | 2 hours         | Drafting idea                                                                           |
| 1/17/26   | 2 hours         | Acquiring/embedding source files                                                        |
| 1/22/26   | 3 hours         | Trying sentence transformers + qdrant + ollama for search stack                         |
| 2/7/26    | 3 hours         | Researching docker-compose, caddy                                                       |
| 2/11/26   | 5 hours         | Drafting frontend, backend, search integration                                          |
| 2/21/26   | 6 hours         | Purchasing domain, deploying to home server, realizing lossy embeddings won't cut it :/ |
| 3/7/26    | 4 hours         | Researching into late-interaction models; replacing entire search stack with NextPlaid  |
| 3/11/26   | 3 hours         | Deploying to home server with NextPlaid                                                 |
| 3/14/26   | 3 hours         | Refining UI; adding deep links to results                                               |
| 3/16/26   | 4 hours         | Publishing project; finishing writeup                                                   |
| **Total** | **35 hours**    |                                                                                         |



## Deployment
1. Clone repo
2. Create next-plaid folder
3. Start the project
    ```sh
    docker-compose up -d --build
    ```
4. Obtain source files
   - Source `bom.json`, `dc.json`, `pgp.json`, `nt.json`, and `ot.json` from [`scripures-json`](https://github.com/bcbooks/scriptures-json/tree/master/flat).
   - Source `gc.json` from the [Church Gospel Library](https://churchofjesuschrist.org/study/general-conference) using `upload/scrape_conference.py`.
5. Populate the database **for personal use only**
    ```sh
    pip install next-plaid-client
    python upload/db.py
    ```
6. Access Smart Gospel Search at http://localhost



## System Design
### **Core System Architecture**
The system follows a classic N-tier architecture containerized with Docker:
* **Data Tier**: Raw JSON files and a persistent vector index (`next-plaid`).
* **Ingestion Tier**: A Python-based API upload process (`db.py`).
* **Logic Tier**: A FastAPI backend providing a search abstraction layer.
* **Presentation Tier**: A React-based single-page application served via `Nginx`.
* **Infrastructure**: Self-hosted with Caddy providing `https` and acting as a reverse proxy/gateway.

![](images/topical_guide_architecture.svg)

### **Technical Details**
#### **Raw Data (Root `.json` Files)**
`bom.json`, `nt.json`, `ot.json`, `dc.json`, `pgp.json`, and `gc.json` store the corpus.
* **Structure**: Each file contains a list of verses/paragraphs with `reference`, `text`, and `url`.
* **Function**: These are the "Source of Truth." During ingestion, they are parsed and transformed into document-metadata pairs.

#### **Ingestion System (`db.py`)**
* **Technology**: `next_plaid_client` Python SDK.
* **Mechanism**: Indexes the entire corpus in chunks of 100.
* **Logic**: It maps scripture verses to the ColBERT index. It includes error handling for "Update queue full," which is a common bottleneck in vector databases during high-concurrency ingestion. This is especially useful for weaker (dual-core) servers.

#### **Vector Search Engine (`next-plaid/`)**
* **Core Engine**: `ghcr.io/lightonai/next-plaid` (CPU version).
* **Model**: `answerai-colbert-small-v1-onnx`. ColBERT is unique because it stores token-level embeddings, allowing for "late interaction" which preserves more semantic nuance than single-vector embeddings.
* **Storage**: 
    * `.npy` files (`centroids`, `codes`, `residuals`): These represent the compressed vector space using Product Quantization (PQ).
    * `metadata.db`: An SQLite database inside the `next-plaid` volume. This is where the `Library` and `Reference` fields are stored and queried using SQL-like filtering.

#### **Backend API (`backend/`)**
* **main.py**: A FastAPI service.
* **Search Logic**: It translates the frontend's `SearchRequest` into a complex `NextPlaidClient.search()` call. It dynamically builds SQL `LIKE` conditions for the metadata filter (e.g., `Library LIKE ?`). 
* **Keyword vs. Semantic**: It supports "keyword" mode by forcing a `Text LIKE ?` filter on the metadata database, effectively bypassing the vector search when requested.
* **Base Image (`python:3.11-slim`)**: Uses the slim variant of Python 3.11, which excludes many standard packages and header files not needed for running a FastAPI app. This keeps the image size small.
	* **Dependency Management**: 
	    * Copies requirements.txt first and runs `pip install` before copying the rest of the code. This is a **Docker best practice**: it leverages layer caching so that if you change your code but not your dependencies, Docker doesn't have to re-install the packages during the build.
	    * Prevents pip from saving `.whl` files inside the container, further reducing image size.
	* **Runtime**: It uses `uvicorn` to serve the FastAPI app. By binding to `0.0.0.0`, it ensures the service is reachable from other containers (like Caddy) within the Docker network.

#### **Frontend (`frontend/`)**
* **Tech Stack**: React + Vite + Tailwind CSS + Lucide Icons.
* **UI Logic**: Handles state for multiple filters (Library and Reference). It performs a `POST` to `/api/search` and renders results with deep links back to the official church website.
* **Multi-Stage Build:** Industry standard for modern web frameworks like React/Vite. It separates the environment needed to build the code from the environment needed to serve it.
	* **Stage 1: `node:18-alpine`**
		* Uses a Node.js environment to install dependencies and compile the JSX/Tailwind code into static assets (HTML, JS, CSS).
		* Triggers Vite to bundle the application into the `/dist` folder.
	- **Stage 2: `nginx:alpine`**
		* Reaches back into the Node stage, grabs *only* the compiled static files, and places them in Nginx's HTML directory.
		* The bulky `node_modules` and Node runtime are discarded, resulting in a tiny final image (usually <30MB) that only contains the Nginx binary and static files.

#### **Infrastructure**
* **`docker-compose.yml`**: Defines the network on which `next-plaid`, `backend`, and `frontend` communicate, . `next-plaid` uses an ONNX model in `int8` mode, which is highly optimized for CPU usage.
* **`Caddyfile`**: Routes `/api/*` to the backend and everything else to the frontend. It provides a clean single-entry point. Additionally, it communicates with LetsEncrypt to serve all content over https.

![](images/topical_guide_search_flow.svg)

### **Performance, Security & Scaling**
* **Scaling**: Because the compiled images are small and stateless, one can easily spin up multiple instances of the backend or frontend behind a load balancer (like `Caddy` or `Nginx`) almost instantaneously. However, `next-plaid` does not natively scale horizontally, meaning that data distribution and federated search must be implemented manually.
* **Security**: The use of `slim` backend and `alpine` frontend images reduces the attack surface by removing unnecessary shell utilities and libraries that could be exploited.
* **Ingestion Latency**: The `db.py` script is single-threaded and uses a `sleep(90)` when the queue is full. This is a massive bottleneck for real-time updates, though acceptable for a static corpus.
* **Filter Complexity**: The backend uses `LIKE %term%` queries on SQLite. While fine for thousands of verses, this will become slow (O(N) scan) once the metadata table hits millions of rows without specialized Full-Text Search (FTS) indexing.

### **4. Durability & Recoverability**
* **Durability**: Data is persisted in the next-plaid volume. If the container dies, the index remains. However, there is no built-in backup/snapshot mechanism visible.
* **Recoverability**: The system is designed for **"Reproducible State."** Since the raw data is in the root JSON files, the entire search index can be reconstructed from scratch by running `python db.py`. This gives it high recoverability but low RTO (Recovery Time Objective) because re-indexing takes time.

### **5. Cost-to-Customer Ratios**
* **Computational Cost**: Extremely low. By using `int8` ONNX models on CPU, the system avoids expensive GPU requirements. It is currently running on a 2017 MacBook Air (dual-core, 8GB RAM).
* **Storage Cost**: Moderate. ColBERT indexes are heavy. For the current corpus, it's around 2GB. This is currently sustainable but will quickly become less-so as more conference talks are added to the corpus.
* **Efficiency**: Because the search is performed locally rather than via an API (like OpenAI Embeddings), the **marginal cost per search is zero**. This is ideal for high-traffic public tools.

### **6. Summary**

| Feature             | Implementation                                           |
| :------------------ | :------------------------------------------------------- |
| **Search Paradigm** | Semantic (ColBERT Late Interaction) + Keyword (SQL LIKE) |
| **Model**           | `answerai-colbert-small-v1` (ONNX optimized)             |
| **Database**        | `Next-Plaid` (Vector) + `SQLite` (Metadata)              |
| **Proxy**           | Caddy                                                    |
| **Orchestration**   | Docker Compose                                           |



## Data Modeling
### Data Source
The source text for the standard works and general conference corpus (April 1971 - October 2025) was scraped from churchofjesuschrist.org/study and organized into JSON source files.
* **Scope:** For the standard works, each verse represents its own document. For general conference talks, a document is composed of a single paragraph from the given talk.
* **Structure**: Each file contains a list of verses/paragraphs with `reference`, `text`, and `url`.
* **Function**: During ingestion, they are parsed and transformed into document-metadata pairs.

### What is PLAID 
PLAID stands for **P**erformance-optimized **LA**te **I**nteraction **D**river. [Formalized](https://arxiv.org/pdf/2205.09707) by researchers at Stanford, the main idea is to perform the following:
1. Store a large number of semantically significant (~300) token embeddings per document
2. Take the maximally similar document token for each query token, then sum (MaxSim)
3. Rank and return documents based on their MaxSim score

![MaxSim](https://cdn.prod.website-files.com/6668dab2882cdb0ec42fe47e/698b470f04f0605a5d717966_30b4504e.png)

This project makes use of a recent open-source contribution, LightOn's NextPlaid, that builds on the idea of PLAID and optimizes it for production scenarios.

### NextPlaid
*"Traditional vector databases often miss the 'needle' because they only index the 'haystack.' NextPlaid’s multi-vector approach preserves the fine-grained details within a document, allowing for matches on specific, granular information that a single-vector representation would typically obscure. This ability to match outside the broad strokes of a document increases the overall accuracy of RAG search. Consequently, the LLM is fed a higher-signal context, enabling it to answer with greater precision and fewer tokens, making the entire system significantly more frugal for enterprise-scale operations. ... LightOn NextPlaid bridges this gap. It is a robust, lightweight and production-ready multi-vector database written in Rust and optimized for CPUs. ... NextPlaid is the API-first serving layer designed for live environments."* (This quote and the following figures were sourced from the [`NextPlaid Release`](https://www.lighton.ai/lighton-blogs/introducing-lighton-nextplaid))

#### How NextPlaid Functions at Scale
Performing MaxSim search over billions of tokens across millions of documents is simply computationally intractable. NextPlaid incorporates the following innovations to solve this problem:

1. The system encodes each semantically meaningful token in each document through a late-interaction model like ColBERT. These embeddings are clustered via K-means.
2. To reduce embedding size, NextPlaid stores only compressed token residual (centroid vector - token vector) for each token.

![Embedding Representation](https://cdn.prod.website-files.com/6668dab2882cdb0ec42fe47e/698b470f04f0605a5d71796f_6cb939b0.png)

1. Finally, to link documents to centroids, the system generates an IVF index mapping between cluster centroid vectors and a list of document IDs.

![NextPlaid Structure](https://cdn.prod.website-files.com/6668dab2882cdb0ec42fe47e/698b470f04f0605a5d717963_70bb8159.png)

1. For each query, NextPlaid performs a two-level search: first among centroids to filter a subset of the database which might contain relevant documents, then through all token vectors in the centroid.

![NextPlaid Querying](https://cdn.prod.website-files.com/6668dab2882cdb0ec42fe47e/698b470f04f0605a5d71796c_40e515d6.png)

1. Additionally, NextPlaid supports SQLite filtering to allow for more granular search. 

![NextPlaid Filtering](https://cdn.prod.website-files.com/6668dab2882cdb0ec42fe47e/698b470f04f0605a5d717975_ca789c08.png)

1. To maximize throughput, NextPlaid is built on a Rust-based, CPU-optimized framework, and an ONNX runtime is bundled into the container to natively support query encoding. Furthermore, vector indices are memory-mapped from disk, meaning that **the entire database does not need to be loaded in memory** during operation.
2. This system is optimized for concurrency but does not natively support horizontal scaling. For truly massive information stores, documents must be manually distributed between db nodes, and queries must be processed using federated search. This is a significant limitation of NextPlaid, but the massive improvement it provides over standard vector databases makes the inconvenience worth the effort.

![NextPlaid Runtime](https://cdn.prod.website-files.com/6668dab2882cdb0ec42fe47e/698b470f04f0605a5d717978_21ec3a10.png)

