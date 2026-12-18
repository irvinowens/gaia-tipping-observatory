# Digest-pinned Python 3.12 slim base image (linux/amd64)
FROM python:3.15-slim@sha256:b70a7fb3e60ceaf202ec9643be7d05cfddd334840ec58c54cda64242d743e41d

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
