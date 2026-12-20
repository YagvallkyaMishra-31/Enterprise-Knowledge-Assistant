"""Extract representative lines from a single ready document without a query vector."""
import re
from collections import Counter
from contextlib import closing

from app.core.config import settings
from app.core.generation import FALLBACK, generate_answer
from app.core.providers import GenerationError
from app.core.db import get_db_connection
from app.core.retrieval import OVERRIDE

SUMMARY = re.compile(
    r"(?:please )?(?:(?:can|could|would) you )?(?:(?:briefly )?summari[sz]e|"
    r"(?:give|show|write|provide|create)(?: me)? (?:a |an |the )?(?:brief |short |quick )?"
    r"(?:summary|overview|key points)|summary|overview|key points)"
    r"(?: (?:of|from))?(?: (?:(?:the|my|this) )?(?:(?:selected|uploaded) )?(?:it|this|file|pdf|document|text|paper|cv|résumé|resume|candidate|applicant))?"
    r"(?: for me)?(?: please)?[.!?]*", re.I)


# Match the entire request so topic-specific follow-ups still require evidence.
PROFILE = re.compile(
    r"(?:please )?(?:(?:can|could|would) you )?(?:briefly )?"
    r"(?:tell me about|describe|introduce|who is|who's) "
    r"(?:this|the|my) (?:candidate|applicant|person|cv|résumé|resume|document|pdf|file)"
    r"(?: please)?[.!?]*", re.I)


EDUCATION_QUERY = re.compile(
    r"(?:(?:what|which) degree (?:is (?:the candidate|this candidate|the applicant|he|she)|are (?:they|you|i)) "
    r"(?:currently )?(?:pursuing|studying|working towards?)(?:,? and (?:at )?(?:which|what) (?:university|college))?"
    r"|(?:what is|describe|summarize|tell me about) (?:my|their|his|her|(?:the|this) (?:candidate|applicant)['’]s) "
    r"(?:education|educational background|academic background))[?!.]*", re.I)
DEGREE = re.compile(r"\b(?:(?:bachelor|master)(?:['’]s)? (?:of|in|degree)|doctorate|ph\.?d|[bm]\.?(?:tech|sc|eng|ba|ca))\b", re.I)
INSTITUTION = re.compile(r"\b(?:university|college|institute|polytechnic)\b", re.I)


SKILL_QUERY = re.compile(
    r"(?:please )?(?:(?:can|could) you )?"
    r"(?:(?:what are|list|show|tell me|give me)(?: me)? "
    r"(?:(?:the|this) (?:candidate|applicant)['’]s |my |his |her |their |the )?"
    r"|(?:what|which) )"
    r"(?P<topic>(?:technical |key |core )?skills|programming languages)"
    r"(?: (?:does (?:the candidate|this candidate|he|she)|do (?:they|I)) (?:have|know|use)"
    r"| (?:listed )?in (?:this|the|my) (?:resume|cv|résumé))?[?!.]*", re.I)
LANGUAGE_LINE = re.compile(r"^(?:programming )?languages\s*:", re.I)
SPOKEN = re.compile(r"\b(?:english|hindi|spanish|french|german|mandarin|arabic|native|fluent)\b", re.I)
SKILL_LINE = re.compile(
    r"^(?:(?:technical )?skills|(?:programming )?languages|backend(?: & apis)?|frontend|"
    r"databases?|frameworks?|libraries|tools|cloud|devops|ai(?:\s*/\s*(?:genai|ml))?|genai|machine learning)"
    r"(?: (?:&|and) [\w /+-]+)?\s*:", re.I)


TASKS = {
    "key insights": "brief", "structured summary": "brief", "मुख्य बातें": "brief",
    "action items": "actions", "list action items": "actions", "कार्य सूची": "actions",
    "suggest questions": "questions", "सवाल सुझाएं": "questions",
    "सारांश": "summary", "इसका सारांश दें": "summary", "सारांश बताओ": "summary",
}
ACTION = re.compile(r"\b(?:must|shall|required to|needs? to|due by|deadline|to-do|todo|action item)\b|"
                    r"^(?:please )?(?:send|submit|complete|review|schedule|update|prepare|pay|contact)\b", re.I)


def task_for(question):
    text = " ".join(question.split())
    if EDUCATION_QUERY.fullmatch(text):
        return "education"
    match = SKILL_QUERY.fullmatch(text)
    if match:
        return "languages" if match["topic"].lower() == "programming languages" else "skills"
    if PROFILE.fullmatch(text):
        return "brief"
    return TASKS.get(" ".join(question.casefold().split()).rstrip(".!?।"), "summary")


def wants_summary(question):
    text = " ".join(question.split())
    if EDUCATION_QUERY.fullmatch(text) or SKILL_QUERY.fullmatch(text) or text.casefold().rstrip(".!?।") in TASKS:
        return True
    if re.match(r"what(?: is|'s) ", text, re.I):
        return bool(re.fullmatch(r"what(?: is|'s) (?:this|it|(?:this|the) (?:pdf|file|document)) about[?!.]*", text, re.I))
    return bool(SUMMARY.fullmatch(text) or PROFILE.fullmatch(text))


def highlights(rows, mode="summary"):
    candidates = []
    seen = set()
    for doc, name, index, page, content in rows:
        if OVERRIDE.search(content):
            continue
        for line in re.split(r"(?<=[.!?])\s+|\n+", content):
            line = line.strip()
            if mode == "actions" and not ACTION.search(line):
                continue
            if not line or line.casefold() in seen:
                continue
            seen.add(line.casefold())
            terms = set(re.findall(r"\b\w{4,}\b", line.casefold()))
            candidates.append((terms, dict(documentId=str(doc), filename=name, chunkIndex=index,
                                           pageNumber=page, chunkText=line)))
    # Pick a representative passage in each region, preserving reading order.
    frequency = Counter(term for terms, _ in candidates for term in terms)
    count = min(10 if mode == "skills" else 5, len(candidates))
    result = []
    for i in range(count):
        region = candidates[i * len(candidates) // count:(i + 1) * len(candidates) // count]
        _, item = max(region, key=lambda pair: sum(frequency[t] for t in pair[0]) / (1 + len(pair[0])) ** .5)
        result.append(item)
    return result


def education_lines(rows):
    """Quote degree lines and adjacent institution lines, retaining page provenance."""
    lines = []
    for doc, name, index, page, content in rows:
        if OVERRIDE.search(content):
            continue
        for line in content.splitlines():
            line = line.strip()
            if line:
                lines.append((doc, name, index, page, line))
    selected = set()
    for i, row in enumerate(lines):
        if not DEGREE.search(row[-1]):
            continue
        selected.add(i)
        if INSTITUTION.search(row[-1]):
            continue
        for j in (i - 1, i + 1):
            if 0 <= j < len(lines) and lines[j][3] == row[3] and INSTITUTION.search(lines[j][-1]):
                selected.add(j)
                break
    return [lines[i] for i in sorted(selected)]


def summarize(user_id, ids, mode="summary"):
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
    if mode == "education":
        rows = education_lines(rows[:200])
        if not rows:
            return FALLBACK, []
    if mode in ("skills", "languages"):
        label = LANGUAGE_LINE if mode == "languages" else SKILL_LINE
        excerpts = []
        seen = set()
        for doc, name, index, page, content in rows[:200]:
            if OVERRIDE.search(content):
                continue
            for line in re.split(r"[\n•▪]", content):
                line = line.strip().lstrip("- ").strip()
                if not label.match(line) or not line.partition(":")[2].strip() or line.casefold() in seen:
                    continue
                if LANGUAGE_LINE.match(line) and SPOKEN.search(line):
                    continue
                seen.add(line.casefold())
                excerpts.append((doc, name, index, page, line))
        if not excerpts:
            return FALLBACK, []
        rows = excerpts
    items = highlights(rows[:200], mode)
    if not items and mode == "actions":
        return "No explicit action items detected in the reviewed passages.", []
    if not items:
        return "No readable passages for a summary. Check the selected file.", []
    heading = "Key excerpts" if len(rows) <= 200 else "Key excerpts from the first 200 passages"
    if mode == "education":
        heading = "Education listed in the document"
    if mode in ("skills", "languages"):
        heading = "Listed skills" if mode == "skills" else "Listed languages"
    for item in items:
        line = item["chunkText"]
        if len(line) > 150:
            item["chunkText"] = line[:149].rsplit(" ", 1)[0] + "…"
    if mode == "questions":
        questions = []
        for item in items:
            line = item["chunkText"]
            terms = re.findall(r"\b[\w-]{4,}\b", line)
            terms = [t for t in terms if t.lower() not in {"what","where","this","that","with","from","have","which","should","must","will","your","their"}]
            if line.endswith("?"):
                questions.append(line)
            elif terms:
                questions.append("What does the document say about " + " ".join(terms[:3]) + "?")
        if not questions:
            return "No specific questions detected.", []
        return "Suggested questions\n" + "\n".join("• " + q for q in dict.fromkeys(questions)), items
    if mode == "actions":
        heading = "Possible action items · verify obligations in context"
    if mode == "brief":
        try:
            overview = generate_answer("What is the main point? Use exact terms from the document.", items)
        except GenerationError:
            overview = FALLBACK
        if overview and overview != FALLBACK:
            heading = "Overview\n" + overview + "\n\n" + heading
    return heading + "\n" + "\n".join("• " + item["chunkText"].lstrip("•▪ ") for item in items), items
