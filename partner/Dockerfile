# Stage 1: Build the partner frontend
FROM node:20-slim AS frontend-builder
WORKDIR /build
COPY partner/frontend/package*.json ./
RUN npm ci
COPY partner/frontend/ ./
RUN npm run build

# Stage 2: Partner proxy backend
FROM python:3.11-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    SAMO_PARTNER_FRONTEND_DIST=/app/partner/frontend/dist

COPY partner/backend /app/partner/backend
RUN pip install --no-cache-dir -e /app/partner/backend

COPY --from=frontend-builder /build/dist /app/partner/frontend/dist

WORKDIR /app/partner/backend
EXPOSE 8000

CMD ["sh", "-c", "python -m uvicorn samo_partner.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
