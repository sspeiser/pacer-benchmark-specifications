# A student detail page for the instructor

## Status

**Ratified — `v0.8.0`.** Every requirement below is asserted by an independent test
in `playwright/tests/21-student-detail.spec.ts`, and the reference implementation
passes the full suite (123 tests, including these eight). Each of the eight new
tests fails against an implementation without this change. As with every tag here,
this marks the specification as *finished* — a target for what should be built —
not a claim that every implementation already satisfies it.

## Motivation

The run overview tells an instructor *where a student stands* in one line, but not
*how they got there*. To help a particular student — or to decide a borderline case
— an instructor needs the whole picture in one place: the same headline figures,
but also which course runs the student has been part of, which units they have
worked through, and their full test history with the actual recorded results. Today
that information is scattered across pages (or only reachable through a framework
admin screen), and there is nowhere to click a student's name and simply *see* them.

## Goal

Clicking a student in the run overview opens a **read-only detail page** for that
student. It gathers, in one place and over the student's whole history in the
course: the headline statistics the run overview shows; the course runs they are
enrolled in; the units they have finished and the ones they are still working on;
and their complete test history — every registration, and for each the recorded
attendance, score (as a percentage), pass/fail, and any note. It changes nothing;
it only shows.

## Definitions

- **Whole history.** Everything on the page is over the student's entire history in
  the course — every run they are or were enrolled in — consistent with the run
  overview's figures.
- **Test sitting.** One test registration, together with its recorded result if one
  exists. A registration with no result yet is a sitting that is still *awaiting* a
  result.

## Functional Requirements

1. **Reachable from the run overview.** On the run overview, each participant's
   **name is a link** to that student's detail page. (The name shown in the row
   becomes the link; nothing else about the row changes.)

2. **A read-only student detail page.** There is a per-student page, for the
   instructor, showing the student across their whole history in the course. It
   presents information only — it offers no control that changes the student's data.

3. **Statistics.** The page shows the same headline figures the run overview shows
   for this student: their **number of course runs**, **units** progress, **tests**
   progress, **total test failures**, **open failures**, **days since last
   attended**, and whether they are **registered ahead**. It additionally shows
   their **next test** (the next not-yet-passed test, or none), their **pace**, and
   their **overall status**.

4. **Course runs.** The page **explicitly lists the course runs the student is
   enrolled in** — the runs they have been part of — each with its **title**, its
   **dates**, its **status**, and the student's **sequence** in it.

5. **Unit progress.** The page lists the student's **finished units** (each with the
   date it was finished) and their **in-progress units** (started but not finished),
   each identified by unit number and title, and distinguishable as finished vs. in
   progress.

6. **Test history.** The page lists the student's **test sittings** — one entry per
   registration — showing for each: the **test** (its number and title), the **test
   date**, and, where a result has been recorded, **whether they attended**, the
   **score as a percentage**, **whether they passed**, and any **note**. A
   registration with no recorded result is shown as **awaiting a result**.
   Attendance, score and pass/fail are shown as **recorded** — the raw facts, not a
   derived status.

## User Interface

- **Navigation.** On the run overview (the course-run management page), a
  participant's **name is a link** whose accessible name is the student's name and
  which opens their detail page. Acceptance tests reach the page by clicking that
  link, not by a fixed URL. The row itself carries the participant's **email**, as
  [`003`](../003-v0.4.1-instructor-run-pages/spec.md) requires — that is how a test
  picks the right row before clicking the link.

- **The page.** Its heading is the **student's name**; it also shows their **email**
  and **pace**. It is reached only by an instructor.

  *Throughout this spec, **the student's name** is the participant's **username** —
  the identifier the enroll select shows before the parenthesised email
  ([`003`](../003-v0.4.1-instructor-run-pages/spec.md)). First and last name are
  optional profile fields and are not guaranteed to be set; the username always is,
  so it is what identifies a student by name on this page — on the heading and on
  the link from the run overview.*

- **Sections.** The page is organised into clearly-headed sections:
  - **Statistics** — the figures in Requirement 3.
  - **Course runs** — a list (Requirement 4): per run, its title, dates, status, and
    the student's sequence.
  - **Unit progress** — a table (Requirement 5), one row per unit, with columns for
    the unit (number and title) and its status: finished (with its finish date) or
    in progress.
  - **Test history** — a table (Requirement 6), one row per registration, with
    columns for the test, its date, attendance, score (%), pass/fail, and note. A
    row with no recorded result reads as awaiting a result.

  **Section headings are the product's to choose.** The acceptance tests never assert a
  section heading. *Statistics* and *Course runs* never assume how a section is laid
  out — a definition list, a stack of cards, anything that satisfies the adjacency rule
  below is fine. *Unit progress* and *Test history* are tables, one row per unit or per
  registration respectively: a row's own cells are where its unit or its result live,
  which is unambiguous by construction and needs no separate adjacency rule.

  What the tests *do* depend on is named in **Names the tests depend on** below. That
  list exists because the alternative is worse: a test that may assert no label at all
  can only check that some number appears somewhere on the page, which is not a check.
  Everything not in that list stays free.

- **Labels and value adjacency (Statistics only).** Each statistic in the *Statistics*
  section is shown as its **label together with its value** — in the same row, the same
  definition-list pair, the same card, or any other close grouping — such that the value
  is unambiguously this statistic's, not a neighbouring one's. No particular element or
  nesting depth is required, only that a reader — and a test — can tell which value
  belongs to which label without guessing. (*Unit progress* and *Test history* are
  tables now, so this rule does not need to reach them — a table row already ties a
  unit or a registration to its own cells unambiguously.)

### Names the tests depend on

Verbatim, case-insensitive. Everything else on this page is the product's to name.

| Where | Name | Why the tests need it |
|---|---|---|
| *Statistics* | **Course runs** | labels the number-of-runs figure |
| *Statistics* | **Test failures** | labels the total-failures figure |
| *Unit progress* | **finished** | distinguishes a finished unit (R5) |
| *Unit progress* | **in progress** | distinguishes an unfinished one (R5) |
| *Test history* | **yes** / **no** | the recorded attendance (R6) |
| *Test history* | **passed** | a passing sitting (R6) |
| *Test history* | **awaiting** | a registration with no result yet (R6) |
| the page | `<main>` | the read-only check counts form controls inside the page's main content region, so that the navigation's own controls do not count against it |

A unit is identified in *Unit progress* by its **title**, and a sitting in *Test history*
by its **test's title** — both already required by R5 and R6, and both unique in the
fixture, so neither needs a label format.

- **Read-only.** The page has no form controls that alter the student's units,
  registrations, results, pace or enrolment.

Dates are shown in the application's usual format; the tests assert which fact is
shown, not its formatting.

## Existing data

No stored value is changed and there is no migration. Everything on the page is read
from data that already exists — enrolments, unit progress, registrations and results.

## Acceptance Criteria

Each is assertable through the application's own interface.

- Clicking a student's name on the run overview opens a page headed with that
  student's name.
- The detail page shows the student's headline statistics, matching what the run
  overview shows for them (e.g. their number of course runs, their test-failures and
  open-failures counts).
- The detail page lists each course run the student is enrolled in, with its title,
  dates and status.
- The detail page shows a unit the student has **finished** (with a finish date) and,
  separately, a unit they have **started but not finished**.
- The detail page's test history shows, for a test the student attended and was
  graded on, the recorded **percentage** and **pass/fail** and that they **attended**.
- The test history shows a **no-show** as attended = no (not as a pass or fail).
- The test history shows a registration with **no result yet** as awaiting a result.
- The page offers **no** control that changes the student's data.

## Tests

To be written **from this specification** after the change is built (freeze the spec
first, then write the tests with the app closed). Intended coverage — one
independent test per behaviour:

| Intended test | Covers |
|---|---|
| Clicking a student's name on the run overview opens their detail page (headed with their name) | R1, R2 |
| The detail page shows the student's headline statistics | R3 |
| The detail page lists the course runs the student is enrolled in | R4 |
| The detail page shows a finished unit and an in-progress unit, distinctly | R5 |
| An attended, graded sitting shows its recorded percentage, pass/fail and attendance | R6 |
| A no-show sitting shows attended = no, not a pass/fail | R6 |
| A registration with no result shows as awaiting a result | R6 |
| The page has no control that changes the student's data | R2 |

### Fixtures this adds

One or more participants **no existing test asserts about**. These tests are
read-only — they assert displayed history and change nothing — so the fixtures are
static. The main one needs a rich, known history: enrolled in **two** course runs; a
**finished** unit and an **in-progress** unit; and test sittings covering an
**attended pass with a percentage**, an **attended fail**, a **no-show**, and a
**registration with no result yet**.

## Non-Goals

- **No instructor actions on this page.** It is read-only; recording results,
  correcting registrations and changing pace stay on their existing pages.
- **No raw activity stream.** The application logs unit views, material clicks and
  the like; this page deliberately does not surface that click-by-click log — it
  shows finished/started units, test history and runs, not every event.
- **No per-learning-goal breakdown.** Unit-level progress is shown; individual
  learning-goal completion is not.
- **No per-run progress attribution.** Progress figures stay aggregated across runs,
  as elsewhere in Pacer; the page does not split units/tests done into each run.
- **Not changing the run overview** beyond making each participant's name a link.
