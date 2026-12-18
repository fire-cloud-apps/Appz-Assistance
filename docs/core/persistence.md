# Private QuillDB persistence

## User workflow

1. An administrator registers a private database and issues a writable **admin-role key scoped only to that database**. This scoped role permits table management, not server-wide administration.
2. Open Settings without needing Auth0. Configure the API endpoint, workspace database, and REST prefix (normally `/api`), then select **Save connection**.
3. Open the profile menu and select **Key Login**, next to About. Enter the scoped API key in the animated dialog.
4. AppZ verifies scope and initializes the required tables before enabling module screens.
5. Optionally select **Copy guest data** in Settings. Review the counts and destination before confirming.
6. Reloading restores the remote session. **Key Logout** revokes the current bearer session, removes the saved key, and returns to the separate guest workspace.

**Save connection** stores the endpoint, workspace database, and REST path in the browser's `appz-persistence-device` IndexedDB database. Key Login uses this saved connection immediately and after reload. Key Logout removes the API key but retains the connection until another connection is saved. These settings are specific to the browser profile and frontend origin (scheme, host, and port); clearing site data removes them.

The original shared `AppZ` database design was replaced with private workspaces because QuillDB scopes permissions at database level. Its database registry requires lowercase names with hyphens, so use `appz-<workspace>` (maximum 63 characters). For compatibility, entering `AppZ_private` is normalized to `appz-private`. Keys for the same database share its contents; use different databases for private users.

Auth0 authentication remains independent. Auth0 sign-in does not activate QuillDB, and Auth0 logout is not Key Logout.

## Storage coverage

| Area | QuillDB tables |
| --- | --- |
| Tasks | Tasks, TaskActivities |
| Notes | NoteFolders, Notes |
| Sticky Notes | StickyNotes, StickyVersions, StickyAttachments, StickyTemplates, StickyViews |
| Finance | FinancePortfolios, FinanceSips, FinanceGoals, FinanceInvestors, FinanceScenarioSettings |
| Shared | InAppNotifications, BreakSettings |
| Infrastructure | UserPreferences, AppZSchema, AppZChunks |

Database definitions beside each module own their typed field mappings. Existing repositories, search, notifications, maintenance, imports, and exports use the active backend through the shared storage adapters. Guest mode retains the original five Dexie databases and local preferences.

User settings, the existing Sync toggle preference, and the color scheme are remote preferences. Guest copy also reads the legacy `appz_sync_enabled` preference. Endpoint/workspace selection, the saved API key, browser permissions, notification delivery bookkeeping, recovery drafts, floating-panel state, and timer runtime state remain device-local. Device-only state is not copied to QuillDB. Remote drafts and floating-panel keys are workspace-namespaced.

## Contracts and failure behavior

- The API key lives in a dedicated `appz-persistence-device` IndexedDB record; bearer tokens exist only in memory. IndexedDB is not a secure vault: scripts running on the app origin can access it. Use trusted devices and revoke compromised keys through the administrator.
- Unrestricted administrator keys, read-only keys, and keys spanning multiple databases cannot activate ordinary Key Login.
- Every physical batch names its database explicitly. No row-level `userId` filter is treated as an authorization boundary.
- Missing tables are created; incompatible column types or schema versions fail explicitly rather than dropping data.
- Text, safe integers, finite real numbers, JSON, boolean-as-integer, nullable/absent fields, timestamps, and Blob MIME information are preserved. `_present` tracks missing fields.
- Large serialized fields use `AppZChunks`. Writes, chunk replacement/deletion, revision checks, and related multi-record changes use short interactive transactions. Sticky Notes retains its 10 MiB attachment and 30 MiB per-note limits and encrypted payloads.
- Remote failures never redirect writes to IndexedDB. Errors remain visible; ambiguous network write outcomes instruct the user to reload and verify before retrying. Mutations are not automatically retried.
- Workspace transitions reject pending writes, cancel old requests, unmount editors, clear caches/stores, and discard protected-note material. Async encryption detects a changed workspace before saving.
- Remote views refresh after confirmed writes and poll every 30 seconds; this is not realtime synchronization or an offline queue.
- The notification bell's unread count and recent list poll every 30 seconds in both guest and remote modes. Changes without an explicit notification-query invalidation can take up to 30 seconds to appear while the app is active; other storage operations can still generate API requests.
- AppZ renews the bearer token automatically before it expires when a request is made, including after an idle or suspended tab resumes. Concurrent requests share a renewal. Reload also reauthenticates using the saved key. The server token still expires and the API key may expire, be revoked, or lose access; renewal failures are shown and never switch to guest storage. Mutations are not replayed after errors.
- Key Logout prevents further renewal and attempts to revoke the current and still-valid tokens issued during this page session; tokens from earlier reloads expire according to QuillDB policy. Logout cannot revoke the API key itself. To terminate access from other devices or invalidate the key, an administrator must revoke it in QuillDB.
- Offline logout removes local credentials but warns when server-side bearer revocation cannot be confirmed.

## Guest copy and backups

Copy is explicit, record-by-record, and preserves IDs, references, timestamps, binary data, and protected payloads. Existing remote IDs are skipped, not overwritten. Guest records are never deleted.

An interrupted copy reports inserted/skipped/failed counts and stops. Successfully copied remote IDs act as the durable retry checkpoint. The whole migration is not atomic; it is not a conflict-resolution or graph-merge tool.

Application import/export acts on the active workspace and excludes device credentials/bootstrap configuration. Existing module-specific export coverage is unchanged; use QuillDB administrator backups for complete server-level recovery.

## Deployment and operator prerequisites

- Deploy a trusted HTTPS endpoint; HTTP is accepted only for localhost development.
- Configure CORS for the AppZ origin and enable GUI key authentication, scoped database access, schema/batch APIs, and interactive transactions.
- Register each private workspace durably, then issue its single-database writable key. Ordinary AppZ login intentionally cannot register databases or issue keys.
- Ensure server request/value/transaction limits support chunked media operations. API backups, disk durability, retention, and administrator key rotation remain operator responsibilities.
- Never put an unrestricted operator key in frontend environment variables or browser storage.

The AppZ-owned [test provisioning helper](../../scripts/quill-workspace.mjs) creates isolated workspaces/scoped keys using an administrator key read into process memory. It is not invoked by the application. Cleanup revokes test keys and unregisters only test-created databases. QuillDB retains their physical files after unregistering; AppZ tests do not delete external files.

See [validation instructions and coverage](./persistence-validation.md).
