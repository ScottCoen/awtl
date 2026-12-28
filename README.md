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

The first startup seeds the 2027 preview from preview.ts only if the seasons table is empty. The existing preview key, account links, rotations and edit history are preserved. All published schedules, rosters, scorecards and rules are subsequently read from PostgreSQL.

## Member tools

Use /register or /login. Store the single-use recovery code privately. Existing accounts can issue one from /account with the current password. The four-character minimum requires LEAGUE_ENV=homelab. The default minimum is twelve. Use unique test passwords.

The /results page reads current saved drafts, including incomplete rounds, and refreshes every ten seconds. Example scores are separate and never persist. The /substitutes board and /substitutes/request support open requests, cancellation and atomic claims with eligible off-week sample golfers. A manual change in the scoring editor updates the request state. Email links prepare an unaddressed draft for the requester. Requests also queue notices for eligible opted-in members.

## Access and weekly rotation

The first Admin is designated by the cluster operator following verification of the registered username. No automatic first-user promotion occurs. Open /admin to manage accounts, roles and rotations. Disabling an account ends its sessions and preserves scoring history. Unlink a golfer to release the roster spot.

- Admin manages all teams and accounts, including other admins. An admin cannot disable or demote their own account.
- Captain and Vice Captain manage their own team rotation, coverage and all four pairs of their team match. Only the Captain can delegate to an active linked Member from their team. An Admin can also appoint officers.
- Members can enter scores for a pair they play in, including as a substitute, request coverage for themselves and volunteer when eligible.
- Unlinked members can read results but cannot post scores or request a substitute.

Rotation is locked by saved matchup history, open requests or double booking. Finalizing a week locks it for scoring and updates official standings and subsequent handicaps.

## Running a season

1. Open /admin and use Golfers for permanent identities and private contact details. Names are unique and cannot be renamed. Record the initial estimate for draft placement.
2. In Seasons, create a draft or copy a season. Copies keep calendar month and day, rosters, approvals, courses and rules. Review the weekdays and provisional approvals. Enter breaks and remove any conflicting dates. Use Courses to check stroke indexes, pars and yardages.
3. In Teams, assign A through E and select a captain. Approve the starting handicap for anyone without three eligible scores. Link a designated captain to a Captain account under Users. In Schedule, enter team matchups and two tee times or import date,a,b,course,nine,first,second. Use ISO dates, Front or Back, and times such as 4:08 PM. Check the off-week rotation after publishing.
4. Publishing archives the current season, clears queued mail, and resets team officer assignments. Close outstanding requests first. Back up the database before switching. Archives are read only. Saved match history locks roster and rule changes and the associated schedule and course.
5. Review Results and finalize weeks in sequence under Scoring. A missing gross or hole points blocks a normal match. Reopening requires a reason, preserves the audit record and reopens every later week. Recheck scores before finalizing again. Results show drafts until finalized.
6. After the last regular week, open Championship. Record any qualification decision, enter 20 gross scores and save. Use History for printable standings, championship flights, roster snapshots, weekly results and individual trends. The handicap simulator uses the current rules without writing rounds.

## Stats

Sign in to access league pages and data. Registration and recovery remain public. Self-registration creates a member who can view stats even before account linking. Sign-in does not require an invitation.

On /stats choose League records or, in the 2027 preview, Fictional seasons. Until the first week is finalized the preview defaults to fictional 2025 and 2026 seasons. These 1,440 deterministic cards use the seed rosters, never write to PostgreSQL and do not participate in published handicap calculations. The official view uses finalized eligible regular-season rounds and imported history. A sub keeps personal statistics and represents the assigned team. Championship results live exclusively in the season archive.

The Last 8 scores page shows carryover, marks the counting rounds supplied by the scoring engine and links to each round. Profile change compares the opening full handicap with the closing handicap. Imported history uses the first available established handicap and current formula. Detailed hole statistics require complete scorecards. Quick totals remain eligible for scoring trends and handicap history. Average and rate leaderboards require at least three qualifying rounds per person in the filtered selection. Totals show card coverage. Print the selected view or export Last 8 scores to CSV.

## Email

Delivery is off by default. The optional league-smtp Secret supplies SMTP_HOST, SMTP_PORT (default 587), SMTP_FROM, SMTP_USERNAME, SMTP_PASSWORD and LEAGUE_SEND=yes. Use a STARTTLS server with a trusted certificate. Restart the app after changing the Secret. Keep credentials outside Git. Verify the golfer address and account link before enabling email recovery. Members opt in from My account. Recovery requests deliver a separate 15-minute code directly when configured. The original one-time code remains usable until reset.

Announcements are visible to signed-in users. Administrators review and send queued announcements, substitute notices, reminders and results in batches of up to 100 under Email. Review pending requests before sending and discard obsolete notices. No automatic mail schedule is installed.

## Historical data

Use a flat UTF-8 CSV with columns name,date,gross,course,team. Course and team are optional. Dates must be YYYY-MM-DD before the first published week. Use Import to validate and then commit before finalizing the first week. Existing identical rounds are skipped. Missing scores and 99 are ignored. Conflicting golfer/date entries are rejected. This imports round history only.

For a local Access file, install mdbtools and use a flat scores table with one golfer per row. Export joined tables as CSV from Access first if needed. Map case-sensitive column names with the helper. Keep exports outside the repository.

    mdb-tables -1 league.mdb
    python tools/rounds.py league.mdb ../rounds.csv --table Scores --name Golfer --date Played --gross Score
    python tools/rounds.py ../export.csv ../converted.csv --name Golfer --date Played --gross Score --format "%m/%d/%Y"

## Verification

Run python tests/test_rules.py locally. For integration tests use a disposable app pod with PGOPTIONS set to -c search_path=wtl_qa_NAME and an empty schema of that name owned by league. Run tests/roles.py and then tests/season.py via oc exec -i POD -- python - with each test as stdin. The season test writes synthetic records and changes the published season in that schema.
