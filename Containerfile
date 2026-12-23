FROM node:22-alpine AS ui
WORKDIR /ui
COPY frontend/ .
RUN node --experimental-strip-types seed.mjs && npm install --no-audit --no-fund && npm run build
FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
COPY --from=ui /ui/dist static
COPY frontend/pages.json .
COPY --from=ui /ui/schedule.json .
ENV PYTHONDONTWRITEBYTECODE=1
USER 1001
EXPOSE 8080
CMD ["sh","-c","exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8080}"]


