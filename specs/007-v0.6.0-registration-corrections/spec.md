# Correcting test registrations on the record-results page

## Status

**Ratified — `v0.6.0`.** Every requirement below is asserted by an independent test
in `playwright/tests/19-registration-corrections.spec.ts`, and the reference
implementation passes the full suite (108 tests, including these seven). Each of
the seven new tests fails against an implementation without this change. As with
every tag here, this marks the specification as *finished* — a target for what
should be built — not a claim that every implementation already satisfies it.

One thing the build settled, worth carrying into the tests: on the record-results
grid, each row carries a **change-test** control whose dropdown lists *every*
test, so a registration's *current* test cannot be read from the row as a whole.
The grid therefore shows the current test in its own **Test** column (by title),
kept separate from the change control — and the tests read the current test from
that column, located by its header.

## Motivation

Registering for a test is a planning tool, and reality routinely diverges from it
for reasons that are not the student's fault, or not worth punishing them for:

- someone shows up to sit a test but was never registered (they couldn't reach the
  system from home, or registration slipped);
- someone is registered for the **wrong test** — most often they failed a test and
  forgot to change the following registration back to a re-sit, so the record says
  they are sitting the next test when they are actually repeating the last one;
- attendance and a short note need to be recorded on the day, and sometimes the
  record only gets corrected *after* the exam, once someone notices.

Today the page an instructor uses to record results can only grade people who are
already registered, for exactly the test they registered for. Everything else — a
walk-in, a wrong test number — can only be fixed through a generic framework admin
screen that sits outside the application. The instructor needs to reconcile the
recorded state with what actually happened from inside the app, on the day and
afterwards.

## Goal

From the page where an instructor records a test date's results, they can also:
register a participant who showed up but was not registered; change a registration
that is for the wrong test to the correct one — offered, by default, as the
participant's **next not-yet-passed test**; and record attendance and notes. None
of these corrections ever creates or overwrites a score or a pass/fail decision,
and none of them is blocked by a registration deadline or by the test date having
already passed — the page works on exam day and after the fact.

## Definitions

- **Next not-yet-passed test** — for a participant, the lowest-numbered test in the
  course for which they have **no recorded passing result**. A passing result is
  one where the participant attended and was graded as having passed. A test that
  was failed, missed, or is merely registered-for or ungraded does **not** count as
  passed, so it can still be a next not-yet-passed test. If the participant has a
  passing result for every test, they have no next not-yet-passed test.

## Functional Requirements

1. **Add a walk-in.** On a test date's record-results page, an instructor can
   register a participant of the course who is not already registered for the
   chosen test on that date. After adding, that participant appears in the page's
   list of registrations for the date, **with no result yet recorded** — attendance
   unmarked, score and pass/fail empty.

2. **The added registration is on this test date.** A walk-in is registered at the
   test date whose page the instructor is on; the instructor does not pick a date.

3. **Change a registration's test.** For any registration listed on the date, the
   instructor can change **which test it is for** to another test of the course.
   The registration stays on the same test date; only the test changes.

4. **The test defaults to the participant's next not-yet-passed test.** When adding
   a walk-in or changing a registration's test, if the instructor does not choose a
   specific test, the participant is registered for (or moved to) their next
   not-yet-passed test. The instructor may instead choose any test of the course.
   (If the participant has no next not-yet-passed test, no default is applied and
   the instructor must choose a test explicitly.)

5. **Structural changes take effect on their own.** Adding a walk-in and changing a
   registration's test each take effect immediately and independently of recording
   grades — the page reflects the change right away, without the instructor first
   saving the grade grid, and without their unsaved grid edits being required.

6. **Corrections never touch a score or pass/fail.** Adding a walk-in, changing a
   registration's test, marking attendance, or editing a note must not create or
   change a score or a pass/fail value. A newly added walk-in has no score and no
   pass/fail. Changing a registration's test leaves any already-recorded score,
   pass/fail, attendance and note on that registration intact. A score or pass/fail
   changes **only** when the instructor enters or changes it directly.

7. **Attendance and notes are recorded independently of grading.** The instructor
   can mark who attended and edit each registration's note and save, leaving score
   and pass/fail unset; an unset score or pass/fail stays unset through such a save.

8. **No deadline or timing restriction.** All of the above is available regardless
   of any registration deadline, and regardless of whether the test date is in the
   past. The page is usable on the exam day and afterwards to correct the record.

9. **No duplicate registration.** A participant cannot be registered twice for the
   same test on the same date. An attempt to add or change a registration into one
   that already exists is refused, and the instructor is told why; nothing is
   changed.

10. **A corrected registration behaves like any other.** A walk-in registration, or
    a registration whose test was changed, is an ordinary registration from then
    on: it can be graded on the same page, it appears in the participant's own view
    of their tests, and it counts toward what their next not-yet-passed test is.

## User Interface

All of this lives on the **existing record-results page** for a test date — the
page an instructor already reaches from a test date via the control named **Record
results**. Its current grid (one row per registration, with **Attended**, a score,
a pass/fail, and a **Notes** field, committed together by the page's save control)
is unchanged except as below.

- **The grid names each registration's current test.** The grid has a column
  headed **Test** showing, for each registration, the test it is **currently for**,
  by that test's **title**. The control to change the test (below) is presented
  **separately** from this column, so the test a registration is currently for is
  never confused with the list of tests it could be changed *to*. (Everywhere a
  test is offered or shown — the Test column, the add control, the change control —
  it is identified by its title.)

- **The grid's per-row controls.** Each registration row records, committed
  together by the page's save control: **attendance** as a checkbox; a **score** as
  a number field (0–100); **pass/fail** as a select offering *passed*, *failed*, or
  **unset**, where *unset* is the empty default selection; and a **note**. A
  freshly added walk-in starts with all of these unrecorded — attendance unchecked,
  score empty, pass/fail unset.

- **Add a walk-in.** The page offers a control, with the accessible name **Add
  participant**, that registers a chosen participant for a chosen test on this
  date. It presents two **selects**:
  - one to choose the **participant** — from the participants of the course, each
    option shown by the participant's **username** *(stated rather than "name":
    the fixtures leave first and last name empty, so "the name" would resolve to a
    different string in each implementation — see
    [`003`](../003-v0.4.1-instructor-run-pages/spec.md))*;
  - one to choose the **test** — any test of the course, each option shown by title,
    defaulting to the chosen participant's next not-yet-passed test (Requirement 4);
    leaving it at that default registers them for the next not-yet-passed test.
  Activating **Add participant** registers them and the page then lists the new
  registration. It does not save or alter any grades. Where this control sits on the
  page (above or below the grid) is not constrained — a participant's grade inputs
  are found within their own row/entry, not by where their name first appears.

- **Change a registration's test.** Each registration row offers a **select** of the
  course's tests (each option shown by title, defaulting to that participant's next
  not-yet-passed test) and a control with the accessible name **Change test** that
  applies it. Applying it changes that registration's test, and the grid's **Test**
  column then shows the new test; it does not save or alter grades. (Because this
  select lists every test, a row's current test is read from the **Test** column,
  not from the row as a whole.)

- **Messages.** After a successful add, the instructor is told the participant was
  registered for the test (naming both). After a successful change, they are told
  the registration was moved to the new test. On a refused duplicate (Requirement
  9), they are told the participant is already registered for that test on this
  date, and nothing changes. Exact wording is the product's to choose; the tests
  assert the essential content (the participant and the test named; a duplicate
  reported as such), not verbatim strings.

The grade grid keeps recording attendance, score, pass/fail and notes through the
page's existing save control, exactly as before.

## Existing data

No stored value is transformed by this change and there is no migration. Adding a
walk-in creates an ordinary registration; changing a test re-points an existing
registration to a different test on the same date. Both are the same kinds of
records the application already stores; this spec only lets an instructor create
and adjust them from inside the app rather than through a framework admin screen.

## Acceptance Criteria

Each is assertable through the application's own interface.

- On a test date's record-results page, an instructor can add a participant who was
  not registered; afterwards that participant is listed for the date with no score
  and no pass/fail.
- When the instructor adds a participant without choosing a test, the participant
  is registered for their **next not-yet-passed test**.
- When the instructor adds a participant and chooses a specific test, the
  participant is registered for **that** test.
- For a registration that is for the wrong test, the instructor can change it to
  the participant's next not-yet-passed test, and the listed registration then
  shows the new test, on the same date.
- Changing a registration's test does **not** alter an already-recorded score,
  pass/fail, attendance or note on that registration.
- A walk-in added with attendance marked and no score entered ends up **attended,
  with no score and no pass/fail** — not failed, not zero.
- Trying to add or move a participant into a registration that already exists is
  refused with a message, and no second registration is created.
- All of the above works on a test date whose date and registration deadline are
  already in the past.

## Tests

`playwright/tests/19-registration-corrections.spec.ts`, written from this
specification. The tests are independent — each logs in, navigates, and asserts
one thing, and each acts on its **own** fixture participant so the mutations never
collide. Every correction is performed on a **past** test date (its scheduled time
and registration deadline both behind us), so every test also exercises
Requirement 8. Tests are identified by title; controls by accessible name.

| Test | Covers |
|---|---|
| A walk-in added for a chosen test is listed for that test, with no grade | R1, R4, R6, R8 |
| A walk-in added without a chosen test goes to their next not-yet-passed test | R4 |
| A registration for the wrong test moves to the next not-yet-passed test, same date | R2, R3, R4 |
| Changing a registration's test leaves its recorded grade untouched | R6 |
| A walk-in marked attended with no score ends up attended, no score, no pass/fail | R6, R7 |
| Adding a participant for a test they already hold is refused, with no duplicate | R9 |
| A corrected registration shows in the participant's own view of their tests | R10 |

Every requirement R1–R10 is covered by at least one test above.

### Fixtures this adds

Seven new participants — **`wadd`, `wnext`, `wattend`, `wview`, `wwrong`, `wkeep`,
`wdup`** — that **no existing test asserts about** (never Carol, Alice, Frank,
Nora, Nick, Oscar, or anyone the suite watches). Each test acts on a dedicated one
of them, so their mutations don't collide. All are participants in the finished
run; the corrections happen on that run's fourth test date (a past date). Because
these tests **mutate** registrations, the seeder wipes and rebuilds these people's
state on every re-seed, the way the cohort fixtures do.

| Participant | Seeded state | Used to test |
|---|---|---|
| `wadd` | enrolled, not registered on the exam date | add a walk-in for a chosen test |
| `wnext` | as above, **plus** passed test 1 (next not-yet-passed = test 2) | add defaulting to next not-yet-passed |
| `wattend` | enrolled, not registered on the exam date | walk-in + attendance, no score |
| `wview` | enrolled, not registered on the exam date | walk-in shows in the participant's own view |
| `wwrong` | registered for **test 4** on the exam date, passed test 1 (next = test 2) | change wrong test → next not-yet-passed |
| `wkeep` | registered for test 3 on the exam date, **already graded** (attended, a score, passed) | a test change preserves the grade |
| `wdup` | registered for **test 4** on the exam date | re-adding test 4 is refused as a duplicate |

No existing graded fixture is touched, so no pre-existing test changes.

## Non-Goals

- **Not removing or cancelling registrations.** A participant who did not show up is
  simply left un-attended (which, by the test-outcome rules, is treated as not
  taken — never a failure). Deleting a mistaken or duplicate registration is out of
  scope for this change.
- **Not moving a registration to a different test date or course run.** Only the
  *test* a registration is for changes here, on the same date. Moving a participant
  between runs is a separate, existing capability.
- **Not auto-grading.** Registering a walk-in or changing a test never sets a score
  or a pass/fail; grading stays a separate, explicit act.
- **Not changing participant self-service registration** or its deadline. This is an
  instructor correction tool; how and when participants register themselves is
  unchanged.
- **Not redefining "passed" or "next not-yet-passed".** Those keep the meaning the
  application already gives them (a passing result requires attendance and a
  recorded pass).
