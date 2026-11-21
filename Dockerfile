# Stage 1: Build the frontend
FROM node:20-slim AS frontend-builder
WORKDIR /build
COPY admin/frontend/package*.json ./
RUN npm ci
COPY admin/frontend/ ./
RUN npm run build

# Stage 2: Admin proxy backend
FROM python:3.11-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    SAMO_ADMIN_FRONTEND_DIST=/app/admin/frontend/dist

COPY admin/backend /app/admin/backend
RUN pip install --no-cache-dir -e /app/admin/backend

COPY --from=frontend-builder /build/dist /app/admin/frontend/dist

WORKDIR /app/admin/backend
EXPOSE 8000

CMD ["sh", "-c", "python -m uvicorn samo_admin.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
