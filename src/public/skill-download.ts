import { createHash } from "node:crypto";

export const SKILL_VERSION = "1.0.0";
export const SKILL_RELEASE_DATE = "2026-11-22";
export const SKILL_MCP_ENDPOINT = "https://classroom.jarvis404.com/mcp";

const files = [
  { name: "SKILL.md", body: String.raw`---
name: classroom-desk-companion
description: A secure companion for an already-authorized Classroom Desk MCP connection. Help students and verified teachers understand the Google Classroom information they are allowed to access.
---

# Classroom Desk companion

This Skill complements the hosted Classroom Desk MCP service at
https://classroom.jarvis404.com/mcp. It does not host the service, create a
Google authorization, or grant Classroom access. A compatible Skill host must
connect through its normal OAuth flow before live tools can be used.

## Setup

Install this package in a compatible Skill host, add the canonical MCP endpoint,
complete the host's OAuth flow, and review Google's requested permissions. Then
inspect the live tool catalog before using a tool. If the MCP is disconnected,
explain how to connect it instead of inventing data.

Never ask for or accept a Google password, OAuth code, access token, refresh
token, cookie, payment-card number, or marketplace credential.

## Student workflow

Use only the authenticated student's own data. Prefer these read-only tools when
they are present: classroom_desk_status, check_account_activation,
student_classroom_overview, get_assignment_workspace, list_courses, get_course,
list_announcements, list_topics, list_coursework, get_coursework,
list_course_materials, my_submissions, upcoming_deadlines, recent_activity, and
search_classroom. Clarify ambiguous courses before reading broadly. Preserve
returned titles, due times, and submission states; never guess missing dates or
grades.

## Teacher workflow

Use teacher tools only when Google verifies the connected account as a teacher
for the requested course. Selecting a Teacher preference is not authorization.
The default read-only workflow may use teacher_classroom_courses,
teacher_coursework, and teacher_coursework_submissions for a requested course or
item. Draft-write tools are excluded. Never write grades, publish coursework,
submit student work, or modify Classroom automatically.

Assessment illustrations are DEMO / SYNTHETIC. Demo approval never changes a
real grade or submission.

## Privacy and safety

- Use the least data needed and do not reveal classmates' private details.
- Read an attachment only after explicit authorization through Google's picker.
- Separate Classroom facts from planning advice.
- Report entitlement or reauthorization errors; never bypass them.
- This download is permanently free. It does not unlock hosted MCP access,
  change a subscription, or change Google permissions.
- The hosted exam-season promotion ends at 2027-01-01T00:00:00+05:30; no
  payment or automatic subscription begins at that cutoff.

## Troubleshooting

No tools: verify the endpoint and complete OAuth. Activation required: follow
the setup link returned by the status tool. Teacher denied: ask Google to verify
the teacher role for that course. Stale result: check the original Classroom
item and reconnect if needed.

Source: https://github.com/Fawzankhan-404/Classroom-Desk
` },
  { name: "references/connection.md", body: String.raw`# Classroom Desk connection reference

Canonical MCP endpoint: https://classroom.jarvis404.com/mcp

Classroom Desk is an independent integration. Installing this Skill never
creates an account or grants a plan. Inspect the live MCP catalog and its
annotations before using a tool. Student reads are limited to the connected
student; teacher reads require Google's course-level teacher verification.
Draft-write tools are excluded from the default workflow.

Never place OAuth credentials or private Classroom records in Skill files,
support tickets, or prompts.
` },
] as const;

const encoder = new TextEncoder();
const crcTable = (() => { const table = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } return table; })();
function crc32(data: Uint8Array): number { let crc = 0xffffffff; for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function u16(value: number): number[] { return [value & 0xff, (value >>> 8) & 0xff]; }
function u32(value: number): number[] { return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]; }

export function buildSkillZip(): Uint8Array {
  const local: number[] = []; const central: number[] = []; let offset = 0;
  for (const file of files) { const name = encoder.encode(file.name); const body = encoder.encode(file.body); const sum = crc32(body);
    local.push(...[0x50,0x4b,0x03,0x04],...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(sum),...u32(body.length),...u32(body.length),...u16(name.length),...u16(0),...name,...body);
    central.push(...[0x50,0x4b,0x01,0x02],...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(sum),...u32(body.length),...u32(body.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset),...name); offset = local.length;
  }
  return Uint8Array.from([...local,...central,...[0x50,0x4b,0x05,0x06],...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(central.length),...u32(local.length),...u16(0)]);
}
let cachedZip: Uint8Array | undefined;
export function skillZip(): Uint8Array { return cachedZip ??= buildSkillZip(); }
export function skillSha256(): string { return createHash("sha256").update(skillZip()).digest("hex"); }

export type SkillStats = { total: number; today: number; month: number };
const escape = (value: string): string => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
export function renderSkillPage(stats: SkillStats): string { const checksum = skillSha256(); return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Classroom Desk Skill | Classroom Desk</title><meta name="description" content="Download the free Classroom Desk Skill and connect it to your authorized Google Classroom MCP."><link rel="canonical" href="https://classroom.jarvis404.com/skills"><style>body{margin:0;background:#fbfcfa;color:#10231c;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:1120px;margin:auto;padding:64px 24px 88px}.crumb{color:#087a58;font-weight:700}.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:64px;align-items:center;padding:48px 0 72px}.eyebrow{color:#087a58;font-size:.78rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}.badge{display:inline-flex;border:1px solid #7ac8a7;border-radius:999px;padding:4px 11px;color:#07543f;font-size:.8rem;font-weight:800;background:#e6f5ee}h1{font-size:clamp(2.5rem,5vw,4.5rem);line-height:1.02;letter-spacing:-.055em;margin:14px 0 22px;max-width:10ch}h1 span{color:#087a58}h2{font-size:clamp(1.65rem,3vw,2.35rem);line-height:1.1}.lead{font-size:1.13rem;max-width:58ch;color:#53645b}.actions{display:flex;gap:12px;flex-wrap:wrap;margin:28px 0}.button{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:11px 17px;border-radius:8px;background:#087a58;border:1px solid #087a58;color:#fff;font-weight:800;text-decoration:none}.button.secondary{background:transparent;color:#07543f}.hero-art{background:#07543f;color:#eafff4;padding:30px;border-radius:22px}.hero-art strong{display:block;font-size:3.5rem;line-height:1}.hero-art code{display:block;margin-top:18px;overflow-wrap:anywhere;color:#baf1d5}.steps{border-top:1px solid #cfe3d8;border-bottom:1px solid #cfe3d8;padding:42px 0}.step-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:26px}.step{padding-right:20px;border-right:1px solid #cfe3d8}.step:last-child{border-right:0}.step b{display:block;color:#087a58;font-size:1.7rem}.step p,.note,.fine{color:#53645b}.details{display:grid;grid-template-columns:1fr 1fr;gap:48px;padding:70px 0}.details ul{padding-left:20px}.stats{display:flex;gap:32px;flex-wrap:wrap;margin-top:22px}.stat strong{display:block;font-size:1.8rem;color:#07543f}.stat span{color:#53645b;font-size:.9rem}.countdown{margin-top:24px;padding:18px 20px;border-left:3px solid #6ac59c;background:#eff9f3}.countdown strong{display:block;color:#07543f}@media(max-width:760px){main{padding:34px 18px 56px}.hero{grid-template-columns:1fr;gap:28px;padding-top:32px}.step-grid,.details{grid-template-columns:1fr}.step{border-right:0;border-bottom:1px solid #cfe3d8;padding:0 0 20px}.step:last-child{border-bottom:0}.hero-art strong{font-size:2.8rem}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style></head><body><main><a class="crumb" href="/">← Classroom Desk</a><section class="hero"><div><span class="badge">FREE DOWNLOAD</span><p class="eyebrow">A companion for your connected Classroom</p><h1>Your Classroom. Your AI Assistant. <span>One Free Skill.</span></h1><p class="lead">Download the Classroom Desk Skill, connect the MCP, and explore only the Google Classroom workflows your account has authorized.</p><div class="actions"><a class="button" href="/api/skills/classroom-desk/download">Download Skill</a><a class="button secondary" href="#how-it-works">How it works</a></div><p class="note">The Skill is permanently free. Downloading it does not grant hosted MCP access or Google permissions.</p></div><aside class="hero-art" aria-label="Skill package details"><span class="eyebrow">Ready to connect</span><strong>v${escape(SKILL_VERSION)}</strong><p>Student guidance, verified teacher reads, and safe OAuth troubleshooting.</p><code>${escape(SKILL_MCP_ENDPOINT)}</code></aside></section><section id="how-it-works" class="steps"><p class="eyebrow">Three steps</p><h2>From download to useful context.</h2><div class="step-grid"><article class="step"><b>01</b><h3>Download Skill</h3><p>Install the versioned package in a compatible Skill host.</p></article><article class="step"><b>02</b><h3>Connect MCP</h3><p>Add the canonical endpoint and complete the host's normal OAuth flow.</p></article><article class="step"><b>03</b><h3>Use Classroom Desk</h3><p>Ask about authorized courses, work, deadlines, and supported teacher reads.</p></article></div></section><section class="details"><div><p class="eyebrow">Compatible by design</p><h2>Clear about what is live.</h2><ul><li>OAuth is required for live Classroom data.</li><li>Student and Teacher preferences never grant Google permissions.</li><li>Teacher draft writes are excluded from the default workflow.</li><li>Demo assessment data is always labelled synthetic.</li></ul></div><div><p class="eyebrow">Verified package</p><h2>Inspect it before installing.</h2><p class="note">Version ${escape(SKILL_VERSION)} · released ${escape(SKILL_RELEASE_DATE)} · ZIP contains SKILL.md and a connection reference.</p><p><strong>SHA-256</strong><br><code>${escape(checksum)}</code></p><p><a href="https://github.com/Fawzankhan-404/Classroom-Desk" rel="noopener noreferrer">View the source on GitHub ↗</a></p><div class="stats" aria-label="Aggregate download requests"><div class="stat"><strong>${stats.total}</strong><span>Total download requests</span></div><div class="stat"><strong>${stats.today}</strong><span>Today</span></div><div class="stat"><strong>${stats.month}</strong><span>This month</span></div></div></div></section><section class="countdown" data-skill-countdown data-cutoff="2027-01-01T00:00:00+05:30"><strong>Exam season? Don't worry. We've got your back.</strong><span data-countdown-label>Eligible hosted features are free until January 1, 2027 at 00:00 IST.</span></section><p class="fine">Download requests are aggregate operational counts, not unique users or installation confirmations. Caching, retries, interrupted transfers, and blocked requests can make counts differ from completed installations. Google authorization and any separate hosted-service entitlement remain independent.</p></main><script>(()=>{const root=document.querySelector('[data-skill-countdown]');if(!root)return;const cutoff=Date.parse(root.dataset.cutoff||'');const label=root.querySelector('[data-countdown-label]');const tick=()=>{const left=Math.max(0,cutoff-Date.now());if(left===0){label.textContent='The hosted-feature promotion has ended. The Skill download remains permanently free.';return}const s=Math.floor(left/1000),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),sec=s%60;label.textContent='Eligible hosted features are free for '+d+'d '+String(h).padStart(2,'0')+'h '+String(m).padStart(2,'0')+'m '+String(sec).padStart(2,'0')+'s, until January 1, 2027 at 00:00 IST.';setTimeout(tick,1000)};tick()})();</script></body></html>`; }

