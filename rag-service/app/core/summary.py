"""Extract representative lines from a single ready document without a query vector."""
import re
from collections import Counter
from contextlib import closing

from app.core.config import settings
from app.core.db import get_db_connection
from app.core.retrieval import OVERRIDE

SUMMARY = re.compile(
    r"(?:please )?(?:(?:can|could|would) you )?(?:(?:briefly )?summari[sz]e|"
    r"(?:give|show|write|provide|create)(?: me)? (?:a |an |the )?(?:brief |short |quick )?"
    r"(?:summary|overview|key points)|summary|overview|key points)"
    r"(?: (?:of|from))?(?: (?:(?:the|my|this) )?(?:(?:selected|uploaded) )?(?:it|this|file|pdf|document|text|paper))?"
    r"(?: for me)?(?: please)?[.!?]*", re.I)


def wants_summary(question):
    text = " ".join(question.split())
    if re.match(r"what(?: is|'s) ", text, re.I):
        return bool(re.fullmatch(r"what(?: is|'s) (?:this|it|(?:this|the) (?:pdf|file|document)) about[?!.]*", text, re.I))
    return bool(SUMMARY.fullmatch(text))


def highlights(rows):
    candidates = []
    seen = set()
    for doc, name, index, page, content in rows:
        if OVERRIDE.search(content):
            continue
        for line in re.split(r"(?<=[.!?])\s+|\n+", content):
            line = line.strip()
            if not line or line.casefold() in seen:
                continue
            seen.add(line.casefold())
            terms = set(re.findall(r"\b\w{4,}\b", line.casefold()))
            candidates.append((terms, dict(documentId=str(doc), filename=name, chunkIndex=index,
                                           pageNumber=page, chunkText=line)))
    # Pick a representative passage in each region, preserving reading order.
    frequency = Counter(term for terms, _ in candidates for term in terms)
    count = min(5, len(candidates))
    result = []
    for i in range(count):
        region = candidates[i * len(candidates) // count:(i + 1) * len(candidates) // count]
        _, item = max(region, key=lambda pair: sum(frequency[t] for t in pair[0]) / (1 + len(pair[0])) ** .5)
        result.append(item)
    return result


def summarize(user_id, ids):
    if len(ids) > 1:
        return "Select one document in Chat options to summarize it.", []
    with closing(get_db_connection()) as conn, conn.cursor() as cur:
        cur.execute("""
            SELECT id FROM documents WHERE user_id=%s AND upload_status='READY'
            AND (%s OR id=ANY(%s::uuid[])) LIMIT 2
        """, (user_id, not ids, ids))
        docs = cur.fetchall()
        if len(docs) > 1:
            return "Select one document in Chat options to summarize it.", []
        if not docs:
            return "Select a ready document to summarize.", []
        cur.execute("""
            SELECT d.id, d.filename, c.chunk_index, c.page_number, c.content
            FROM document_chunks c JOIN documents d ON d.id=c.document_id
            WHERE d.id=%s AND d.user_id=%s AND d.upload_status='READY' AND c.embedding_model=%s
            ORDER BY c.chunk_index LIMIT 201
        """, (docs[0][0], user_id, settings.embedding_model))
        rows = cur.fetchall()
    items = highlights(rows[:200])
    if not items:
        return "No readable passages for a summary. Check the selected file.", []
    heading = "Key excerpts" if len(rows) <= 200 else "Key excerpts from the first 200 passages"
    for item in items:
        line = item["chunkText"]
        if len(line) > 150:
            item["chunkText"] = line[:149].rsplit(" ", 1)[0] + "…"
    return heading + "\n" + "\n".join("• " + item["chunkText"] for item in items), items
