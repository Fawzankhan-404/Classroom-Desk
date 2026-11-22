# Classroom Desk Skill Download Center — Readiness

Date: 2026-11-22  
Branch: `codex/classroom-november-launch-20261120`  
Integrated candidate base: `7f092c31a6c2f4e957c7c4ce32540c59ad092309`  
Production: unchanged; no deployment or D1 migration was performed.

## Implemented locally

- `/skills` presents the permanent free Skill download, exact hosted-service promotion cutoff, OAuth boundary, aggregate download metrics, and GitHub source link.
- `/api/skills/classroom-desk/download` returns the versioned ZIP after recording a request; failed inserts do not count.
- `/api/skills/classroom-desk/stats` returns aggregate request totals only. It does not claim installs or unique users.
- `skills/classroom-desk/SKILL.md` and `references/connection.md` define Student read workflows and Teacher read-only workflows. Teacher draft/submission writes are excluded.
- `/pricing` adds a clearly separate permanent-free Skill offer, preserves the existing ₹9/₹99/₹199 hosted plan display, and provides truthful Student/Teacher details dialogs without fake checkout.
- The homepage includes the free Skill promotion and three-step download/connect/use explanation.
- Migration `0017_skill_download_requests.sql` is prepared but not applied to any production database.

## Verification evidence

- `npm run check`: PASS
- `npm run build`: PASS
- `npm run build:worker`: PASS (Wrangler dry-run only)
- `npm test`: PASS — 60 test files, 633 tests
- Focused Skill suite: PASS — 2 tests
- ZIP contents: PASS — exactly `SKILL.md`, `references/connection.md`
- ZIP SHA-256: `6990036be61852c53fe776675956db0798c1b51c9415a371c169c34b4ff8d23c`
- Artifact: `releases/skills/classroom-desk-1.0.0.zip`

## Release gates and blockers

- `npm audit --omit=dev --audit-level=high`: BLOCKED by 8 moderate advisories in existing Hono/node-server/glob/minimatch dependency chains. No automated audit fix was applied because it could alter the approved baseline.
- Authenticated OAuth/MCP acceptance: NOT RUN in this local feature worktree; requires approved test accounts and live provider evidence.
- Encrypted D1 snapshot and isolated restore rehearsal: NOT VERIFIED here; must be completed by the release owner before any deployment.
- Browser screenshots at 375/768/1024/1440: NOT captured from a running local Worker in this pass. Source-level and test verification do not substitute for rendered QA.
- Production preflight and scheduling: NOT activated. The guarded deployment workflow must receive an explicit GO after all gates pass.

## Safe handoff

Review the diff in this feature worktree, decide whether to integrate it into the midnight candidate, apply migration `0017` only through the approved D1 release procedure, and rerun the candidate's release preflight. No marketplace, billing, Agensi, production, or scheduling action is authorized by this worktree.

