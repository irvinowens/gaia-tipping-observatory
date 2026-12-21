FROM python:3.12-slim

WORKDIR /app
RUN useradd --create-home --uid 10001 prober
COPY probe_job.py /app/probe_job.py
RUN chown -R prober:prober /app

USER prober
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CLOUD_RUN_REGION=us-east1

ENTRYPOINT ["python3", "/app/probe_job.py"]
