"""Service for orchestrating RAG queries."""

from typing import Dict, Any
import logging
import re

from app.core.config import settings
from app.core.retrieval import retrieve_chunks
from app.core.generation import FALLBACK, generate_answer

logger = logging.getLogger(__name__)


def evidence_window(text, question="", answer=""):
    """Select a verbatim window near the answer, retaining offsets in the original text."""
    if len(text) <= 150 or not question:
        return text[:150] + ("…" if len(text) > 150 else "")
    tokens = lambda s: set(re.findall(r"\b(?:\w{4,}|\d+)\b", s.casefold()))
    targets, hints = tokens(answer), tokens(question)
    best, offset = 0, 0
    for match in re.finditer(r"\S+", text):
        start = match.start()
        words = tokens(text[start:start+150])
        score = 3 * len(words & targets) + len(words & hints)
        if score > best:
            offset, best = start, score
    return ("…" if offset else "") + text[offset:offset+150] + ("…" if offset+150 < len(text) else "")


def format_sources(chunks: list[dict[str, Any]], question="", answer="") -> list[dict[str, Any]]:
    """Expose only citation fields and a bounded excerpt in both chat APIs."""
    sources = []
    for chunk in chunks:
        text = chunk["chunkText"]
        sources.append({
            "documentId": chunk["documentId"],
            "filename": chunk["filename"],
            "chunkIndex": chunk["chunkIndex"],
            "pageNumber": chunk["pageNumber"],
            "distance": chunk["distance"],
            "chunkText": evidence_window(text, question, answer),
        })
    return sources


def execute_rag_query(user_id: str, question: str) -> Dict[str, Any]:
    """
    Orchestrates the retrieval and generation steps to answer a user's question.
    
    Args:
        user_id: The UUID of the user.
        question: The user's query text.
        
    Returns:
        A dictionary containing the structured response:
        {
            "answer": str,
            "hasContext": bool,
            "sources": List[Dict]
        }
    """
    logger.info(f"Executing RAG query for user {user_id}")
    
    # 1. Retrieve relevant chunks
    chunks = retrieve_chunks(
        user_id=user_id,
        question=question,
        top_k=settings.RAG_TOP_K,
        max_distance=settings.RAG_MAX_DISTANCE
    )
    
    # 2. Generate answer
    answer = generate_answer(question=question, context_chunks=chunks)
    
    return {
        "answer": answer,
        "hasContext": bool(chunks) and answer != FALLBACK,
        "sources": [] if answer == FALLBACK else format_sources(chunks)
    }
