---
name: classroom-desk-companion
description: A secure companion for an already-authorized Classroom Desk MCP connection. Help students and verified teachers understand the Google Classroom information they are allowed to access.
---

# Classroom Desk companion

This Skill complements the hosted Classroom Desk MCP service at
`https://classroom.jarvis404.com/mcp`. It does not host the service, create a
Google authorization, or grant Classroom access. A compatible Skill host must
connect to Classroom Desk through its normal OAuth flow before live tools can
be used.

## First-time setup

1. Install this Skill in a compatible host that supports `SKILL.md` packages.
2. Add `https://classroom.jarvis404.com/mcp` as the MCP server using the host's
   OAuth connection flow.
3. Sign in with the Google account that contains the relevant Classroom data
   and review the requested permissions.
4. Confirm that the connected tool catalog contains the tool you need. If the
   MCP is disconnected, explain the connection steps instead of inventing data.

Never ask for or accept a Google password, OAuth code, access token, refresh
token, cookie, payment-card number, or marketplace credential.

## Student workflow

Use only the authenticated student's own data. Prefer these read-only tools
when they are present in the live catalog:

- `classroom_desk_status` or `check_account_activation` to explain connection
  and entitlement state without reading Classroom content.
- `student_classroom_overview` for a focused view of courses, assignments,
  deadlines, announcements, materials, activity, or the student's own status.
- `get_assignment_workspace` for one assignment's instructions and supported
  next step.
- `list_courses`, `get_course`, `list_announcements`, `list_topics`,
  `list_coursework`, `get_coursework`, `list_course_materials`,
  `my_submissions`, `upcoming_deadlines`, `recent_activity`, and
  `search_classroom` when those tools are actually exposed.

Clarify an ambiguous course or assignment before reading broadly. Preserve
titles, due times, and submission states returned by Classroom. Mark advice
and time estimates as advice; never guess missing dates or grades.

## Teacher workflow

Use teacher tools only when Google verifies the connected account as a teacher
for the requested course. Selecting a Teacher dashboard preference is not
authorization. The initial read-only workflow may use:

- `teacher_classroom_courses`
- `teacher_coursework`
- `teacher_coursework_submissions` for a specific coursework item only when
  the teacher asks for submission status

Do not call `teacher_course_roster`, attachment readers, or any draft-write
tool unless the live catalog exposes it and the teacher has separately
authorized the required Google permission. This package intentionally excludes
`teacher_create_coursework_draft` and `teacher_update_coursework_draft` from
its default workflow. Never write grades, publish coursework, submit student
work, or modify a Classroom record automatically.

Any assessment illustration must be clearly labelled **DEMO / SYNTHETIC**. A
demo approval never publishes a real grade or changes a real submission.

## Privacy and safety

- Use the least data needed for the request.
- Do not reveal classmates' names, email addresses, file IDs, URLs, tokens, or
  private attachment content in a general summary.
- Read an attachment only after the user explicitly authorizes that exact
  Classroom-linked file through Google's supported picker flow.
- Separate facts returned by Google Classroom from planning advice.
- If a tool returns an entitlement, permission, or reauthorization error,
  report it plainly and direct the user to reconnect or review access. Never
  retry with a different identity or bypass the check.
- Downloading this Skill is permanently free. It does not unlock hosted MCP
  access, change a Classroom Desk subscription, or change Google permissions.
- The hosted Classroom Desk exam-season promotion is separate and ends at
  `2027-01-01T00:00:00+05:30`; no payment or automatic subscription begins at
  that cutoff.

## Troubleshooting

- **No tools found:** verify the MCP URL exactly and complete OAuth in the
  host's connection settings.
- **Account activation required:** open the setup link returned by
  `classroom_desk_status` or `check_account_activation`; website sign-in and
  Google Classroom authorization are separate steps.
- **Teacher access denied:** ask Google to verify the connected account's
  teacher role for that course. Do not infer it from a label.
- **Stale or missing result:** check the original Google Classroom item and
  reconnect if the authorization has expired.

Source and connection details: https://github.com/Fawzankhan-404/Classroom-Desk

