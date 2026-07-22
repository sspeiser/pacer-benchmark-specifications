# Baseline (v0.2.0)

## Status

This is a **marker spec**, not a change spec. The spec history (`NNN-v<VERSION>-<description>`) is append-only and needs a `000` entry to anchor the timeline, but there is no "before" state to diff against here. No prior spec motivated this one; the system simply exists at this snapshot.

Specs from `001` onward describe actual changes and follow the full Motivation / Goal / Functional Requirements / Acceptance Criteria / Non-Goals format defined in `AGENTS.md`. This one does not, for the reason above.

## What this snapshot covers

Pacer is a course-pacing tool: students enroll in course runs, work through units and required tests on a pace (`sprint` / `normal` / `marathon`), and instructors track participant progress.

At this snapshot, the product supports:

- **Auth** — session-based login/logout, wrong-password handling, unauthenticated redirect.
- **Privacy consent** — first-login consent gate, blocks further use until accepted, no redirect loop once accepted.
- **Courses** — course list/detail, enrollment access requests for non-enrolled users, navigation into units/tests, access blocked until approved.
- **Course runs** — multiple runs per course (open/closed by date), enroll/unenroll, per-run test dates.
- **Units** — per-unit progress badges (not started / in progress / done), learning-goal checkboxes, "mark complete" gated on all goals being checked.
- **Learning goals** — mark/unmark, persistence across page loads, display as checked (✓).
- **Materials** — required vs. optional materials, type badges (VIDEO/BOOK/TEXT/ARTICLE/EXERCISE/QUIZ/WORKBOOK/OTHER), click-through logged to `activity_log`.
- **Tests** — registration/unregistration for test dates, deadline cutoff (can't register/unregister past a point), pass/fail result badges.
- **Instructor: overview** — per-participant status rows (green/red/etc.), consistent with the student-facing units page.
- **Instructor: participants** — view participants, change a participant's pace, remove a participant (revokes access).
- **Instructor: requests** — view pending access requests, approve (grants access) or reject (stays blocked).
- **Instructor: test dates** — create test dates via form, record results per participant, CSV export.

The authoritative, executable definition of all of the above is the Playwright suite in `playwright/` (61 tests across the 12 files in `playwright/tests/`, at the `v0.2.0` tag). Where this prose and the tests disagree, the tests win.

## Control contract

The suite has to be able to *find* the controls it exercises, and how it finds them is part
of the contract — otherwise a test silently pins whatever markup the implementation it was
written against happened to use, and every other implementation fails for cosmetic reasons.

So, for the instructor test-date actions, this snapshot mandates the **accessible name**:

| Control | Contract |
|---|---|
| Open the test-date generation form for a course run | A link **or** button whose accessible name is **Create test dates**. |
| Open the record-results page for a test date | A link **or** button whose accessible name is **Record results**. |
| Serve the CSV export for a test date | A link **or** button whose accessible name is **Export CSV**. |

What is deliberately **not** mandated: whether each is rendered as an `<a>` or a `<button>`,
what URL sits behind it, and what CSS classes it carries. The suite matches these controls by
name across both roles (`playwright/helpers/controls.ts`) and asserts the *result* of using
them — the generation form appears, the record-results page opens, comma-separated rows are
served — never the path they were reached by.

Everywhere else the suite identifies elements by things the product genuinely fixes: form
field names (which the seeding contract below pins anyway), semantic roles, and visible text
that the requirements themselves state.

## Seeding contract

The Playwright suite asserts against fixed, known data — a specific course, a specific set of users, specific progress states. Those fixtures are loaded by `playwright/scripts/seed.py`, which writes them **straight into a SQLite database**, not through the application.

That means the fixture loader and the implementation have to agree on table and column names. `schema.sql` in this directory writes that agreement down. It is the one place this repository constrains *how* something is stored rather than *what* the product does, and it exists only because the fixtures have to land somewhere.

Two consequences worth being explicit about:

1. **The baseline schema is normative; nothing after it is.** `schema.sql` describes v0.2.0 and is never updated to track later specs. When a later spec changes what is stored (`001-v0.3.0-test-results-percentage` is the first), the implementation is free to model that however it likes — the loader never looks at the post-baseline schema, because it only ever seeds baseline-shaped data.

2. **Seed first, migrate second.** Fixtures are always written in the baseline shape, and the implementation's own migration then carries them forward. This is deliberate: it is the only way a migration gets tested the way it will actually be used, against pre-existing data. The loader refuses to seed a database that has already moved past the baseline shape, rather than adapting to it.

Everything else the loader needs is fixed by the fixtures themselves. It takes exactly one implementation-dependent parameter — `--password-hash`, so the seeded users' passwords can be verified by whatever the implementation's login flow understands.

## Non-Goals

- No LTI integration (session/password auth only).
- No prescription of internal architecture, domain modelling, or language idioms. `schema.sql` is a seeding contract, not a design (see above).

## Acceptance Criteria

- The database accepts `schema.sql`, and `playwright/scripts/seed.py` seeds it without error.
- `playwright/` passes in full (61/61) at the `v0.2.0` tag.
