#!/usr/bin/env bash
# Periodic A100 GPU Batch Pipeline Deployment Script for GAIA-HSMC
# Requires an upgraded (billing-enabled) GCP project with Compute Engine, Cloud Batch,
# and Cloud Scheduler APIs enabled.
#
# Estimated cost: ~34 GPU-hrs/mo on Spot A100 (~$40-$60/mo) or On-Demand L4 (~$24/mo).
#
# Schedule:
#   1. Daily 06:00 UTC   — Fast TROPOMI/FIRMS shock & live wind 3D dispersion (~25 min)
#   2. Weekly Sun 03:00  — 50,000-particle gridded SMC assimilation (~1.5 hrs)
#   3. Monthly 16th 04:00 — Deep NASA GISTEMP/NOAA GML recalibration & cascade ensemble (~5 hrs)

set -euo pipefail

PROJECT_ID="${PROJECT_ID:-neural-album-m3x0l}"
REGION="${REGION:-us-central1}"
SERVICE_ACCOUNT="${SERVICE_ACCOUNT:-gaia-batch-runner@${PROJECT_ID}.iam.gserviceaccount.com}"
IMAGE_URI="gcr.io/${PROJECT_ID}/gaia-hsmc-gpu:latest"

echo "=== 1. Creating Cloud Batch A100 Job Template (Spot GPU, auto-terminates on exit) ==="
cat <<EOF > batch-a100-job.json
{
  "taskGroups": [
    {
      "taskSpec": {
        "runnables": [
          {
            "container": {
              "imageUri": "${IMAGE_URI}",
              "entrypoint": "python3",
              "commands": ["-m", "backend.engine.pipeline", "--gpu-particles", "50000", "--sync-firestore", "gaia-tipping-db"]
            }
          }
        ],
        "computeResource": {
          "cpuMilli": 12000,
          "memoryMib": 85000
        },
        "maxRetryCount": 2,
        "maxRunDuration": "21600s"
      },
      "taskCount": 1
    }
  ],
  "allocationPolicy": {
    "instances": [
      {
        "policy": {
          "machineType": "a2-highgpu-1g",
          "provisioningModel": "SPOT",
          "accelerators": [
            {
              "type": "nvidia-tesla-a100",
              "count": 1
            }
          ]
        }
      }
    ],
    "serviceAccount": {
      "email": "${SERVICE_ACCOUNT}"
    }
  },
  "logsPolicy": {
    "destination": "CLOUD_LOGGING"
  }
}
EOF

echo "=== 2. Cloud Scheduler Commands (Run after upgrading project & enabling batch/cloudscheduler APIs) ==="
cat <<'CMDS'
# Daily Fast Shock & Dispersion Pass (06:00 UTC)
gcloud scheduler jobs create http gaia-daily-shock-pass \
  --project="${PROJECT_ID}" --location="${REGION}" \
  --schedule="0 6 * * *" --time-zone="UTC" \
  --uri="https://batch.googleapis.com/v1/projects/${PROJECT_ID}/locations/${REGION}/jobs" \
  --http-method=POST --oauth-service-account-email="${SERVICE_ACCOUNT}" \
  --message-body-from-file=batch-a100-job.json

# Weekly 50k-Particle Gridded Assimilation (Sundays 03:00 UTC)
gcloud scheduler jobs create http gaia-weekly-gridded-smc \
  --project="${PROJECT_ID}" --location="${REGION}" \
  --schedule="0 3 * * 0" --time-zone="UTC" \
  --uri="https://batch.googleapis.com/v1/projects/${PROJECT_ID}/locations/${REGION}/jobs" \
  --http-method=POST --oauth-service-account-email="${SERVICE_ACCOUNT}" \
  --message-body-from-file=batch-a100-job.json

# Monthly Deep Recalibration & Multi-Element Cascades (16th 04:00 UTC)
gcloud scheduler jobs create http gaia-monthly-deep-recal \
  --project="${PROJECT_ID}" --location="${REGION}" \
  --schedule="0 4 16 * *" --time-zone="UTC" \
  --uri="https://batch.googleapis.com/v1/projects/${PROJECT_ID}/locations/${REGION}/jobs" \
  --http-method=POST --oauth-service-account-email="${SERVICE_ACCOUNT}" \
  --message-body-from-file=batch-a100-job.json
CMDS
