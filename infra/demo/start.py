"""Run the three processes in a single demo instance. Fail together on exit."""
import base64
import os
import secrets
import re
import signal
import subprocess
import time
import urllib.request

children = []


def start(*args, env):
    children.append(subprocess.Popen(args, env=env))


def stop(*_):
    raise SystemExit(0)


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
mode = os.environ.get("AI_MODE", "local")
db = {key: os.environ[key] for key in ("DB_HOST", "DB_NAME", "DB_USERNAME", "DB_PASSWORD")}
db["DB_PORT"] = os.getenv("DB_PORT", "5432")
common = dict(MALLOC_ARENA_MAX="2", PATH=os.environ["PATH"], HOME="/tmp", INTERNAL_API_KEY=secrets.token_hex(32),
              UPLOAD_ROOT_PATH="/tmp/uploads", **db)
rag = dict(common, AI_MODE=mode, RAG_TOP_K="1", OPENBLAS_NUM_THREADS="1", PYTHONDONTWRITEBYTECODE="1")
for key in ("OLLAMA_BASE_URL", "CF_API_TOKEN", "CF_ACCOUNT_ID", "GROQ_API_KEY", "RAG_MAX_DISTANCE"):
    if key in os.environ:
        rag[key] = os.environ[key]
backend = dict(common, DEMO_ENABLED="true", SERVER_ADDRESS="127.0.0.1",
               SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE="3", SERVER_TOMCAT_THREADS_MAX="12",
               JWT_SECRET=base64.b64encode(secrets.token_bytes(48)).decode(),
               RATE_LIMIT_REQUESTS_PER_MINUTE="4", SERVER_SERVLET_SESSION_TIMEOUT="15m",
               DEMO_EMBEDDING_MODEL="nomic-embed-text")
if os.getenv("WORKSPACE_ENABLED", "").lower() == "true":
    backend.update(APP_UPLOAD_DATABASE="true", WORKSPACE_ADMIN_ID=os.getenv("WORKSPACE_ADMIN_ID", ""),
                   SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE="1MB",
                   SPRING_SERVLET_MULTIPART_MAX_REQUEST_SIZE="1100KB")
if os.getenv("WORKSPACE_BREVO_KEY") and os.getenv("WORKSPACE_MAIL_FROM"):
    backend.update(WORKSPACE_BREVO_KEY=os.environ["WORKSPACE_BREVO_KEY"],
                   WORKSPACE_MAIL_FROM=os.environ["WORKSPACE_MAIL_FROM"])
elif os.getenv("WORKSPACE_MAIL_FROM") and os.getenv("SPRING_MAIL_HOST"):
    for name in ("WORKSPACE_MAIL_FROM", "SPRING_MAIL_HOST", "SPRING_MAIL_PORT", "SPRING_MAIL_USERNAME", "SPRING_MAIL_PASSWORD"):
        backend[name] = os.environ[name]
if mode == "cloud":
    rag.update(PGSSLMODE="verify-full", PGSSLROOTCERT="/etc/ssl/certs/ca-certificates.crt")
    backend.update(DEMO_EMBEDDING_MODEL="@cf/baai/bge-base-en-v1.5",
                   SERVER_SERVLET_SESSION_COOKIE_SECURE="true",
                   SPRING_DATASOURCE_URL="jdbc:postgresql://{DB_HOST}:{DB_PORT}/{DB_NAME}"
                   "?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory".format(**db))
if "CORS_ALLOWED_ORIGINS" in os.environ:
    backend["CORS_ALLOWED_ORIGINS"] = os.environ["CORS_ALLOWED_ORIGINS"]
try:
    # Serve the static shell while the two internal services initialize.
    revision = os.getenv("RENDER_GIT_COMMIT", "")
    start("caddy", "run", "--config", "Caddyfile",
          env=dict(HOME="/tmp", PORT=os.environ["PORT"], GOMAXPROCS="1", GOMEMLIMIT="32MiB",
                   RELEASE_SHA=revision if re.fullmatch("[a-f0-9]{40}", revision) else "local"))
    start("python", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", env=rag)
    for _ in range(60):
        if children[-1].poll() is not None:
            raise SystemExit("FastAPI startup failed")
        try:
            urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=1).close()
            break
        except OSError:
            time.sleep(0.5)
    else:
        raise SystemExit("FastAPI startup timed out")
    start("/opt/java/openjdk/bin/java", "-Xmx128m", "-Xss512k", "-XX:+UseSerialGC",
          "-XX:ActiveProcessorCount=1", "-XX:TieredStopAtLevel=1", "-jar", "backend.jar", env=backend)
    while all(child.poll() is None for child in children):
        time.sleep(1)
    raise SystemExit("Demo process exited")
finally:
    for child in children:
        if child.poll() is None:
            child.terminate()
    for child in children:
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            child.kill()
