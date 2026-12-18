#!/usr/bin/env bash
# Periodic A100 GPU Batch Pipeline Deployment Script for GAIA-HSMC v2.0
# Requires a billing-enabled GCP project with Compute Engine, Cloud Batch,
# Artifact Registry, and Cloud Scheduler APIs enabled.
#
# Least-Privilege IAM Separation (Red Team Hardened):
#   - SCHEDULER_SA (gaia-scheduler-invoker): ONLY roles/batch.jobsEditor + roles/iam.serviceAccountUser on BATCH_SA
#   - BATCH_SA     (gaia-batch-runner):      ONLY roles/batch.agentReporter, roles/logging.logWriter,
#                                            roles/artifactregistry.reader, roles/datastore.user (NO batch.jobsEditor!)
#   - IMAGE_URI MUST be pinned to an immutable @sha256:<digest> in Artifact Registry.

set -euo pipefail

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID (e.g., export PROJECT_ID=my-gcp-project)}"
REGION="${REGION:-us-central1}"
SCHEDULER_SA="${SCHEDULER_SA:-gaia-scheduler-invoker@${PROJECT_ID}.iam.gserviceaccount.com}"
BATCH_SA="${BATCH_SA:-gaia-batch-runner@${PROJECT_ID}.iam.gserviceaccount.com}"
IMAGE_DIGEST="${IMAGE_DIGEST:?Set IMAGE_DIGEST (e.g., sha256:...) from Artifact Registry}"
IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/gaia-batch/gaia-hsmc-gpu@${IMAGE_DIGEST}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RENDERED_JOB="$(mktemp /tmp/gaia-batch-job.XXXXXX.json)"
trap 'rm -f "${RENDERED_JOB}"' EXIT

cat <<EOF > "${RENDERED_JOB}"
{
  "taskGroups": [
    {
      "taskSpec": {
        "runnables": [
          {
            "container": {
              "imageUri": "${IMAGE_URI}",
              "entrypoint": "python3",
              "commands": ["-m", "backend.engine.pipeline", "--n-particles", "800"]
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
      "email": "${BATCH_SA}"
    }
  },
  "logsPolicy": {
    "destination": "CLOUD_LOGGING"
  }
}
EOF

echo "Rendered digest-pinned Cloud Batch template to ${RENDERED_JOB} (checked-in ${SCRIPT_DIR}/batch-a100-job.json untouched)."
echo "=== Cloud Scheduler Update Commands (using dedicated SCHEDULER_SA=${SCHEDULER_SA}) ==="
cat <<CMDS
gcloud scheduler jobs update http gaia-daily-shock-pass \\
  --project="${PROJECT_ID}" --location="${REGION}" \\
  --oauth-service-account-email="${SCHEDULER_SA}" \\
  --message-body-from-file="${RENDERED_JOB}"

gcloud scheduler jobs update http gaia-weekly-gridded-smc \\
  --project="${PROJECT_ID}" --location="${REGION}" \\
  --oauth-service-account-email="${SCHEDULER_SA}" \\
  --message-body-from-file="${RENDERED_JOB}"

gcloud scheduler jobs update http gaia-monthly-deep-recal \\
  --project="${PROJECT_ID}" --location="${REGION}" \\
  --oauth-service-account-email="${SCHEDULER_SA}" \\
  --message-body-from-file="${RENDERED_JOB}"
CMDS
