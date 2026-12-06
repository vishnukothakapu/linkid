# Link topology revisions

GET /api/links returns links and revision from one repeatable-read snapshot. Reorder
requires baseRevision; a missing/invalid version is 400, a stale version is 409 with
code LINK_TOPOLOGY_CONFLICT. Validation of ownership, complete membership, group
placement and positions occurs after the workspace revision lock, in one transaction.
Even accepted no-ops consume a revision. Revision values are opaque, not consecutive.

Apply prisma/migrations/20261206090000_workspace_link_revision before deploying the
new API/client. The non-null zero default backfills existing workspaces. The trigger
advances the workspace revision for all link insert/delete/topology updates, including
legacy writers, group cascades and administrative changes. Labels, clicks and URL
edits do not invalidate a topology snapshot. Moving between workspaces locks both in
stable order. A database deadlock/serialization conflict is surfaced as 409, not replayed.
Do not deploy only prisma db push: that creates the column without its trigger.

The dashboard binds each drag intent to its snapshot. On success, only subsequent
local queued drags may follow the known accepted revision. On conflict or uncertain
failure it drops queued intents, refreshes, and asks the user to review and drag again.
It includes workspace and CSRF headers and does not apply responses after unmount.
Cache/realtime effects run after commit and cannot turn accepted writes into failures.

Local validation uses LINK_REORDER_TEST_URL and lib/linkReorder.integration.test.ts,
plus the API route test with cache/realtime stubs, and jest.reorder.config.cjs for the
client queue conflict test. No Pusher key or hosted database is needed.

The existing migration chain fails on an empty database before this migration because
LayoutStyle is absent. For the local test, the current schema was bootstrapped into a
new isolated database, the revision column removed, and this entire migration applied.
This validates the additive migration and trigger, not upstream fresh-install history.

Application create/update/delete/group paths take the workspace lock before any link
row lock. Account merge locks its two workspaces in sorted order first. The trigger
remains the revision boundary for administrative writes; direct identity changes also
advance it. Dashboard parent state keeps links and revision together, so a links-only
feedback render cannot restore an old initial revision after conflict recovery.
