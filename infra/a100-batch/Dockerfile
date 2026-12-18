FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    PYTHONPATH=/app

WORKDIR /app

RUN pip install --no-cache-dir \
    numpy==2.5.5 \
    scipy==1.18.1 \
    requests==2.34.2 \
    scikit-learn==1.10.0 \
    pytest==9.2.0

COPY backend /app/backend
COPY infra /app/infra
COPY papers /app/papers
RUN mkdir -p /app/data_cache

ENTRYPOINT ["python3"]
CMD ["-m", "backend.engine.pipeline"]
