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


## Shared scoring preview

Open a matchup and select Enter scores & subs. Register a separate test username for each scorer. Registration is open, usernames are self-selected, and every logged-in tester can edit every sample match. Keep this environment private to the homelab. The dashboard persona remains fictional. Scorer accounts do not yet grant or enforce league roles.

Save each pair explicitly. Changes are visible to other scorers on the next five-second refresh. Unsaved work is held in the current browser tab. Earlier browser-only demo scores are not imported. Use Scoring activity for actor, time and changes. Substitutes are drawn from other teams' off-week players and keep the original tee slot. A substitution requires a blank pair in both scoring modes. The personal scenario selector is local and cannot change the shared lineup.

The frontend build generates schedule.json from league.ts. The season namespace preview-2027 and match keys refer to this fixed fixture set. Change the namespace or migrate records before modifying fixture identities. PostgreSQL initializes scorer and session tables and an append-only application history at startup. The latest revision of each pair is its shared state. This does not update official standings or handicap records.

## Member tools

Use /register or /login. Store the single-use recovery code privately. Existing accounts can issue one from /account with the current password. The editable sample golfer selection is for substitute testing only. It is not verified membership.

The /results page reads current saved drafts, including incomplete rounds, and refreshes every ten seconds. Example scores are separate and never persist. The /substitutes board and /substitutes/request support open requests, cancellation and atomic claims with eligible off-week sample golfers. A manual change in the scoring editor updates the request state. Email links prepare an unaddressed draft for the requester. There is no SMTP delivery.
