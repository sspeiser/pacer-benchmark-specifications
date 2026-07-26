# Instructor-scoped navigation and the run's own overview

## Status

**Tagged `v0.4.1` as a target, not yet validated.** No implementation has yet
been confirmed to pass `15-instructor-run-pages.spec.ts` in full; see
[`002`](../002-v0.4.0-course-run-identity/spec.md)'s Status section for why
this tag was applied ahead of validation.

Second of the four cohorts specifications; see `002`'s Status section for
the full split and the rationale. This spec assumes `002` is implemented: a
course run already has identity attributes, a status, and CRUD pages.
Requirement numbers below are local to this spec; the Tests table cross-refers
to each specification's own numbering.

## Motivation

`002` made a course run an addressable, identity-bearing record, but every
instructor view still shows all participants of the underlying course, and
the only per-run page reachable from anywhere is the generic list from `002`.
There is still a single course-wide "Overview" that mixes every run's
participants together, and an instructor has no direct way to reach the runs
they actually lecture.

## Goal

An instructor signs in and, from the menu, reaches each *Active* run they
lecture directly. Opening a run shows exactly the participants enrolled in
that run — not all participants of the course — with links onward to that
run's schedule, test dates and enrollments, each of which links back. The
former course-wide "Overview" entry is gone.

This spec does not change what enrollment means or how progress is computed:
a participant is still (as far as this spec is concerned) in at most the runs
they already happen to be in, and a run's headline participant count is not
yet meaningful across runs. That arrives in `004`.

## Functional Requirements

1. The instructor menu offers a direct entry to each *Active* run the
   signed-in user is the assigned instructor of, and a single entry to the
   full list of runs (`002`). The former per-course "Overview" menu entry no
   longer exists; a run's overview is reached through the run itself.
   *(originally R4)*

2. Opening a run's overview shows exactly the participants enrolled in that
   run — not all participants of the underlying course. Each participant is
   shown with their unit-completion and test-completion figures, a **Failed**
   count of failed tests, their next unit and next test, and an overall
   **Status** badge reading exactly *On track*, *Behind*, or *At risk* — the
   same per-participant figures the course-wide overview showed before, now
   scoped to one run's roster. From the overview the instructor can reach
   that run's schedule, its test dates, and its enrollments; each of those
   three pages, in turn, links back to the run's overview. *(the scoping and
   page-linking half of originally R6; the participant table also gains a
   **Course runs** count column in `004`, once being enrolled in more than
   one run at a time is meaningful)*

3. A run's test dates, reached from its overview, remain the same page
   introduced in `002` (unchanged by this spec) — this spec only adds the
   overview's link to it. *(the "reached from the overview" half of
   originally R7)*

4. A run's existing enroll/remove capability is reached through the run's own
   enrollments page (`.../courseruns/<id>/enrollments/`), linked from the
   overview, instead of wherever it was reached before. Its behaviour —
   enrolling a course participant who is not already in this run, removing
   one who is — is otherwise unchanged; who is allowed to use it is
   unchanged from today (`005` narrows that). *(the relocation half of
   originally R6/R11's enrollments page; "Move to another run" is new in
   `004`)*

5. The course-run list's row action gains **View** (→ the run's overview),
   alongside the **Create test dates** and **Edit** actions from `002`.

6. A run's overview, test-dates and enrollments pages are each headed by the
   run's **title**, exactly as entered — never a placeholder composed from
   its identity attributes, and never blank when those attributes are unset.
   *(extends `002`'s Run title guarantee, which covered only the list, to
   the pages this spec adds)*

## User Interface

*(Labels, paths and message text in this section are load-bearing. Paths are
shown for the example course slug `java-programmierung`.)*

### Navigation

The instructor section of the left-hand course menu contains, in order:

1. **Dashboard** — `courses/java-programmierung/instructor/` *(unchanged by
   this spec)*.
2. **One entry per Active run the signed-in user is the assigned instructor
   of** — labelled with the run's **title**, linking to that run's overview
   (`courses/java-programmierung/instructor/courseruns/<id>/overview/`).
3. **Course runs** — the run list, `courses/java-programmierung/instructor/courseruns/`.
4. **Access requests** — `courses/java-programmierung/instructor/requests/`
   *(unchanged)*.
5. **Participants** — `courses/java-programmierung/instructor/participants/`
   *(unchanged; remains the course-wide roster with pace change and removal —
   enrollment in a run is managed on the run's enrollments page instead)*.

The previous **Overview** entry is removed.

*(This is a statement about the five entries above — the instructor section of
the menu — not about the application's page as a whole. A course's own
navigation to its home page is untouched by this requirement and may be
labelled however an implementation likes, including, coincidentally,
"Overview"; what R1 requires gone is the instructor-only entry that used to
sit among the five above.)*

### Pages

- **Course-run overview** —
  `courses/java-programmierung/instructor/courseruns/<id>/overview/`, heading
  equal to the run's **title**.
  - Below the heading, the run's **instructor** and its **status badge**
    (from `002`) are shown; any unset identity attribute is shown as the
    exact text **Needs review**.
  - Above the participant table, links: **View schedule**
    (→ `.../courseruns/<id>/schedule/`), **Test dates**
    (→ `.../courseruns/<id>/testdates/`), and **Enrollments**
    (→ `.../courseruns/<id>/enrollments/`).
  - The participant table lists exactly the run's enrolled participants. Each
    row shows the participant's name **and their email**, their
    unit-completion and test-completion figures, a **Failed** count of failed
    tests, their next unit and next test, and an overall **Status** badge.
    *(The email is required explicitly, and that is deliberate: the fixtures
    give participants no first or last name, so "the name" alone resolves to
    whatever each implementation derives — a username, an email, or a
    blank-name fallback — and the row's identity is then not checkable across
    implementations. The email is the one identifier every implementation
    has. Mirrors the enroll select's `<username> (<email>)` contract below.)*
  - Supports CSV export via `?format=csv`.

- **Course-run test dates** —
  `courses/java-programmierung/instructor/courseruns/<id>/testdates/`,
  heading **Test dates — `<title>`**.
  - A **Back to course run** link (→ the run's overview,
    `.../courseruns/<id>/overview/`).

- **Course-run schedule** —
  `courses/java-programmierung/instructor/courseruns/<id>/schedule/` (the
  week/pace grid, unchanged in content).
  - A **Back to course run** link (→ the run's overview,
    `.../courseruns/<id>/overview/`).

- **Course-run enrollments** —
  `courses/java-programmierung/instructor/courseruns/<id>/enrollments/`,
  heading **Enrollments — `<title>`**.
  - Lists the participants enrolled in this run, each shown with their
    **email** (same reason as the overview's participant table above).
  - A **Back to course run** link (→ the run's overview,
    `.../courseruns/<id>/overview/`).
  - **Enroll participant**: a select of the course's participants not already
    in this run, plus an add action.
  - Per participant: **Remove from run**. *(**Move to another run** is added
    in `004`.)*

### Enrollment control contract

*(Same rationale as `002`'s create/edit **Form control contract**: the
enrollment controls this spec adds have no natural behavioural handle — no
heading, no spec-mandated label on the select itself — so the acceptance suite
would otherwise have to guess at them, or match a reference DOM. These are
language-independent interface details; any stack can render them, and they are
stated here for the same reason the URLs, messages and labels above are.)*

On the course-run **enrollments** page:

| Control | `name` | Notes |
|---------|--------|-------|
| Enroll participant (select) | `course_user_id` | Each option's visible text is the participant's **`<username> (<email>)`** (e.g. `pam (pam@test.local)`); its value is the participant's course-user id. |
| Enroll (submit) | — | The submit control **of the enrollment form** — the single form that holds the `course_user_id` participant select above. Its accessible name contains **Enroll**. |

The Enroll submit is identified as *that form's* submit, not by its name alone:
the enrollment page also carries **per-participant-row** controls, each in its own
separate form (**Remove from run**; and, once later specs add them, any *Unenroll*
or **Move to another run**). Those never share the enrollment form's
`course_user_id` select, so a control whose accessible name merely *contains*
"enroll" (e.g. a row's *Unenroll*) is not the Enroll submit. This keeps the
control unambiguous on a build that renders such per-row buttons.

The **Remove from run** control is a button labelled exactly *Remove from run*
(already named under Pages). *(005 adds a **Move to another run** select; its
control contract is stated there.)*

### Test-dates page action contract

*(Same rationale as `002`'s "Action element contract", which this restates for
the actions this spec re-exercises on the same page — `002`'s own contract
already covers them, this just makes it explicit at this spec's own freeze
point.)* The test-dates page's **Record results**, **Export CSV** and **Create
test dates** actions, and the list's **View** action, are each name-mandated,
not element-mandated: an `<a>` or a `<button>` are both acceptable for any of
them. **Back to course run**, by contrast, is explicitly named a **link**
above and keeps that stricter contract.

### Messages

`<participant>` in every message below is the participant's **username** —
the same identifier the enroll select shows before the parenthesised email.
It is stated because the fixtures leave first and last name empty, so
"the participant" alone would resolve to a different string in each
implementation and the message would not be checkable.

- Enrolling a participant in a run: **"Enrolled `<participant>` in `<title>`."**
- Removing a participant from a run: **"Removed `<participant>` from `<title>`."**

## Acceptance Criteria

Each line is checkable through the application's own interface, never by
inspecting the database.

- The instructor menu shows a direct entry, labelled with the run's title,
  for each *Active* run the signed-in user is assigned to, and shows no
  **Overview** entry; each such entry opens that run's overview.
- Opening one run's overview lists exactly that run's enrolled participants,
  each row showing that participant's **email**; a participant enrolled only
  in a different run does not appear on it. The run's enrollments page
  identifies its roster the same way.
- A run's overview heading shows its **title**, with the instructor and
  status badge beneath it (an unset instructor shown as **Needs review**).
- A run's test-dates, schedule and enrollments pages each have a **Back to
  course run** link that leads to that run's overview.
- The course-run list's **View** action opens the run's overview.
- Enrolling a participant on the run's enrollments page reports **"Enrolled
  `<participant>` in `<title>`."** and the participant then appears on that
  run's overview; removing them reports **"Removed `<participant>` from
  `<title>`."** and they no longer appear.
- A run's overview, test-dates and enrollments headings show its **title**,
  even when its identity attributes are all unset, and none of the three
  ever shows a placeholder such as `unknown_unknown_unknown`.

## Tests

Every requirement is asserted by at least one test below.
All in `playwright/tests/15-instructor-run-pages.spec.ts` unless noted.

| Test | Covers | Originally |
|---|---|---|
| "the instructor menu links to each Active assigned run and has no Overview entry" | R1 — menu entry per Active assigned run; no Overview entry | R4 |
| "a run's overview shows its title, instructor and status badge" | R2, R6 — overview heading and identity display (new — see note below) | R1, R6 |
| "a run's overview lists exactly its own enrolled participants" | R2 — overview scoping (a participant of a different run does not appear) | R6 (new — see note below) |
| "a run's test-dates page lists its dates with record, export and generate" | R3 — reached from the overview | R7 |
| "enrolling and removing a participant on the run's enrollments page" | R4 — relocated enroll/remove, with messages | R6 |
| "the schedule, test-dates and enrollments pages link back to the run overview" | R2 — each of the three run sub-pages links back to the overview | R6 |
| "the course-run list's View action opens the run's overview" | R5 — list row gains View | R5 |
| "a run is named by its title on its own pages, even with unset identity attributes" | R6 — title on overview/test-dates/enrollments headings, no placeholder | Run title |

### Newly added tests

`002` bundled several of this spec's guarantees into tests built around a
different primary concern, or never isolated a guarantee at all, because in
that spec everything landed together. Splitting the work this way means
each needs its own coverage here, so `003` is verifiable on its own before
`004` and `005` exist. None of the following assert anything beyond what
`002` already said — they just give an existing statement its own test:

- **"a run's overview shows its title, instructor and status badge"** —
  creates a run, opens its overview, and checks the heading, instructor and
  status badge — the overview half of what `002`'s first test checked
  together with run creation (now `002`'s concern).
- **"a run's overview lists exactly its own enrolled participants"** — uses
  fixture participants that already exist and are already single-run:
  **`bob`** (enrolled in the open run only) is the negative case — present
  on the open run's overview, absent from the closed run's. `002` only ever
  exercised this scoping together with the multi-run count (now `004`'s
  concern).
- **"enrolling and removing a participant on the run's enrollments page"** —
  `002` specified both the enroll and the remove message but only ever
  tested enroll (as a setup step inside the multi-run test) and the
  message it produces; removal, and its own message, had no test at all.
- **"the course-run list's View action opens the run's overview"** — `002`
  specified the View action but every test that needed a run's id used it
  only incidentally, through a shared test helper, never asserting on it
  directly.
- **"a run is named by its title on its own pages, even with unset identity
  attributes"** — the overview/test-dates/enrollments half of `002`'s
  original title-placeholder test; the list half stayed in `002`.

### Fixtures this adds

None. This spec reuses fixtures already present from the baseline (`bob`)
and from `002` (`iris`, `ivan`); no new people are introduced.

## Non-Goals

- **No exclusion of staff-role users or Demo-run enrollments from a run's
  overview or its "Enrolled" count.** A staff-role user who is genuinely
  enrolled in a run still appears on its overview under this spec; that
  exclusion is introduced in `004`, together with the cross-run figures it
  is meant to protect.
- **No multi-run enrollment, no cross-run progress aggregation, no "Course
  runs" count, no moving a participant between runs.** See `004`.
- **No enrollment permission check** — enroll/remove on the relocated
  enrollments page is exactly as open (or as restricted) as it was before
  this spec. See `005`.
- **No change to the structure of tests, test dates, registrations or
  results.**
- **No change to the Dashboard** in this spec; better dashboard content is
  left for a future change.
