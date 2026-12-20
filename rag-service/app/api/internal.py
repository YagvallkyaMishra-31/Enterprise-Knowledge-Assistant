"""Internal API routes for service-to-service communication."""

from fastapi import APIRouter, Header, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from uuid import UUID
import logging
import json

from app.core.config import settings
from app.services.document_processor import process_document
from app.services.rag_query_service import execute_rag_query, format_sources
from app.core.retrieval import retrieve_chunks
from app.core.summary import summarize, wants_summary, task_for
from app.core.generation import FALLBACK, generate_answer_stream

logger = logging.getLogger(__name__)

router = APIRouter()

class ProcessDocumentRequest(BaseModel):
    documentId: str
    userId: str
    filePath: str
    attemptId: str

class QueryRequest(BaseModel):
    userId: str
    question: str
    documentIds: list[UUID] = Field(default_factory=list, max_length=2)
    previous: str = Field(default="", max_length=1500)
    workspace: bool = False

@router.post("/process-document")
def handle_process_document(
    request: ProcessDocumentRequest,
    x_internal_api_key: str = Header(None)
):
    """
    Triggers the synchronous processing of a document (extraction, chunking, embedding).
    Secured via X-Internal-Api-Key.
    """
    if not x_internal_api_key or x_internal_api_key != settings.INTERNAL_API_KEY:
        logger.warning("Unauthorized access attempt to internal API")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid internal API key"
        )
        
    try:
        process_document(request.documentId, request.userId, request.filePath, request.attemptId)
        return {"status": "success", "message": "Document processed successfully"}
    except Exception as e:
        logger.error("Processing failed (%s)", type(e).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Document processing failed"
        )

@router.post("/query")
def handle_query(
    request: QueryRequest,
    x_internal_api_key: str = Header(None)
):
    """
    Executes a RAG query (retrieval and generation).
    Secured via X-Internal-Api-Key.
    """
    if not x_internal_api_key or x_internal_api_key != settings.INTERNAL_API_KEY:
        logger.warning("Unauthorized access attempt to internal query API")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid internal API key"
        )
        
    if request.documentIds or request.previous or request.workspace:
        raise HTTPException(status_code=422, detail="Use query-stream for workspace options")
    try:
        response = execute_rag_query(request.userId, request.question)
        return response
    except Exception as e:
        logger.error("Query failed (%s)", type(e).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not complete this question"
        )


@router.post("/query-stream")
def handle_query_stream(
    request: QueryRequest,
    x_internal_api_key: str = Header(None)
):
    """
    Executes a RAG query and returns a streaming response of NDJSON lines.
    Secured via X-Internal-Api-Key.
    """
    if not x_internal_api_key or x_internal_api_key != settings.INTERNAL_API_KEY:
        logger.warning("Unauthorized access attempt to internal query-stream API")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid internal API key"
        )
        
    def stream_generator():
        try:
            ids = [str(value) for value in request.documentIds]
            question = request.question
            mode = task_for(question)
            # Prefer explicitly labelled evidence. Unstructured CVs still use normal retrieval.
            structured = mode in ("skills", "languages", "education")
            use_summary = request.workspace and wants_summary(question) and (not structured or len(ids) <= 1)
            if use_summary:
                answer, sources = summarize(request.userId, ids, mode)
            if use_summary and (not structured or sources):
                yield json.dumps({"type": "sources", "sources": sources}) + "\n"
                yield json.dumps({"type": "token", "text": answer}) + "\n"
                yield '{"type":"done"}\n'
                return
            if request.previous:
                question = f"Previous question: {request.previous[:300]}\nCurrent question: {question}"
            chunks = retrieve_chunks(
                user_id=request.userId, question=question,
                top_k=max(3, settings.RAG_TOP_K) if request.workspace else settings.RAG_TOP_K,
                max_distance=settings.RAG_MAX_DISTANCE, document_ids=ids,
                hybrid=request.workspace or settings.RAG_TOP_K > 1, workspace=request.workspace
            )
            if len(ids) == 2:
                # No fabricated differences. Quote one matched passage per selected file.
                by_id = {row['documentId']: row for row in chunks}
                complete = len(set(ids)) == 2 and all(key in by_id for key in ids)
                sources = format_sources([by_id[key] for key in ids], request.question) if complete else []
                answer = "\n\n".join(f"{s['filename']} — {s['chunkText']}" for s in sources)
                yield json.dumps({"type": "sources", "sources": sources}) + "\n"
                yield json.dumps({"type": "token", "text": answer or FALLBACK}) + "\n"
                yield '{"type":"done"}\n'
                return
            
            for index, token_line in enumerate(generate_answer_stream(question, chunks)):
                event = json.loads(token_line)
                if event["type"] == "error" and request.workspace and index == 0 and chunks:
                    sources = format_sources(chunks, request.question)
                    yield json.dumps({"type": "sources", "sources": sources}) + "\n"
                    yield json.dumps({"type": "token", "text": "AI unavailable. Closest passage only\n" + sources[0]["chunkText"]}) + "\n"
                    break
                if event["type"] == "error":
                    yield token_line
                    return
                if index == 0:
                    sources = [] if event["text"] == FALLBACK else format_sources(chunks, request.question if request.workspace else "", event["text"])
                    yield json.dumps({"type": "sources", "sources": sources}) + "\n"
                yield token_line

            yield json.dumps({"type": "done"}) + "\n"
            
        except Exception as e:
            logger.error("Stream failed (%s)", type(e).__name__)
            yield json.dumps({"type": "error", "message": "Could not complete this question"}) + "\n"

    return StreamingResponse(stream_generator(), media_type="application/x-ndjson")
