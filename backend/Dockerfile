FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml /app/
RUN pip install --no-cache-dir -e .

COPY . /app/

EXPOSE 8000

CMD ["sh", "-c", "python -m alembic upgrade head && python -m uvicorn samo.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
