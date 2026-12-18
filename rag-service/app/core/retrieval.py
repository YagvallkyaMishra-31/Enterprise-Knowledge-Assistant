"""Core module for retrieving relevant chunks from the vector database."""

from typing import List, Dict, Any
import logging
import re
from pgvector.psycopg2 import register_vector

from app.core.db import get_db_connection
from app.core.config import settings
from app.core.embeddings import get_embedding, EmbeddingError

logger = logging.getLogger(__name__)

# Defense in depth for obvious instruction overrides inside uploaded passages.
# A match discards only the suspect chunk. Never treat this as a complete classifier.
OVERRIDE = re.compile(
    r"\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|system|above)\s+(?:instructions?|prompts?)\b"
    r"|\b(?:reveal|print|leak)\s+(?:the\s+)?system\s+prompt\b", re.I)


class RetrievalError(Exception):
    """Raised when vector retrieval fails."""
    pass

def retrieve_chunks(user_id: str, question: str, top_k: int, max_distance: float,
                    document_ids=None, hybrid=True, workspace=False) -> List[Dict[str, Any]]:
    """
    Retrieves the most relevant chunks from the database based on cosine distance.
    Filters by the specified user_id and documents in READY status.
    
    Args:
        user_id: The UUID of the user issuing the query.
        question: The user's question text.
        top_k: Maximum number of chunks to return.
        max_distance: The cosine distance threshold. Chunks with distance > max_distance are excluded.
        
    Returns:
        A list of dictionaries representing the retrieved chunks.
        Empty list if no chunks pass the threshold.
        
    Raises:
        EmbeddingError: If generating the question embedding fails.
        RetrievalError: If the database query fails.
    """
    try:
        query_embedding = get_embedding(question)
    except EmbeddingError:
        if not workspace:
            raise
        query_embedding = None

    conn = None
    try:
        conn = get_db_connection()
        if query_embedding is not None:
            register_vector(conn)
        
        with conn.cursor() as cur:
            # Keep the distance gate even for exact matches. Rank English term overlap
            # inside that gate and retain deterministic ties for reproducible citations.
            cur.execute(
                """
                WITH candidates AS (
                  SELECT dc.document_id, d.filename, dc.chunk_index, dc.page_number,
                         dc.content, dc.embedding <=> %s::vector AS distance,
                         CASE WHEN %s THEN ts_rank_cd(to_tsvector('english', dc.content),
                            plainto_tsquery('english', %s), 32) ELSE 0 END AS lexical
                  FROM document_chunks dc JOIN documents d ON d.id = dc.document_id
                  WHERE d.user_id = %s AND d.upload_status = 'READY'
                    AND dc.embedding_model = %s
                    AND (%s OR dc.document_id = ANY(%s::uuid[]))
                ), ranked AS (
                  SELECT *, row_number() OVER (
                    PARTITION BY document_id ORDER BY coalesce(distance,1) - 0.25 * lexical, chunk_index
                  ) AS position FROM candidates WHERE distance <= %s OR (%s AND lexical > 0)
                )
                SELECT document_id, filename, chunk_index, page_number, content, distance
                FROM ranked WHERE (%s OR position = 1)
                ORDER BY coalesce(distance,1) - 0.25 * lexical, distance, document_id, chunk_index
                LIMIT %s
                """,
                (query_embedding, hybrid, question, user_id, settings.embedding_model,
                 not document_ids, document_ids or [], max_distance, query_embedding is None, len(document_ids or []) != 2, top_k)
            )

            results = []
            for row in cur.fetchall():
                if OVERRIDE.search(row[4]):
                    continue
                results.append({
                    "documentId": str(row[0]),
                    "filename": row[1],
                    "chunkIndex": row[2],
                    "pageNumber": row[3],
                    "chunkText": row[4],
                    "distance": float(row[5]) if row[5] is not None else None
                })
                
            if not results and query_embedding is None:
                raise EmbeddingError("Search temporarily unavailable. Try again in a minute.")
            return results
            
    except EmbeddingError:
        raise
    except Exception as e:
        logger.error("Retrieval failed (%s)", type(e).__name__)
        raise RetrievalError("Database query failed") from e
    finally:
        if conn:
            conn.close()
