# White Tee League

The first development slice serves a React/TypeScript dashboard preview through FastAPI. Use More to change weekly scenarios, tap My handicap to simulate a score, or tap Team rank for standings. Three fictional rounds are bundled in the browser. Demo scores persist only in local storage on the current device. The API checks PostgreSQL connectivity but does not store league records yet. Do not put member information on the unauthenticated preview.

## Rebuild on OpenShift

Use Git and oc on macOS or Windows. Confirm the homelab context with oc whoami --show-server. Commit changes before building. From the repository root run each command after the previous one succeeds.

    oc -n white-tee-league-dev apply -k deploy
    oc -n white-tee-league-dev start-build league --from-repo=. --follow
    oc -n white-tee-league-dev rollout restart deployment/league
    oc -n white-tee-league-dev rollout status deployment/league
    oc -n white-tee-league-dev get route league

Check /health/live and /health/ready over HTTPS. Readiness runs SELECT 1. The OpenShift BuildConfig uses the platform Docker strategy name for a Buildah Containerfile build. No workstation Docker, Compose, npm or Python installation is needed. The same Containerfile can be built with podman build -t white-tee-league .

## Initial prerequisites

The namespace needs a Secret named db containing POSTGRESQL_PASSWORD as a random printable string. Provision it outside Git. PostgreSQL 15 uses a 1 GiB RWO volume with an explicit homelab storage class. The internal registry uses a separate 5 GiB claim in openshift-image-registry with one Managed replica and Recreate rollout. Its claim manifest is for infrastructure reference only and is excluded from application Kustomize resources. These single-node volumes have no automatic backup configured by this project.

Production target is Cloud Run with external PostgreSQL. Domain transfer and production provisioning are deferred.

