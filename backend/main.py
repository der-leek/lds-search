import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Optional, List
from next_plaid_client import NextPlaidClient, SearchParams

app = FastAPI()

# Configuration
NEXT_PLAID_URL = os.getenv("NEXT_PLAID_URL", "http://next_plaid:8080")
INDEX_NAME = "docs"

client = NextPlaidClient(NEXT_PLAID_URL, timeout=3000)


class SearchRequest(BaseModel):
    query: str
    limit: int = 250
    search_type: str = "semantic"  # 'semantic' or 'keyword'
    library: Optional[List[str]] = None
    reference: Optional[List[str]] = None


@app.post("/search")
async def search(req: SearchRequest):
    top_level_conditions = []
    filter_params = []

    if req.library and len(req.library) > 0:
        library_conditions = []
        for lib in req.library:
            library_conditions.append("Library LIKE ?")
            filter_params.append(f"%{lib}%")
        top_level_conditions.append("(" + " OR ".join(library_conditions) + ")")

    if req.reference and len(req.reference) > 0:
        ref_conditions = []
        for ref in req.reference:
            ref_conditions.append("Reference LIKE ?")
            filter_params.append(f"%{ref}%")
        top_level_conditions.append("(" + " OR ".join(ref_conditions) + ")")

    if req.search_type == "keyword":
        top_level_conditions.append("(Text LIKE ?)")
        filter_params.extend([f"%{req.query}%"])

    filter_condition = (
        " AND ".join(top_level_conditions) if top_level_conditions else None
    )

    try:
        results = client.search(
            INDEX_NAME,
            [req.query],
            params=SearchParams(top_k=req.limit),
            filter_condition=filter_condition,
            filter_parameters=filter_params if filter_params else None,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    if not results or not results.results or not results.results[0].metadata:
        return []

    # Format results
    search_results = results.results[0]
    formatted_results = []

    for i, metadata in enumerate(search_results.metadata):
        formatted_results.append(
            {
                "reference": metadata.get("Reference", "Unknown"),
                "text": metadata.get("Text", ""),
                "url": metadata.get("url", ""),
            }
        )

    return formatted_results
