# White Tee League

React and FastAPI serve a three-week, 12-team test season. PostgreSQL holds accounts, permissions, rotations, substitutions, scoring and audit history. Keep this environment private to the homelab.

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

Open a matchup and select Enter scores & subs. Register a separate test username for each scorer. Registration creates an unlinked Member. Only an Admin can link accounts to golfers. Earlier self-selected profiles are ignored.

Save each pair explicitly. Changes are visible to other scorers on the next five-second refresh. Unsaved work is held in the current browser tab. Earlier browser-only demo scores are not imported. Use Scoring activity for actor, time and changes. Substitutes are drawn from other teams' off-week players and keep the original tee slot. A substitution requires a blank pair in both scoring modes.

The frontend build generates schedule.json from league.ts. The season namespace preview-2027 and match keys refer to this fixed fixture set. Change the namespace or migrate records before modifying fixture identities. PostgreSQL initializes scorer and session tables and an append-only application history at startup. The latest revision of each pair is its shared state. This does not update official standings or handicap records.

## Member tools

Use /register or /login. Store the single-use recovery code privately. Existing accounts can issue one from /account with the current password. The four-character minimum requires LEAGUE_ENV=homelab. The default minimum is twelve. Use unique test passwords.

The /results page reads current saved drafts, including incomplete rounds, and refreshes every ten seconds. Example scores are separate and never persist. The /substitutes board and /substitutes/request support open requests, cancellation and atomic claims with eligible off-week sample golfers. A manual change in the scoring editor updates the request state. Email links prepare an unaddressed draft for the requester. There is no SMTP delivery.

## Access and weekly rotation

The first Admin is designated by the cluster operator following verification of the registered username. No automatic first-user promotion occurs. Open /admin to manage accounts, roles and rotations. Disabling an account ends its sessions and preserves scoring history. Unlink a golfer to release the roster spot.

- Admin manages all teams and accounts, including other admins. An admin cannot disable or demote their own account.
- Captain and Vice Captain manage their own team rotation, coverage and all four pairs of their team match. Only the Captain can delegate to an active linked Member from their team. An Admin can also appoint officers.
- Members can enter scores for a pair they play in, including as a substitute, request coverage for themselves and volunteer when eligible.
- Unlinked members can read results but cannot post scores or request a substitute.

Rotation is locked by saved matchup history, open requests or double booking. Scores and approvals are separate from sample handicap and standings displays. The simulator uses example history.

Run the role integration checks against the homelab using PowerShell. They run in a transaction with temporary tables and roll back.

    Get-Content tests/roles.py -Raw | oc -n white-tee-league-dev exec -i deployment/league -- python -
