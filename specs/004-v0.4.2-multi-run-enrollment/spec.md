# Multi-run enrollment, cross-run progress, and moving participants

## Status

**Tagged `v0.4.2` as a target, not yet validated.** No implementation has yet
been confirmed to pass `16-multi-run-enrollment.spec.ts` in full; see
[`002`](../002-v0.4.0-course-run-identity/spec.md)'s Status section for why
this tag was applied ahead of validation.

Third of the four cohorts specifications; see `002`'s Status section for
the full split and the rationale. This spec assumes `002` and
[`003`](../003-v0.4.1-instructor-run-pages/spec.md) are implemented: runs have
identity and status, and each has its own overview, test-dates, schedule and
enrollments pages, scoped to that run's roster. Requirement numbers below are
local to this spec; the Tests table cross-refers to the original spec-002
numbering.

## Motivation

Real participants do not stay in one run forever. Some finish everything in
their first semester; many complete roughly half and continue in a later
run; some are enrolled in more than one run at once (a retake, a parallel
program). Today's per-run overview (`003`) treats each run as a closed
island: a participant's progress is only ever what that one run's results
show, and there is no way to enroll someone into a second run, or to correct
a wrong assignment by moving them, without losing what they already did.

Separately, a run can now be marked *Demo* (`002`) for accounts that are not
genuine participants — project members, test accounts. Once progress starts
being aggregated across runs, a Demo-run enrollment must not be able to leak
into a real run's figures; that guarantee is only meaningful once there is
cross-run aggregation for it to leak into, which is why it is specified here
rather than alongside the overview itself.

## Goal

A participant can be enrolled in more than one run at once. Their course
progress is their test results aggregated by test number across every run
they have ever been enrolled in, so it reads the same regardless of which
run's overview happens to be open, and survives being moved from one run to
another without re-grading or data loss. A Demo-run enrollment never
contributes to a real run's figures.

## Functional Requirements

1. A participant may be enrolled in more than one course run at the same
   time. Each enrollment independently associates the participant with that
   run's instructor. *(originally R3)*

2. A participant's course progress is their test results aggregated by
   **test number** across every run they have ever been enrolled in. A
   result recorded in one run and a result recorded in another run both
   count toward the same course progress. *(originally R9)*

3. Moving a participant from one run to another leaves every previously
   recorded test result intact: each test's pass/fail by test number, and
   the aggregate counts of completed and failed tests, read the same before
   and after the move. (The schedule-derived on-track **Status** may differ,
   because the target run may have different test dates; that is expected
   and is not part of this guarantee.) *(originally R10)*

4. Moving a participant from one run to another offers, as destinations,
   only the runs that participant is not already enrolled in — never the run
   they are being moved from, and never a run they already hold. A
   participant is never enrolled in the same run twice. *(originally R15)*

5. A run's overview participant table gains a **Course runs** count column:
   for each participant, the number of runs they are enrolled in. It reads
   the same regardless of which run's overview is open. *(the count-column
   half of originally R6)*

6. Progression figures exclude (a) every user with the staff role and (b)
   every enrollment made in a *Demo* run, so that neither contributes to any
   list or count shown on a run's overview, including the course-run list's
   **Enrolled** count (`002`). A staff-role participant never appears on any
   overview; enrolling a participant through a *Demo* run changes no
   *Active* or *Completed* run's overview. *(originally R12)*

## User Interface

*(Labels, paths and message text in this section are load-bearing. Paths are
shown for the example course slug `java-programmierung`.)*

### Course-run overview (extends `003`)

The participant table gains a **Course runs** column (Requirement 5),
inserted after the participant's name. It, and every other figure in the
table, excludes staff-role users and Demo-run enrollments (Requirement 6).

### Course-run enrollments (extends `003`)

Per participant, alongside **Remove from run**: **Move to another run** — a
select, showing each candidate run by its **title**, of the course's other
runs that this participant is not already enrolled in (Requirement 4), plus
a confirm action. When a participant is already in every other run, no move
control is offered for them.

#### Enrollment control contract (extends `003`)

*(Rationale as in `003` and `002`: an interface detail the acceptance suite
must locate without guessing.)* The **Move to another run** control is a select
with `name="target_run_id"`; each option's visible text is the candidate run's
**title** and its value is that run's id. The confirm control is a button
labelled exactly *Move to another run*.

### Where a participant's progress is read

A participant's **per-test results** are visible as one pass/fail badge per
test number on the course **Tests** page
(`courses/java-programmierung/tests/`). Their **aggregate figures** (tests
completed, tests failed) appear in each run overview row. Both reflect
results aggregated by test number across every run the participant is
enrolled in, so neither changes when the participant is moved between runs
(Requirements 2 and 3).

### Messages

`<participant>` is the participant's **username**, as fixed in
[`003`](../003-v0.4.1-instructor-run-pages/spec.md)'s Messages section.

- Moving a participant to another run: **"Moved `<participant>` to `<title>`."**

## Existing data

This spec introduces no new migration of its own. It changes how existing
enrollment and result data is *read* (aggregated across runs, filtered by
role and by Demo status) but does not alter, reclassify or move any existing
enrollment, registration, result or participant:

- **does not reclassify or move any existing enrollment.** Project members
  and demo accounts that are enrolled in the real summer run are not moved
  into a *Demo* run: staff-role users are simply excluded from progression
  figures (Requirement 6); any remaining non-genuine, non-staff account in a
  real run is a data condition surfaced for manual review, never guessed at.

## Acceptance Criteria

Each line is checkable through the application's own interface, never by
inspecting the database.

- A participant enrolled in two runs appears in the participant list of each
  run, under each run's respective instructor, with a **Course runs** count
  of 2 on both.
- A participant with test 1 passed in run X and test 2 passed in run Y shows
  both test 1 and test 2 as passed on the Tests page, and a tests-completed
  count of 2 on each of run X's and run Y's overview — the two runs' results
  counting toward the same progress.
- Recording a result for a participant in run X and then moving them to run
  Y (from the enrollments page) leaves the participant's per-test pass/fail
  badges on the Tests page, and their completed/failed test counts on each
  run overview, identical before and after the move; the move reports
  **"Moved `<participant>` to `<title>`."**
- On a run's enrollments page, the **Move to another run** select for a
  participant who is enrolled in two runs does not offer either of those two
  runs, and does offer a third run they are not in.
- A staff-role participant never appears on a run's overview, even one they
  are genuinely enrolled in, and is not counted in that run's **Enrolled**
  total on the course-run list.
- Enrolling a participant through a *Demo* run leaves every *Active* and
  *Completed* run's overview unchanged, and the participant does not appear
  on any of them.

## Tests

Every requirement is asserted by at least one test below.
All in `playwright/tests/16-multi-run-enrollment.spec.ts` unless noted.

| Test | Covers | Originally |
|---|---|---|
| "a participant enrolled in two runs appears in each, under each run's instructor" | R1 — simultaneous enrollment in two runs, each under its instructor | R3 |
| "a participant's results in two runs both count toward the same progress" | R2 — progress aggregates results across runs by test number | R9 |
| "moving a participant to another run preserves their recorded results" | R3 — moving a participant preserves results | R10 |
| "the move-to-another-run select omits runs the participant already holds" | R4 — move offers only runs the participant is not already in | R15 |
| "a participant enrolled in two runs appears in each…" (Course runs count) | R5 — overview's Course runs count | R6 |
| "a staff-role participant never appears on a run's overview" | R6 — staff exclusion | R12 |
| "a participant enrolled through a Demo run does not appear on an Active run's overview" | R6 — Demo-run exclusion | R12 |

### Fixtures this adds

Reuses the fixtures `002` introduced (carried forward unedited — see
`playwright/fixtures/users.ts`):

- **A participant enrolled in two pre-existing runs**, with test 1 passed in
  one and test 2 passed in the other (`nora`).
- **A participant enrolled in one run with one passed test**, used by the
  move test (`nick`).
- **Two participants enrolled in no run**, enrolled through the UI by the
  tests: one into two ordinary runs (`pam`), one into a Demo run (`dana`).
- **A staff-role user who is also a participant** enrolled in a real run
  (`stan`).

## Non-Goals

- **No enrollment permission check.** Any signed-in instructor-space user can
  still enroll, move or remove a participant on any run through this spec.
  See `005`.
- **No fine-grained per-run access control.** Any instructor of the course
  (or a staff user) may change enrollments on *any* run of that course; the
  assigned-instructor attribute only scopes the *default* menu and list
  view.
- **No automatic detection or relocation** of non-genuine accounts already
  enrolled in real runs; they are surfaced, not moved.
- **No modelling of full study history** (leaves of absence, program
  transfers) — that belongs in a different system.
- **No cross-run aggregation or export** beyond the per-test and
  per-participant figures named above (e.g. test dates shared across runs).
