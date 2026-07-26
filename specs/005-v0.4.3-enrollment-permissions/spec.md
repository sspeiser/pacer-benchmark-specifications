# Enrollment changes are limited to instructors

## Status

**Tagged `v0.4.3` as a target, not yet validated.** No implementation has yet
been confirmed to pass `17-enrollment-permissions.spec.ts`; see
[`002`](../002-v0.4.0-course-run-identity/spec.md)'s Status section for why
this tag was applied ahead of validation.

Last of the four cohorts specifications; see `002`'s Status section for
the full split and the rationale. This spec assumes `002`, `003` and
[`004`](../004-v0.4.2-multi-run-enrollment/spec.md) are implemented: a run's
enrollments page can enroll, remove and move a participant. Requirement
numbers below are local to this spec (there is only one); the Tests table
cross-refers to each specification's own numbering.

## Motivation

The enrollments page built up over `003` and `004` — enroll, remove, move —
has no rule yet about who may use it beyond whatever general access the
instructor section of the application already has. A participant who can
reach the page at all should not be able to change their own, or anyone
else's, enrollment. This is deliberately the last piece: it is a single,
narrow rule to verify once the surface it protects already exists and
behaves correctly, rather than a concern to re-verify at every step along
the way.

## Goal

Only an instructor of the course, or a staff user, can create or edit a
course run, or enroll, move, or remove a participant on any run. Anyone else
who reaches these pages sees them, but not the controls, and is told why.

## Functional Requirements

1. Creating or editing a course run, and enrolling, moving or removing a
   participant in a run, is available to any instructor of the course (or a
   staff user). A participant who is not an instructor has no such control,
   **is told why on the page itself — not only after a futile attempt** — and
   any attempt to change an enrollment is refused with the same message.
   *(originally R11)*

## User Interface

### Messages

- A participant (non-instructor) on a run's enrollments page — **both on
  opening it and on any attempt to change an enrollment**:
  **"Only instructors can change enrollments."**

## Acceptance Criteria

- As a non-instructor participant there is no control to change one's own
  enrollment; attempting the action is refused with **"Only instructors can
  change enrollments."**
- The same participant, opening a run's enrollments page directly, sees the
  page (its **Back to course run** link, the roster) but not the enroll,
  move or remove controls, **and is told why on that page:
  "Only instructors can change enrollments."** — the Goal's "is told why"
  applies on arrival, not only after an attempt that was never offered.
- An instructor of the course, or a staff user, retains full use of enroll,
  move and remove exactly as specified in `003` and `004`.

## Tests

All in `playwright/tests/17-enrollment-permissions.spec.ts`.

| Test | Covers | Originally |
|---|---|---|
| "a non-instructor participant cannot change enrollments and is told so" | R1 — only instructors change enrollments | R11 |

### Fixtures this adds

None. Reuses `pam` (a participant enrolled in no run, already introduced by
`002` and carried forward through `004`) as the non-instructor actor.

## Non-Goals

- **No fine-grained per-run access control.** Any instructor of the course
  (or a staff user) may act on *any* run of that course; the
  assigned-instructor attribute only scopes the *default* menu and list
  view (`003`). Run-scoped rights are left for later, to be added when the
  need arises.
- **No change to who may view a run's pages** — this spec only restricts the
  mutating controls (enroll, move, remove, create, edit), not visibility of
  the overview, schedule, test dates or enrollments pages themselves.
