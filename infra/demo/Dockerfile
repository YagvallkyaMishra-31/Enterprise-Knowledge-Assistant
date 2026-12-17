FROM maven:3.9-eclipse-temurin-21 AS java
WORKDIR /build
COPY backend/pom.xml .
RUN mvn -q -B dependency:go-offline
COPY backend/src/main src/main
RUN mvn -q -B package -DskipTests

FROM node:22-alpine AS ui
WORKDIR /ui
COPY frontend/package*.json .
RUN PUPPETEER_SKIP_DOWNLOAD=true npm ci --no-audit
COPY frontend/src src
COPY frontend/public public
COPY frontend/index.html frontend/vite.config.js ./
RUN VITE_DEMO=true npm run build

FROM eclipse-temurin:21-jre AS jre
FROM caddy:2.7-alpine AS proxy
FROM python:3.11-slim
WORKDIR /app
COPY rag-service/requirements.txt .
RUN sed '/^ragas==/,$d' requirements.txt > runtime.txt && pip install --no-cache-dir "wheel==0.45.1" -r runtime.txt && pip check
COPY --from=jre /opt/java/openjdk /opt/java/openjdk
# Render drops Linux capabilities. A fresh file omits the upstream
# low-port capability, which is unnecessary on the assigned high port.
COPY --from=proxy /usr/bin/caddy /tmp/caddy-dist
RUN cp /tmp/caddy-dist /usr/bin/caddy && chmod 755 /usr/bin/caddy && rm /tmp/caddy-dist
COPY --from=java /build/target/*.jar /app/backend.jar
COPY --from=ui /ui/dist /app/public
COPY rag-service/app app
COPY infra/demo/Caddyfile infra/demo/start.py ./
ENV HOME=/tmp PORT=10000 OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
USER 10001:10001
RUN caddy version
EXPOSE 10000
CMD ["python","-u","start.py"]
