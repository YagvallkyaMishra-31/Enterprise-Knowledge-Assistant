"""Run on a disposable Compose stack with python - < tests/ingestion_e2e.py."""
import hashlib
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import io
import secrets
import time

import httpx
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.core.db import get_db_connection


def pdf(blank=False):
    writer = PdfWriter()
    for message in ([] if blank else ["Mercury is a planet."]) + [""] + ([] if blank else ["Juniper launches in May."]):
        page = writer.add_blank_page(300, 300)
        if message:
            font = DictionaryObject({NameObject(k): NameObject(v) for k, v in
                                     [("/Type", "/Font"), ("/Subtype", "/Type1"), ("/BaseFont", "/Helvetica")]})
            page["/Resources"][NameObject("/Font")] = DictionaryObject({NameObject("/F1"): font})
            stream = DecodedStreamObject()
            stream.set_data(f"BT /F1 12 Tf 20 50 Td ({message}) Tj ET".encode())
            page[NameObject("/Contents")] = stream
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def account():
    api = httpx.Client(base_url="http://backend:8080/api/", timeout=30)
    data = dict(email=secrets.token_hex(10) + "@example.com", password=secrets.token_hex(16), fullName="Test")
    auth = api.post("auth/register", json=data).raise_for_status().json()
    api.headers["Authorization"] = "Bearer " + auth["accessToken"]
    return api


def check_rotation():
    with httpx.Client(base_url="http://backend:8080/api/", timeout=30) as client:
        user = dict(email=secrets.token_hex(10) + "@example.com",
                    password=secrets.token_hex(16), fullName="Rotation")
        token = client.post("auth/register", json=user).raise_for_status().json()["refreshToken"]
        conn = get_db_connection()
        try:
            with conn, conn.cursor() as cur:
                cur.execute("SELECT token FROM refresh_tokens JOIN users ON users.id=user_id WHERE email=%s",
                            (user["email"],))
                assert cur.fetchall() == [(hashlib.sha256(token.encode()).hexdigest(),)]
            barrier = Barrier(2)

            def rotate(_):
                barrier.wait(timeout=10)
                return client.post("auth/refresh", json={"refreshToken": token})

            with ThreadPoolExecutor(max_workers=2) as pool:
                responses = list(pool.map(rotate, range(2)))
            assert sorted(r.status_code for r in responses) == [200, 401]
            replacement = next(r.json()["refreshToken"] for r in responses if r.status_code == 200)
            assert replacement != token
            assert client.post("auth/refresh", json={"refreshToken": token}).status_code == 401
            digest = hashlib.sha256(replacement.encode()).hexdigest()
            with conn, conn.cursor() as cur:
                cur.execute("UPDATE refresh_tokens SET expiry_date=now() WHERE token=%s", (digest,))
                assert cur.rowcount == 1
            assert client.post("auth/refresh", json={"refreshToken": replacement}).status_code == 401
            with conn, conn.cursor() as cur:
                cur.execute("SELECT count(*) FROM refresh_tokens WHERE token=%s", (digest,))
                assert cur.fetchone()[0] == 0
            login = client.post("auth/login", json={"email": user["email"], "password": user["password"]})
            payload = {"refreshToken": login.raise_for_status().json()["refreshToken"]}
            for _ in range(2):
                assert client.post("auth/logout", json=payload).status_code == 204
            assert client.post("auth/refresh", json=payload).status_code == 401
            print("PASS logout 204, repeated logout 204, revoked refresh 401")
        finally:
            conn.close()
    print("PASS stored digest, concurrent refresh 200/401, replay 401, expiry and cleanup")


def wait(api, key):
    for _ in range(120):
        doc = api.get("documents/" + key).raise_for_status().json()
        if doc["uploadStatus"] in ("READY", "FAILED"):
            return doc
        time.sleep(0.5)
    raise TimeoutError(key)


def upload(api, name, data, expected=201):
    result = api.post("documents", files={"file": (name, data)})
    assert result.status_code == expected, (result.status_code, result.text)
    if expected == 201:
        return wait(api, result.json()["id"])


if __name__ == "__main__":
    check_rotation()
    api, other = account(), account()
    upload(api, "empty.txt", b"", 400)
    print("PASS empty file 400")
    for name, data in [("spaces.md", b"   \n"), ("blank.pdf", pdf(True)), ("bad.pdf", b"broken")]:
        doc = upload(api, name, data)
        assert doc["uploadStatus"] == "FAILED" and doc["failureReason"] and doc["retryable"], doc
        print("PASS", name, doc["failureReason"])
    sample = pdf()
    doc = upload(api, "pages.pdf", sample)
    assert doc["uploadStatus"] == "READY" and doc["pageCount"] == 3, doc
    key = doc["id"]
    url = f"documents/{key}/retry"
    assert other.post(url).status_code == 404
    assert api.post(url).status_code == 409
    upload(api, "renamed.pdf", sample, 409)
    assert upload(other, "pages.pdf", sample)["uploadStatus"] == "READY"
    print("PASS duplicate 409, other owner allowed, cross-owner retry 404, READY retry 409")
    conn = get_db_connection()
    with conn, conn.cursor() as cur:
        cur.execute("SELECT chunk_index,page_number FROM document_chunks WHERE document_id=%s ORDER BY 1", (key,))
        assert cur.fetchall() == [(0, 1), (1, 3)]
        print("PASS PDF physical pages 1 and 3")
        # Simulate a crashed worker with partial state for this test document only.
        cur.execute("""UPDATE documents SET upload_status='PROCESSING',
                       updated_at=now()-interval '20 minutes' WHERE id=%s""", (key,))
    assert api.post(url).status_code == 202
    assert wait(api, key)["uploadStatus"] == "READY"
    with conn, conn.cursor() as cur:
        cur.execute("SELECT count(*) FROM document_chunks WHERE document_id=%s", (key,))
        assert cur.fetchone()[0] == 2
    print("PASS stale retry 202 -> READY, exactly 2 chunks")
    conn.close()

    # Use independent owners, including a second copy of the same file. Only
    # the first owner's document ID may appear in the stored citations.
    with httpx.Client(base_url="http://backend:8080/api/") as guest:
        assert guest.get("chat/sessions").status_code == 401
        assert guest.get("documents", headers={"Authorization": "Bearer invalid"}).status_code == 401
    assert other.get("documents/" + key).status_code == 404
    session = api.post("chat/sessions", json={"title": "Private test"}).raise_for_status().json()
    path = "chat/sessions/" + session["id"]
    question = {"question": "When does Juniper launch?"}
    assert other.get(path + "/messages").status_code == 404
    assert other.post(path + "/ask", json=question).status_code == 404
    assert other.get("chat/sessions").raise_for_status().json() == []
    assert api.get(path + "/messages").raise_for_status().json() == []
    print("PASS missing/invalid authentication 401, cross-owner documents and chat 404")
    response = api.post(path + "/ask", json=question, timeout=120).raise_for_status()
    assert "event:done" in response.text and "event:error" not in response.text
    messages = api.get(path + "/messages").raise_for_status().json()
    assert len(messages) == 1
    assert "may" in messages[0]["answer"].lower(), messages
    sources = messages[0]["sources"]
    assert sources and all(source["documentId"] == key for source in sources), sources
    assert any(source["pageNumber"] == 3 for source in sources)
    assert other.get(path + "/messages").status_code == 404
    print("PASS authenticated stream saved once, own document only, page 3 cited")
    if os.getenv("EXPECT_DATABASE_UPLOAD") == "true":
        conn = get_db_connection()
        with conn, conn.cursor() as cur:
            cur.execute("SELECT content FROM document_originals WHERE document_id=%s", (key,))
            assert bytes(cur.fetchone()[0]) == sample
        upload(api, "large.txt", b"x" * 1048577, 400)
        fifth = upload(api, "fifth.txt", b" ", 201)
        upload(api, "sixth.txt", b"More notes", 429)
        assert other.delete("documents/" + key).status_code == 404
        assert api.delete("documents/" + key).status_code == 204
        with conn, conn.cursor() as cur:
            for table in ("document_originals", "document_chunks"):
                cur.execute("SELECT count(*) FROM " + table + " WHERE document_id=%s", (key,))
                assert cur.fetchone()[0] == 0
        conn.close()
        assert api.get(path + "/messages").raise_for_status().json() == []
        conn = get_db_connection()
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE documents SET created_at=now()-interval '8 days' WHERE id=%s", (fifth["id"],))
        conn.close()
        for _ in range(24):
            if api.get("documents/" + fifth["id"]).status_code == 404:
                break
            time.sleep(0.25)
        else:
            raise AssertionError("Expired original still visible")
        print("PASS cited history removed and seven-day expiry swept")
        print("PASS original byte equality, size and count limits, deletion isolation and cascade")
    api.close()
    other.close()
