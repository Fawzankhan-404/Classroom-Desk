# Classroom Desk release-guard review — 30 November 2026

## Scope

This review covers the three remaining gates in `scripts/production-release-preflight.mjs`:

- `productionSourceBehaviorCompatibility`
- `syntheticD1MigrationAndTimeTravelRestore`
- `coordinatedRollback`

No guard logic or production state was changed by this review.

## Findings

### 1. Source-behavior compatibility

The intent is necessary: the candidate must not regress existing public routes, OAuth/MCP authorization, entitlement enforcement, billing boundaries, or user-data compatibility.

The current implementation is unnecessarily absolute because it requires a deployed/isolated runtime proof that Cloudflare cannot provide without either an Access-protected Version URL or a second Worker. Existing evidence is strong but not equivalent to a live candidate runtime:

- 60 test files and 654 tests pass.
- Candidate Wrangler production dry-run passes.
- Production smoke matrix passes `/`, `/health`, `/ready`, `/pricing`, `/connect`, OAuth metadata, protected-resource metadata, and unauthenticated `/mcp` (401).
- Authenticated production MCP status, course listing, coursework listing, and topics listing pass.
- The only schema change is additive `0017_skill_download_requests.sql`.

Proposed replacement gate: `productionSourceBehaviorCompatibility` passes only when the above evidence is recorded together with a reviewed source-diff compatibility checklist covering routes, OAuth/MCP, subscriptions, billing, encryption, entitlements, and existing data. Residual risk: candidate code is not exercised through a distinct live URL before cutover.

### 2. D1 Time Travel rehearsal

The recovery intent is necessary, but the current requirement is technically impossible to satisfy safely for production: Cloudflare Time Travel restore is in-place and Cloudflare does not provide a production-D1 clone/fork for an isolated restore.

Verified compensating controls:

- Exact production D1 identity and migration ledger verified.
- Full production SQL export encrypted outside repositories; SHA-256 recorded in the release report.
- Encrypted export restored into an isolated offline D1 directory.
- Migration `0017_skill_download_requests.sql` replayed locally; synthetic request row verified.
- Production migration applied only after the protected export and isolated rehearsal.
- Production Time Travel bookmark exists and is preserved but was not used destructively.

Proposed replacement gate: rename the requirement to `protectedD1RecoveryControl` and require (a) protected export integrity, (b) isolated restore/replay/data-preservation checks, (c) verified production Time Travel bookmark, and (d) an explicit emergency procedure stating that any production Time Travel restore requires a separate incident authorization. Residual risk: no non-destructive proof of restoring the live database from its Time Travel bookmark.

### 3. Coordinated Worker rollback

Rollback readiness is necessary. An isolated rollback rehearsal is not available on the existing Worker without uploading a second version and serving it through a protected URL or changing production deployment state. Current account inventory has no Access application and Version URLs are disabled.

Verified compensating controls:

- Previous production version `6aef1d30-8c2b-47da-9973-c35740804611` remains retained and is the active 100%-traffic version.
- Worker deployment history contains a prior real rollback.
- Candidate migration is additive and does not remove or alter existing tables.
- Protected D1 export, restore and migration replay are available.
- Guarded rollback command and post-rollback smoke matrix are documented.

Proposed replacement gate: `coordinatedRollbackReady` passes when the previous version is retained, prior rollback history is verified, migration compatibility is additive, protected D1 restore/replay is evidenced, and the exact rollback/post-rollback smoke procedure is recorded. Residual risk: the candidate-to-baseline transition has not been exercised on a live isolated Worker.

## Approval boundary

The proposed changes are guard-policy changes, not bypasses. They trade unsupported pre-deployment rehearsals for explicit compensating controls and documented residual risk. Approval is required before editing the guard, changing evidence booleans, pushing, or deploying.
