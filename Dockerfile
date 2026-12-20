# Single Render web service. Local development still uses compose.yaml.
ARG NODE_BASE=node:22-bookworm-slim
FROM ${NODE_BASE} AS web
WORKDIR /web
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_RENDER_DEMO=1
COPY frontend/package*.json ./
RUN npm ci --no-fund --no-audit
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=10000 \
    DATABASE=/tmp/specimensafe.db SECURE_COOKIE=1 RENDER_DEMO=1
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/main.py backend/hosted.py backend/hospital.py backend/integration.py ./
ENV HIS_DATABASE=/tmp/ric-hospital.db HIS_URL=http://127.0.0.1:8001
COPY --from=web /web/out ./public
USER 10001:10001
EXPOSE 10000
CMD ["sh", "-c", "export HIS_KEY=$(python -c 'import secrets;print(secrets.token_hex())'); uvicorn hospital:factory --factory --port 8001 --no-access-log & exec uvicorn hosted:app --host 0.0.0.0 --port \"$PORT\" --no-access-log --limit-concurrency 40"]
