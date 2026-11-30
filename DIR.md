# Classroom Desk repository index

Classroom Desk connects Google Classroom with ChatGPT through an authenticated
website and MCP service. The repository contains the server-rendered website,
Google OAuth and Classroom integrations, subscription support, and isolated
synthetic demonstrations.

## Source map

- `src/public/` — public OAuth, MCP, storage adapters, and provider interfaces.
- `src/saas/` — website routes, sessions, account data, administration, billing,
  referrals, and account recovery.
- `migrations/` — versioned database changes. Review and rehearse migrations
  before applying them to production.
- `docs/` — setup, architecture, security, release, and feature documentation.
- `scripts/` — reviewed operational and local verification tools.
- `wrangler*.jsonc` — Worker configurations; inspect bindings and target names
  before running Wrangler commands.

## Account recovery

The owner-reviewed legacy-account recovery flow and its manual evidence
standard are documented in
[`docs/release/LEGACY_ACCOUNT_RECOVERY.md`](docs/release/LEGACY_ACCOUNT_RECOVERY.md).
The recovery flow is an additive release candidate and requires migrations
0013–0014. It has not been applied to production. Existing Worker compatibility,
encrypted-record compatibility, and coordinated recovery remain separate
production release gates. See
[`docs/release/PRODUCTION_RELEASE_PREFLIGHT.md`](docs/release/PRODUCTION_RELEASE_PREFLIGHT.md)
for the release checks.

The encrypted-record verifier procedure is in
[`docs/release/ENCRYPTED_RECORD_VERIFICATION.md`](docs/release/ENCRYPTED_RECORD_VERIFICATION.md).
It has not been run against production records. Never put keys, tokens, account
data, or production ciphertext in source control or diagnostic output.

## Validation

Run `npm test`, `npm run check`, and `npm run build` for local validation.
Synthetic and local Worker tests do not establish live Google OAuth, production
encryption compatibility, or production deployment safety.

### Isolated D1 recovery rehearsal — 2026-10-21

On the existing synthetic-only release-readiness D1, migration 0014 was
applied, restored to a pre-0014 Time Travel bookmark, and reapplied. The
synthetic fixture counts (5 users and 2 payments) were preserved, and
`PRAGMA foreign_key_check` returned no violations. This did not use production
data or verify production backup restoration, v22 behavior parity, or the
production encryption key. No Worker was deployed.

### Detached Google identity reset candidate — 2026-10-22

Migrations 0015–0016 and the detached-identity OAuth changes are committed in
the release-readiness branch. Migration 0015 makes active Google bindings
nullable and unique only when present. Migration 0016 has exact aggregate
preconditions and archives bindings before the authorized authentication
reset. The protected October 22 copy rehearsal preserved 11 historical user
rows, all 11 trial rows, the subscription, 6 payments, 16 webhook events, and
13 OAuth clients; the promised October 22–29 trials remained active. The
rehearsal also confirmed the fail-closed count guard and no foreign-key errors.
Wrangler local D1 applied 0015; 0016 correctly remained blocked on an empty
database. Production still runs Worker v24, and migrations 0015–0016 are
pending there. No production deployment or D1 write occurred. Exact v24 source
compatibility and production encrypted-profile compatibility remain
unverified release gates. A readable detached profile can use the same
recovery-only Google sign-in and independent owner-review flow; restoration
occurs only after a matching archived subject and a fresh OAuth callback.


### Verified production PDF release — 2026-10-23

- Candidate commit 6999ed52f6a1bcc738f518dfa8b64b545cd32a00 is deployed to production Worker classroom-desk, version 5d0491c0-0865-4c78-8531-4eb1d958e63c, at 100% traffic. Deployment 1a9c7bbe-b603-44f1-81a4-435243c6435f completed at 03:55:50 UTC.
- Production health/readiness, OAuth metadata, unauthenticated MCP rejection, authenticated status, courses, and coursework passed.
- Workerd PDF integration passed; full suite 618/618, typecheck, build, npm audit (0 vulnerabilities), Gitleaks, Wrangler production dry run, and diff check passed.
- The exact Picker selection was read once. The response exceeded captured context, so extracted text could not be asserted; replay returned authorization_not_found. Real PDF content acceptance remains unverified.
- GitHub PR #14 is open to protected main; CI was running at checkpoint. No D1 writes, migrations, secret changes, or billing changes occurred in this pass. See PRODUCTION_AUDIT.md.


### GitHub release synchronization — 2026-10-23

- PR #14 merged to protected main at 61b12567354a665e1af65bd499c8f46b8a5c72b6. The merge tree matches tested PR head 6999ed52f6a1bcc738f518dfa8b64b545cd32a00; the PR quality workflow passed.
- GitHub now lists only protected main. Canonical local checkout F:\Fawzan\GPT-Classroom is on main tracking origin/main at the merge commit. The release worktree and its pre-existing DIR.md edit remain preserved; the primary checkout's 83 changes remain untouched.
- No separate post-merge workflow run was returned. The merged tree is identical to the tested PR head.

### Local worktree consolidation — 2026-10-23

- Canonical checkout is `F:\Fawzan\GPT-Classroom`, `main` at `61b12567354a665e1af65bd499c8f46b8a5c72b6`, equal to `origin/main`.
- Recovery-first cleanup removed 24 worktrees; two remain. The original `F:\Fawzan\GPT-googleclassroom` checkout stays because it contains the preserved 83 changes, is the shared Git root, and two Codex-launched `node dist/index.js` processes still use it.
- Full encrypted recovery inventory, hashes, archived refs, removal paths, and restoration notes are in `F:\Fawzan\Classroom-Desk-Recovery\2026-10-23\RECOVERY_MANIFEST.md`. No production resources were touched.

### Canonical directory consolidation — 2026-10-23

`F:\Fawzan\GPT-Classroom` is now a standalone Git checkout on `main` at `61b12567354a665e1af65bd499c8f46b8a5c72b6`, synchronized with `origin/main`. All 72 source refs were preserved under `refs/archive/source/*`; 618 tests, typecheck, build, and `git fsck --full` passed. The original `F:\Fawzan\GPT-googleclassroom` checkout remains temporarily because live Codex-child stdio services PIDs 11400 and 13116 still use it; no processes were stopped. See `WORKTREE_MANIFEST.txt` and the protected recovery manifest for details.
### Codex MCP launch follow-up — 2026-10-23

- Inspected `C:\Users\DELL\.codex\config.toml`: it has no Classroom Desk MCP server entry and no reference to `F:\Fawzan\GPT-googleclassroom`; the only configured local MCP entries are unrelated. The Classroom Desk process is host-managed rather than editable through that file.
- Latest process check: PID 13116 exited; PID 11400 remains a Codex child running `node dist/index.js` with CWD `F:\Fawzan\GPT-googleclassroom`, no listening port. Source confirms the server uses `StdioServerTransport` in `src/server.ts`.
- The supported manual migration action is to update/re-add the Classroom Desk stdio server in the Codex host's MCP configuration with command `node`, working directory `F:\Fawzan\GPT-Classroom`, and argument `dist/index.js`, preserving its existing environment privately; then use the host's reconnect/restart control and confirm PID 11400 exits. No credentials were displayed or changed.
- The 82-file recovery archive integrity verifier returned 82 authenticated artifacts and zero failures. Current original HEAD matches the archived HEAD and current status count remains 83. Exact path-by-path status comparison to the encrypted status snapshot was not completed because the local decrypt-and-compare invocation was blocked by tool policy. The original checkout was left untouched.
- Cleanup remains **BLOCKED**: canonical Git is independent and validated, but the process-dependent original checkout remains. Two Git working directories are still present.