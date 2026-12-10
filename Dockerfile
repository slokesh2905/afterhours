FROM node:22-alpine AS web
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ backend/
COPY scripts/seed.py scripts/seed.py
COPY serve.py .
COPY --from=web /build/dist frontend/dist
RUN useradd --create-home afterhours && chown -R afterhours:afterhours /app
USER afterhours
EXPOSE 8000
CMD ["sh", "-c", "python -m scripts.seed && exec uvicorn serve:app --host 0.0.0.0 --port 8000"]
