# A test is failed only when the student attended and a failing grade was recorded

## Status

**Ratified — `v0.5.0`.** Every requirement below is asserted by an independent
test in `playwright/tests/18-test-outcome-states.spec.ts`, and the reference
implementation passes the full suite (101 tests, including these). As with every
tag here, this marks the specification as *finished* — a target that says what
should be built — not a claim that every implementation already satisfies it.

Two things the build confirmed, worth carrying into the tests:

- **"Awaiting a grade" spans two sub-cases** — *registered but not yet sat* and
  *sat but not yet graded*. An implementation may badge them differently (the
  reference app shows "Registered" for the first and "Pending grade" for the
  second). Acceptance tests must therefore locate this state by *what it is not*
  — not **Failed**, not **Overdue** — rather than pinning one pending label.
- **The behind / at-risk summary was deliberately left untouched** (see
  Non-Goals). An absence surfaces as **Overdue** on the test itself, but whether
  that feeds a participant's overall standing is out of scope here and unchanged.

## Motivation

A test result carries three separate facts, and today they are collapsed into one:

- **Attendance** — did the student turn up for the test at all?
- **Grading** — has a pass-or-fail decision been recorded yet?
- **Outcome** — if it has, was it a pass or a fail?

Because these are collapsed, a test with anything other than a recorded pass is
treated as a failure. The moment a test's date passes, a student who simply has
not been graded yet is counted among the failures an instructor sees — before
anyone has looked at a single answer. A student recorded as **absent** is shown
as having *failed*, when in fact they did not take the test at all.

Neither of these is a failure. "Not graded yet" is the instructor's outstanding
work, not the student's result. "Did not attend" means the test was not taken —
it may become overdue, but a test you did not sit is not a test you failed.
Reporting both as failures misrepresents students and inflates failure counts
with work that has not happened.

## Goal

A test is reported as **failed** only when the student attended it and a failing
result has actually been recorded. A recorded absence is treated as a test that
was not taken: it can fall due and become overdue, but it is never a failure. A
test that has been registered or sat but not yet graded is shown as awaiting a
grade — never as failed, and never as overdue. Passing results, and tests the
student never registered for, behave exactly as they do today. Nothing about how
attendance, scores or pass/fail decisions are *recorded* changes; only how the
resulting state is *reported*.

## Functional Requirements

1. **Failed means attended-and-graded-as-fail.** A test is reported as *failed* —
   to the participant, and in any count or list of failed tests shown to an
   instructor — only when both are true: the student is recorded as having
   **attended** the test, and a **failing** result has been recorded for it. No
   other situation is a failure.

2. **Absence is not failure.** When a student is recorded as **absent** from a
   test (recorded as not having attended), the test is never reported as failed,
   whatever else is stored against it — including a stray pass or fail value.
   Attendance is authoritative: an absence is treated exactly as a test the
   student has not taken. It is **not yet due** before the test's due date and
   **overdue** once that due date has passed.

3. **Not-yet-graded is neither failure nor overdue.** A test the student has
   registered for or attended, but for which **no pass-or-fail result has been
   recorded**, is never reported as failed and never as overdue — not even after
   its due date has passed. It is reported as **awaiting a grade**. A recorded
   score is not, on its own, a pass-or-fail decision: a test that has a score but
   no recorded pass/fail is still awaiting a grade.

4. **A recorded pass is unchanged.** A test the student attended and for which a
   **passing** result has been recorded is reported as **passed**, exactly as
   today — including any existing distinction between passing on time and passing
   after the due date.

5. **Never-registered is unchanged.** A test the student never registered for is
   **not yet due** before its due date and **overdue** after it, exactly as today.

6. **Failed counts follow requirement 1.** Anywhere a participant's failed tests
   are counted or listed, only tests satisfying requirement 1 are included. A test
   that is ungraded, or that the student was absent from, never contributes to a
   failed count — and a failed count does not rise merely because a test's due
   date has passed with nothing graded.

## User Interface

No new pages and no new form fields. Results are recorded exactly as before: for
each participant on a test date, an instructor records whether the student
**attended**, a **score** (a 0–100 percentage), and a **pass/fail** result that
**may be left unset**. This spec changes only how a recorded (or missing) result
is reported, not how it is entered.

**Per-test status badge** (shown to the participant on their tests page, and
anywhere a single test's state is shown). Each test shows exactly one badge:

| Badge | Shown when | Colour intent |
|---|---|---|
| **Passed** | Attended, passing result recorded (late pass distinguished as today) | green |
| **Failed** | Attended, failing result recorded — **and in no other case** | red |
| **Overdue** | Past its due date, and either never registered **or** recorded absent | red |
| **Not yet due** | Before its due date, not yet resolved | grey |
| **Pending grade** | Registered or attended, no pass/fail recorded yet | grey / neutral |

The **Passed**, **Failed** and **Overdue** labels are load-bearing — acceptance
tests locate a test's state by them, so they must read exactly that. The
awaiting-a-grade state must be a badge that is **visibly distinct from both
Failed and Overdue**; "Pending grade" is its label, and an implementation that
already uses a different neutral wording for the same state (e.g. "Awaiting
result", "Registered") satisfies the intent as long as it is neither "Failed" nor
"Overdue".

**Instructor participant overview.** The overview that lists one row per
participant carries a column **headed `Failed`**, giving the count of that
participant's failed tests. Per requirement 6 it counts only attended-and-graded-
as-fail tests: it does not increase when an ungraded test's due date passes, and
it does not include tests the student was absent from. (Acceptance tests read this
count by finding the column whose header is `Failed`, not by a fixed position.)

## Existing data

No stored value is transformed by this change. Attendance and pass/fail are
already stored as separate facts; this spec changes how existing records are
*read*, not what they contain. There is therefore no migration to run, and
nothing to run it against.

One consequence must be stated plainly, because it changes what some existing
records *mean*:

- A record that carries a **pass or fail result but is not marked as attended** is,
  under requirement 2, treated as "not taken" — it stops being reported as passed
  or failed. This combination is contradictory (a graded outcome for a test the
  student did not sit) and is a **data-quality signal, not something to repair
  silently**. Do not invent an attendance to keep the old outcome, and do not
  keep reporting it as a failure to preserve the old count. Treat attendance as
  authoritative per requirement 2, and surface such rows for review if you can —
  they indicate a result that was recorded without its attendance.

Implementations should be aware that any test previously shown as *failed* purely
because its result was ungraded, or because the student was absent, will stop
being shown as failed once these rules apply. That is the intended correction,
not a regression.

## Acceptance Criteria

Each line is assertable through the application's own interface, never by
inspecting stored data.

- A test the student **attended and was graded as failing** shows a **Failed**
  badge to the participant, and counts exactly once in that participant's failed
  count for an instructor.
- A test the student was **absent** from, past its due date, shows **Overdue** —
  not Failed — to the participant, and does not count as failed.
- A test the student **attended but that has no pass/fail recorded**, past its due
  date, shows the **awaiting-a-grade** badge — not Failed, not Overdue — and does
  not count as failed. A test with a recorded **score but no pass/fail** is still
  awaiting a grade, not failed.
- A **registered** test with **nothing recorded**, past its due date, shows the
  awaiting-a-grade badge — not Failed and not Overdue.
- A test the student **never registered for**, past its due date, shows
  **Overdue** (unchanged).
- A test the student attended and **passed** shows **Passed** (unchanged).
- A participant's **Failed** count equals the number of their attended-and-graded-
  as-fail tests, and does **not** change when an ungraded or absent test's due
  date passes.

## Tests

`playwright/tests/18-test-outcome-states.spec.ts`, written from this
specification. The tests are independent — each logs in, navigates, and asserts
one thing, so a requirement that is not met is reported on its own. A test locates
a test's state by the **text** of its badge (`Failed`, `Overdue`, `Passed`) within
that test's row, never by a CSS class or colour.

| Test | Covers |
|---|---|
| A test attended and graded as failing shows **Failed** | R1 |
| A test the student was absent from, past due, shows **Overdue** and not **Failed** | R2 |
| A test attended but not yet graded shows neither **Failed** nor **Overdue** (a recorded score alone is not a grade) | R3 |
| A registered test with nothing recorded, past due, shows neither **Failed** nor **Overdue** | R3 |
| A test attended and passed shows **Passed** | R4 |
| A test the student never registered for, past due, shows **Overdue** | R5 |
| Across all the participant's tests, exactly one reads **Failed** — the absence and the ungraded test do not | R1, R6 |
| The instructor overview's **Failed** count for the participant is exactly 1, not one per unresolved test | R6 |

Every requirement R1–R6 has at least one test above.

### Fixtures this adds

One new participant — **`oscar`** — who **no existing test asserts about** (not
Carol, Alice, Frank, Nora, Nick, or anyone the current suite watches). He is a
participant at sprint pace enrolled in the finished course run, so every one of
his tests is already past its due date. His six tests, on test dates nothing else
reads, cover every outcome state:

| Test | Recorded as | Must read as |
|---|---|---|
| 1 | attended, graded **fail** | Failed |
| 2 | attended, a **score** but no pass/fail | awaiting a grade (never Failed/Overdue) |
| 3 | **absent** (with a stray fail stored, which must be ignored) | Overdue (never Failed) |
| 4 | attended, graded **pass** | Passed |
| 5 | **registered**, nothing recorded | awaiting a grade (never Failed/Overdue) |
| 6 | **never registered** | Overdue |

Test 3 deliberately stores a *failing* grade against a *non-attendance* — the
contradictory combination from the Existing-data section. Attendance is
authoritative, so it must read as Overdue, not Failed; a fixture that recorded a
clean absence could not tell a correct implementation from one that simply forgot
to look at attendance.

Every existing graded fixture already records attendance, so no pre-existing test
should change. If one does, the fixture or a test is wrong — not the
implementation under test.

## Non-Goals

- **Not redesigning the participant behind / at-risk summary.** This spec fixes
  what counts as a *failed* test and the per-test badge states. How an overall
  "on track / behind / at risk" standing is aggregated from unit and test states —
  its inputs and thresholds — is deliberately left to a later change.
- **Not changing how results are recorded.** Attendance, score and pass/fail are
  entered exactly as before; only reporting changes.
- **Not adding a stored "attendance unknown" state** distinct from "no result
  recorded". "Nothing has been recorded yet" is represented by the absence of a
  recorded result, as today — there is no third attendance value to store.
- **Not pinning the exact wording of the awaiting-a-grade badge**, beyond that it
  is visibly distinct from both **Failed** and **Overdue**.
- **Not introducing a "failed late" state, retakes, or multiple attempts.** A
  failing result is simply Failed; the on-time/late distinction remains a property
  of passing only, as today.
