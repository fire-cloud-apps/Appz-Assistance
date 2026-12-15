# Persistence validation

## Reproduce

Run `npm run test:persistence` for isolated unit tests. Live tests are opt-in and require a running authorized QuillDB instance and an unrestricted test operator credential in a local ignored file. They never use that operator credential for ordinary browser login.

PowerShell:

```powershell
$env:APPZ_LIVE_TEST='1'
$env:APPZ_QUILL_ENV_FILE='<authorized local .env containing QUILLDB_API_KEY>'
$env:NODE_USE_SYSTEM_CA='1'
$env:APPZ_BROWSER_TEST='1'
$env:APPZ_BROWSER_EXECUTABLE='<installed Chromium executable>'
$env:APPZ_BROWSER_URL='http://localhost:19084'
npm run test:persistence -- --reporter=verbose
```

The API defaults to `https://localhost:5001`; override with `APPZ_QUILL_ENDPOINT`. Start AppZ separately with `npm run dev`. System CA trust is required; tests do not disable TLS verification. QuillDB login rate limits apply.

Additional checks:

```powershell
npm run build -- --outDir .persistence-build-check
npm run lint:persistence
npm run lint
```

The alternate build directory avoids overwriting existing distribution files.

## Acceptance coverage

- Guest CRUD remains local; disconnected and failed remote writes cannot fall back locally.
- Connection validation rejects insecure foreign HTTP endpoints, embedded credentials, and a shared `AppZ` database.
- Physical database batches, explicit transaction commits/rollbacks, response failures, redirect refusal, boolean/null/absent fields.
- Real API create/read/update/delete across all 16 application tables and both preference/metadata tables.
- More than 100 records read completely, repeat schema initialization, preference rehydration.
- Server-enforced cross-workspace denial and denial of scoped-key server-wide administration.
- Sticky revision conflicts, history, three 10 MiB attachments, the 30 MiB quota, encrypted reload/decryption, and orphan-free chunk cleanup.
- Guest copy is idempotent and preserves source records and existing remote edits.
- Chromium: Settings configuration, animated Key Login, task creation/read-back/reload, Notes folder save, Sticky Notes autosave, Finance investor save, module route smoke checks, explicit network failure, retained failed Finance edits, logout/key deletion, and task retrieval from a fresh isolated browser context.

## Results and limitations

Verified against the running localhost QuillDB API and Chromium:

| Check | Result |
| --- | --- |
| Complete opt-in persistence suite | **14/14 passed**, including browser execution and test-resource cleanup |
| Unit boundary cases | 7 passed |
| Live API/browser scenarios | 7 passed |
| TypeScript and production build | Passed with alternate output directory |
| Focused persistence lint | Passed |
| Related preference/Finance integration lint | Passed |
| Repository-wide lint | Blocked by the existing missing flat configuration |

The production build reports a bundle-size advisory; it completes successfully. The task-owned alternate build directory was removed after validation. No real user records were used, and no credentials were written to reports.

The repository-wide `npm run lint` has a pre-existing ESLint 9 configuration failure: no flat `eslint.config.*` is present. `npm run lint:persistence` provides focused validation without changing unrelated repository lint configuration.

This is local API/Chromium acceptance evidence, not certification of every UI action, browser, physical device, production deployment, or server-restart/disk-failure durability. No server restart or external source/configuration edit was performed.

Tests create uniquely named `appz-e2e-<timestamp>` workspaces and scoped keys. Cleanup unregisters only those databases and revokes their keys. Server-managed files retained by QuillDB after unregistering are deliberately not deleted; an operator may remove them under its own retention policy.
