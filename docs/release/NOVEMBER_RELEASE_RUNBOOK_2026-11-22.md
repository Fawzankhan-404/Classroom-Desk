# Classroom Desk November release runbook

Status: **prepared, not deployed**
Candidate: `d5ba82f056b1d28808b35ca6651a13dce0cc2806`
Branch: `codex/classroom-november-launch-20261120`
Worktree: `F:\Fawzan\GPT-Classroom-nov2026-candidate`
Target: November 23, 2026, 00:00 Asia/Kolkata

## Readiness evidence

- Integrated full suite: 60 files, 654 tests passed.
- `npm run check`: passed.
- `npm run build`: passed.
- `npm run build:worker`: passed (dry-run only).
- Production-candidate Wrangler dry-run: passed (no upload or deployment).
- `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities.
- Skill packages: the existing Student and Teacher ZIPs each contain `SKILL.md` only. Their current SHA-256 values are recorded in the consolidated release report; no package was regenerated in this pass.
- Migration `0017_skill_download_requests.sql`: applied and insert/count verified only in Wrangler's isolated local D1 database; production was not touched.
- Isolated D1 recovery rehearsal: local SQL export imported into a separate local database; source and recovered request counts both equal 1. This is documented under `verification/isolated-d1/` and does not satisfy the protected production-backup gate.
- Local Worker browser QA: rendered at 375, 768, 1024, and 1440 CSS pixels. Verified `/skills`, download response headers/checksum, real counter increment, Student/Teacher plan dialogs, mobile navigation, and marquee pause/resume.
- `git diff --check`: passed; existing LF/CRLF warning only.
- Candidate baseline tracks the verified active Worker version `6aef1d30-8c2b-47da-9973-c35740804611`.

The following gates remain **unverified and must not be marked passed**: authenticated reviewer/teacher OAuth and MCP acceptance, production encrypted-record compatibility, protected D1 backup/isolated restore rehearsal, and final owner GO approval.

## Manual deployment workflow

Run from the candidate worktree at or after the approved activation time. Prepare sanitized metadata and evidence files according to `docs/release/PRODUCTION_RELEASE_PREFLIGHT.md`; they must contain names/settings only and no secret values.

```powershell
Set-Location 'F:\Fawzan\GPT-Classroom-nov2026-candidate'
.\scripts\deploy-approved-release.ps1 `
  -GoDecision GO `
  -ExpectedCommit d5ba82f056b1d28808b35ca6651a13dce0cc2806 `
  -MetadataPath .\release-evidence\metadata-names-only.json `
  -EvidencePath .\release-evidence\release-evidence.json `
  -Execute
```

The script refuses a wrong branch, wrong commit, `NO-GO`, missing preflight evidence, or a preflight result other than `GO`. Without `-Execute`, it validates identity only and performs no deployment.

## Safe scheduling option (not activated)

An owner may create a disabled Windows Task Scheduler task that invokes the guarded command above at `2026-11-23T00:00:00+05:30`. Do not create or enable that task until every preflight gate is evidenced and the owner has made the explicit GO decision. The existing Worker `scheduled` handler must not be repurposed for deployment activation.

## Rollback

After a failed smoke check, preserve logs and immediately roll back to the exact prior version recorded by the preflight metadata:

```powershell
npx wrangler rollback <previous-worker-version-id> --name classroom-desk --yes --message "Rollback November release"
```

Then verify `/`, `/health`, `/ready`, OAuth authorization-server metadata, protected-resource metadata, and unauthenticated `/mcp` (expected 401). D1 restore and migration replay remain separate protected procedures; never restore over production without the owner-approved recovery plan.

## Prohibited actions

Do not deploy stale `main`, modify production D1, activate billing, change Agensi listings, bypass preflight, or expose secrets. This runbook was prepared only; no deployment, scheduling, upload, or activation was performed.
