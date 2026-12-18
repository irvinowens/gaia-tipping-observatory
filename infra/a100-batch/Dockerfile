# Digest-pinned Python 3.12 slim base image (linux/amd64)
FROM python:3.12-slim@sha256:4a68d3169325c47e1bafbb86425220f03fbdff6f079a419e8d39407183288217

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    PYTHONPATH=/app

WORKDIR /app

RUN pip install --no-cache-dir \
    numpy==2.5.5 \
    scipy==1.18.1 \
    pandas==3.1.2 \
    requests==2.34.2 \
    scikit-learn==1.10.0

RUN groupadd --gid 10001 gaia \
    && useradd --uid 10001 --gid 10001 --shell /usr/sbin/nologin --create-home gaia

COPY --chown=10001:10001 backend /app/backend
COPY --chown=10001:10001 papers /app/papers
RUN mkdir -p /app/data_cache && chown -R 10001:10001 /app/data_cache

USER 10001:10001

ENTRYPOINT ["python3"]
CMD ["-m", "backend.engine.pipeline"]
