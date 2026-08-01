# Richer per-student metrics and a next-test summary on the run overview

## Status

**Ratified — `v0.7.0`.** Every requirement below is asserted by an independent test
in `playwright/tests/20-run-overview-metrics.spec.ts`, and the reference
implementation passes the full suite (115 tests, including these seven). Each of
the seven new tests fails against an implementation without this change. As with
every tag here, this marks the specification as *finished* — a target for what
should be built — not a claim that every implementation already satisfies it.

## Motivation

When managing a course run, an instructor needs more than a snapshot to see where
each student stands and how the run is distributed across the tests. The run
overview already shows how many runs a student has been in, their unit/test
progress, a single "failed" figure, and their next test — but the "failed" figure
is narrow (it counts only tests whose *latest* attempt is currently a fail, so a
test failed twice and then passed shows nothing), and the page says nothing about
how many times a student has actually failed, how stuck they are on the test they
are currently on, when they last sat a test or when they next will. Nor is there
any run-wide picture of which test each student is heading into and how many are
repeating it — which is exactly what an instructor needs to plan a test day.

## Goal

The run overview's per-student table gains, for each participant (counted over
their whole history in the course): the **total number of tests they have failed**,
**how many times they have failed the test they are currently on**, **how many days
since they last attended a test**, and a **mark showing whether they have any test
registered ahead of them**. The redundant "next unit" and "next test" columns are
dropped — the units-completed and tests-passed figures already imply them. And a
**summary** below the table shows, for
each test of the course, how many of the run's participants have that test **up
next** and how many of those are on a **second-or-later try**. Nothing about how
tests are recorded changes; this is all derived from existing registrations and
results.

## Definitions

- **Failed sitting** — a test the student **attended** and was **graded as failing**.
  A test the student did not attend, or that has no recorded pass/fail, is not a
  failed sitting. (Same notion of "attended and failed" as elsewhere in Pacer.)
- **Next test** — a student's lowest-numbered test with **no recorded passing
  result**, as used elsewhere in Pacer. A student who has passed every test has no
  next test.
- **Whole history.** Every per-student figure here is computed over the student's
  **entire history in the course** — every run they are or were enrolled in —
  consistent with the existing "number of course runs" figure on this page.

## Functional Requirements

1. **Total test failures.** For each participant, the run overview shows the
   **total number of their failed sittings** across all of the course's tests and
   all of their runs. Failing the same test twice counts as two; a test that was
   failed and later passed still counts those failures. This is the figure the
   page's failure column now shows — it **replaces** the previous count of "distinct
   tests whose latest attempt is a fail".

2. **Open failures.** For each participant, the overview shows how many **failed
   sittings** they have of their **next test** — the test they are currently trying
   to pass. It is **0** for a participant who has never failed that test, and shown
   as **something that is not a number** for a participant who has no next test (they
   have passed everything). Which placeholder — *none*, an em dash, a blank — is the
   implementation's choice; nothing here depends on the wording.

3. **Days since last attended.** For each participant, the overview shows the
   **number of whole days since the most recent test they attended**, or **something
   that is not a number** if they have never attended one — again the implementation's
   choice of placeholder. (Note: this is the last *attended* test, not the last
   *registered* one — a no-show does not count.)

4. **Registered ahead.** For each participant, the overview shows a **mark** — a
   checkmark, present or absent — for **whether they have any test registered for a
   date still in the future**. It is present when at least one of their registrations
   is for an upcoming date, and absent otherwise; a registration for a date already
   in the past does not count.

5. **The next-unit and next-test columns are removed.** The per-participant **next
   unit** and **next test** columns are dropped — the page already shows a
   units-completed and a tests-passed count (each as a completed/total figure), which
   convey them, so separate columns are redundant. The **next test itself is still
   computed** — Requirements 2 and 6 depend on it — it is simply no longer shown as
   its own column. The **number of course runs** column is unchanged.

6. **Next-test summary.** Below the participant table, a summary shows, for **each
   test of the course** in order, two counts over **this run's** participants:
   - **up next** — how many of them have that test as their **next test**;
   - **second-or-later try** — of those, how many have **at least one failed sitting**
     of that test.
   Each participant contributes to the "up next" of exactly **one** test (their next
   one), or of **none** if they have passed every test. Every test of the course is
   listed, including those with an up-next count of zero.

## User Interface

This all lives on the **run's overview page** — the participant table an instructor
sees when managing a course run, reached from the course-run list (the page
introduced in earlier specs). Its **next-unit** and **next-test** columns are removed
(Requirement 5); its other existing columns (the participant's name **and email**,
their **number of course runs**, unit and test progress, and overall status) stay;
the change adds columns and a summary. *(The email is named explicitly here for the
same reason as in [`003`](../003-v0.4.1-instructor-run-pages/spec.md): the fixtures
give participants no first or last name, so a row identified only by "the name" is
not identifiable across implementations, and the acceptance tests pick a participant's
row by their email.)*

- **Participant table — column changes.** The table gains columns **headed**, verbatim,
  *Test failures*, *Open failures*, *Days since last attended* and *Registered ahead*
  — the same form the next-test summary below already uses for its own columns. The
  headings are named here because the acceptance tests locate every value by its
  column heading; a column that means the right thing under a different caption cannot
  be found, and the reader of a run overview has no other way to tell the four new
  numbers apart. What each column holds:
  - **Test failures** — the total-failed-sittings count (Requirement 1). This is the
    column that previously showed a "failed" figure; its heading and meaning are now
    total failed sittings.
  - **Open failures** — failed sittings of the participant's next test (Requirement
    2); a number, or a non-numeric placeholder when they have no next test.
  - **Days since last attended** — the whole-day count from Requirement 3, or a
    non-numeric placeholder when they have never attended a test.
  - **Registered ahead** — the mark from Requirement 4: a checkmark when they have an
    upcoming registration, nothing otherwise.

  The **Next unit** and **Next test** columns are removed.

- **Next-test summary table.** Below the participant table, a second table lists one
  row per course test with columns headed **Test**, **Up next**, and **2nd+ try**:
  - **Test** — the test, identified by its number and title;
  - **Up next** — the count from Requirement 6 (how many of this run's participants
    have this test next);
  - **2nd+ try** — how many of those have failed this test before.

  The table is headed so it is clear it summarises *this run's* next-test
  distribution.

Dates are shown in the application's usual date format; the tests assert the
presence of the relevant date, not a particular format.

## Existing data

No stored value is changed and there is no migration. Every figure is derived from
registrations and results that already exist; this change only computes and
displays more from them.

## Acceptance Criteria

Each is assertable through the application's own interface.

- A participant who attended and failed the same test twice shows a **Test
  failures** of at least 2, and — if that test is still their next test — an **Open
  failures** of 2.
- A participant who failed one test, passed it, and has since failed a later test
  once shows **Test failures** counting **both** failures, while **Open failures**
  counts **only** the later (current) test's failure.
- A participant who was registered for a test but did **not attend** it has that
  non-attendance counted in **neither** Test failures nor Open failures.
- **Days since last attended** shows a whole-day number for a participant who has
  attended a test; a participant who has never attended one shows something that is
  not a number.
- **Registered ahead** shows a checkmark for a participant with a registration for a
  future date, and nothing for a participant whose only registrations are in the
  past.
- The participant table has **no** next-unit and **no** next-test column.
- In the summary, the **Up next** count for a test equals the number of this run's
  participants whose next test is that test; the **2nd+ try** count is the subset of
  those who have at least one failed sitting of it.
- A participant who has passed every test contributes to **no** test's Up-next
  count, and shows something that is not a number for Open failures.

## Tests

To be written **from this specification** after the change is built (freeze the
spec first, then write the tests with the app closed). Intended coverage — one
independent test per behaviour:

| Intended test | Covers |
|---|---|
| Two failed sittings of the current test → Test failures ≥ 2 and Open failures = 2 | R1, R2 |
| A past failure of a since-passed test still counts in Test failures but not Open failures | R1, R2 |
| A no-show counts as neither a test failure nor an open failure | R1, R2 |
| Days since last attended shows a number for an attended participant, none for a never-attended one | R3 |
| Registered ahead shows a checkmark only when the participant has a future registration | R4 |
| The participant table no longer has a next-unit or next-test column | R5 |
| The summary's Up next for a test counts this run's participants whose next test it is | R6 |
| The summary's 2nd+ try counts only those who have failed that test before | R6 |

### Fixtures this adds

New participants **no existing test asserts about** (never Carol, Alice, Frank,
Nora, Nick, Oscar, or the `w*` people). These tests are read-only — they assert
displayed figures and do not mutate anything — so the fixtures are static. Planned
histories, each on a participant of the run being viewed:

- a participant with **two failed sittings** of the test they are currently on;
- a participant who **failed an earlier test, passed it, then failed a later one
  once** (to separate total failures from open failures);
- a participant **registered but absent** for a test (a no-show that must count as
  nothing);
- a participant who **attended a test in the past** and has a **registration for a
  future date** (so days-since-attended shows a number and the registered-ahead mark
  is present), contrasted with one who has **never attended** and has **only past
  registrations** (none, and no mark);
- enough participants with **known next tests and prior failures** that the summary's
  up-next and 2nd+-try counts are non-trivial.

No existing graded fixture is touched, so no pre-existing test should change.

## Non-Goals

- **Not changing the course-wide instructor overview** (`/instructor/overview/`).
  Its existing "Failed" column keeps its current meaning; the redefinition to total
  failed sittings applies to the per-run management page only.
- **Not changing how attendance, scores or pass/fail are recorded**, nor how "next
  test" or "passed" are defined.
- **Not adding stored data.** Everything here is derived at display time.
- **Not pinning date formats.** Dates use the application's usual format; the tests
  assert which date is shown, not how it is written.
