"""Claim one upload attempt and publish its chunks atomically."""
import logging
from pathlib import Path
from itertools import islice

from app.core.chunking import chunk_pages
from app.core.config import settings
from app.core.db import get_db_connection
from app.core.embeddings import EmbeddingError, embed_passages
from app.core.extraction import ExtractionError, extract_pages

logger = logging.getLogger(__name__)


def process_document(document_id: str, user_id: str, file_path: str, attempt_id: str):
    root = Path(settings.UPLOAD_ROOT_PATH).resolve()
    path = (root / file_path).resolve()
    if not path.is_relative_to(root) or not path.is_relative_to(root / user_id):
        raise ValueError("Invalid document path")

    key = (document_id, user_id, attempt_id)
    conn = get_db_connection()
    try:
        with conn, conn.cursor() as cur:
            cur.execute("""
                UPDATE documents SET upload_status='PROCESSING', updated_at=now()
                WHERE id=%s AND user_id=%s AND attempt_id=%s AND storage_path=%s
                AND upload_status='PENDING'
            """, (*key, file_path))
            if not cur.rowcount:
                return  # Duplicate dispatch, deleted document or obsolete attempt.

        try:
            original = None
            if "/db/" in file_path:
                with conn, conn.cursor() as cur:
                    cur.execute("""
                        SELECT o.content FROM document_originals o
                        JOIN documents d ON d.id=o.document_id
                        WHERE d.id=%s AND d.user_id=%s AND d.attempt_id=%s AND d.storage_path=%s
                    """, (*key, file_path))
                    row = cur.fetchone()
                    if not row:
                        raise ExtractionError("Original unavailable. Upload the document again.")
                    original = bytes(row[0])
            pages = extract_pages(path) if original is None else extract_pages(path, original)
            pdf = path.suffix.lower() == ".pdf"
            if original is not None and sum(len(page) for page in pages) > 24000:
                raise ExtractionError("Use a shorter file with at most 24,000 extracted characters.")
            passages = chunk_pages(pages, pdf)
            chunks = list(islice(passages, 25) if original is not None else passages)
            if original is not None and len(chunks) > 24:
                raise ExtractionError("Use a shorter document with at most 24 passages.")
            if not chunks:
                raise ExtractionError("No readable text. Upload a text file or a searchable PDF.")

            vectors = embed_passages([chunk[1] for chunk in chunks])
            # Finish bounded hosted inference before acquiring write locks.
            if original is not None:
                vectors = list(vectors)
            with conn, conn.cursor() as cur:
                cur.execute("DELETE FROM document_chunks WHERE document_id=%s", (document_id,))
                for (index, text, page), embedding in zip(chunks, vectors, strict=True):
                    cur.execute("""
                        INSERT INTO document_chunks
                        (document_id, content, chunk_index, embedding, page_number, embedding_model)
                        VALUES (%s, %s, %s, %s, %s, %s)
                    """, (document_id, text, index, embedding, page, settings.embedding_model))
                cur.execute("""
                    UPDATE documents SET upload_status='READY', updated_at=clock_timestamp(),
                        page_count=%s, failure_reason=NULL
                    WHERE id=%s AND user_id=%s AND attempt_id=%s AND upload_status='PROCESSING'
                """, (len(pages) if pdf else None, *key))
                if not cur.rowcount:
                    raise RuntimeError("Obsolete attempt")
        except Exception as exc:
            reason = "Processing failed. Retry later."
            if isinstance(exc, ExtractionError):
                reason = str(exc)
            elif isinstance(exc, EmbeddingError):
                reason = ("Indexing limit reached. Retry processing later." if "quota" in str(exc)
                          else "Indexing unavailable. Wait a minute, then choose Retry processing.")
            with conn, conn.cursor() as cur:
                cur.execute("""
                    UPDATE documents SET upload_status='FAILED', failure_reason=%s, updated_at=now()
                    WHERE id=%s AND user_id=%s AND attempt_id=%s AND upload_status='PROCESSING'
                """, (reason, *key))
            logger.exception("Processing failed for document %s", document_id)
            raise
    finally:
        conn.close()
