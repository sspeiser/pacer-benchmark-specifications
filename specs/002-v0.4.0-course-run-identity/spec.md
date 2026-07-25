# Course runs become identity-bearing, addressable entities

## Motivation

Today a course run is little more than "one semester of that course": it has a
start date, an end date, and a fixed set of test dates, but no attributes that
say which semester, study program or course level it actually is, and no
notion of who supervises it. Runs are created and edited through a generic
framework admin screen that does not match the rest of the application. More
study programs and course levels are coming, and an instructor needs to be
able to tell one run from another by more than its raw dates.

This spec gives a course run a real identity — the attributes that make one
run distinguishable from another — and ordinary, in-application pages to
manage that identity. It deliberately stops there: which participants a run
holds, how an instructor navigates to "their" runs, and how progress follows a
participant across runs are all left to the specs that follow. A run created
under this spec is a well-formed, identifiable, addressable record; it is not
yet the full instructor experience.

## Goal

A course run carries a semester, a study program, a course level, an assigned
instructor and a status, in addition to its existing title and dates. It is
created and edited through ordinary pages that fit the application, listed in
one sortable, filterable table, and — because runs already have test dates and
a schedule today — those existing per-run pages move under the run's own
address instead of living apart from it. Nothing about who can see which
participants, or how progress is computed, changes yet.

## Functional Requirements

1. A course run carries, in addition to its free-text **title**, four identity
   attributes — a **semester**, a **study program**, a **course level**, and an
   assigned **instructor** — and a **status**. All are shown wherever a run is
   listed or opened. *(originally R1)*

2. A course run has a **status**, exactly one of *Active*, *Completed* or
   *Demo*, shown as a badge wherever the run is listed or opened. *(originally
   R2)*

3. The course-run list presents every run of the course in one table, sorted
   and columned as specified in the User Interface. It defaults to showing
   **every run of the course** — every status, every instructor; a status
   filter and a scope narrow it. It offers a way to create a new run, and each
   row offers a way to edit that run and to create test dates for it. *(a
   run's own overview page, and the row's link to it, arrive in
   `003`; originally part of R5)*

4. Course runs are created and edited through ordinary in-application pages
   that fit the application's design and URL scheme — not through a generic
   framework admin screen or the database. *(originally R8)*

5. A run's existing test dates and schedule are reached through the run's own
   address (`.../courseruns/<id>/testdates/`, `.../courseruns/<id>/schedule/`)
   instead of the course-wide pages they lived on before. Their own content and
   behaviour — recording results, exporting registrations, generating new test
   dates, the pace grid — are unchanged; only where they are reached from
   moves. *(the relocation half of originally R7; the "reached from the run's
   overview" half arrives in `003`)*

6. When a run's assigned instructor is chosen, the candidates offered are
   every staff user of the application together with every instructor of the
   course. (A course whose instructors happen to have no staff role can
   therefore still be assigned a supervisor, and a staff user who is not yet a
   course instructor can be assigned as one.) *(originally R13)*

7. A *Demo* run is exempt from the semester format rule: a run whose status is
   *Demo* may be created or edited with a semester that does not match the
   required format, or with none at all. For every other status the format
   rule of the User Interface still applies. *(originally R14)*

## User Interface

*(Labels, paths and message text in this section are load-bearing: the
acceptance tests depend on them. Paths are shown for the example course slug
`java-programmierung`.)*

### Run title

Wherever a run needs a short identifier — page headings, the list — it is
named by its free-text **title**, shown exactly as entered. A run's identity
attributes (semester, study program, course level) are shown in their own
right — as columns in the list, as fields on the edit form — but are never
combined into a composed identifier for display.

By convention a non-*Demo* run is given a title that follows the slug-style,
semester-first form **`<semester>_<study program>_<course level>`** (e.g.
`2026-WS_BIF_PRO-1`), so titles sort and read consistently; but this is a
convention for whoever names the run, **not a rule the system enforces**, and
the title is never rejected, rewritten or auto-filled on its account. A
*Demo* run may be titled freely.

A run may be missing identity attributes; that is surfaced as **Needs
review** against the individual attributes in the list, never by substituting
a placeholder into the displayed title.

### Pages

- **Course-run list** — `courses/java-programmierung/instructor/courseruns/`,
  heading **Course runs**.
  - A **Create course run** link at the top.
  - Two select controls: a **status filter** with options *Active*,
    *Completed*, *Demo*, *All*, and a **scope** with options *My runs* / *All
    runs*. Default: *All* + *All runs* — opening the list with no filter
    applied shows every run of the course. Changing the controls narrows the
    table.
  - A table, one row per run, with columns in this order:
    **Semester · Study program · Course level · Title · Instructor · Status ·
    Test dates · Enrolled · Actions**.
    - *Test dates* is the number of test dates in the run.
    - *Enrolled* is the number of enrolled participants in the run. (This
      column starts counting every enrollment; `004` narrows it to exclude
      staff-role users, the same moment the run overview does.)
    - *Status* is the badge of Requirement 2.
    - *Actions* offers **Create test dates** (→ the test-date generation
      form) and **Edit** (→ the edit form). *(A **View** action, to the run's
      own overview, is added in `003` once that page exists.)*
    - A run missing any of instructor, study program or course level shows
      the exact text **Needs review** in place of the missing value in that
      cell. Editing the run to set all three (through the edit form) removes
      every such cell, so the run is no longer flagged — this, and only this,
      clears the indicator; no separate acknowledge/dismiss action exists.
  - Sort order: **semester descending** (newest first), then **study program
    ascending**, then **course level ascending**. A run whose semester is
    unset (Needs review) sorts last.

- **Course-run create form** —
  `courses/java-programmierung/instructor/courseruns/new/`, heading **Create
  course run**.
- **Course-run edit form** —
  `courses/java-programmierung/instructor/courseruns/<id>/edit/`, heading
  **Edit course run**.

### Fields (create / edit form)

The run's course is fixed by the page's course and is not a form field.

- **Title** — text (free-form, e.g. `2026-WS_BIF_PRO-1`). The title is the
  run's displayed identifier everywhere a run is named (see Run title); by
  convention a non-*Demo* title follows the `<semester>_<study
  program>_<course level>` form, but that convention is not enforced and the
  title is never auto-generated.
- **Semester** — text matching exactly `^\d{4}-(SS|WS)$` — a four-digit year,
  a hyphen, then uppercase `SS` for summer or `WS` for winter (e.g.
  `2026-WS`). This ordering sorts alphabetically into chronological order.
  Lowercase and any other form are rejected (see Messages) — **except when the
  run's status is *Demo***, in which case the format is not enforced
  (Requirement 7).
- **Study program** — select; allowed values *BIF*, *BWI* (extensible by a
  future change; this change adds no interface for managing the value set).
- **Course level** — select; allowed values *PRO-1*, *PRO-2* (extensible by a
  future change; this change adds no interface for managing the value set).
- **Instructor** — select of every staff user of the application together
  with every instructor of the course (Requirement 6). The run's currently
  assigned instructor, if any, is always among the options.
- **Status** — select; allowed values *Active*, *Completed*, *Demo*; default
  *Active*.
- **Start date** — date.
- **End date** — date.
- **Weeks** — integer; default 12.
- **Excluded weeks** — list of week numbers to omit from scheduling; default
  empty.
- **Test date count** — integer; default 6.

#### Form control contract

So the fields are addressable independently of any one implementation's naming,
the create/edit form exposes these exact HTML control `name`s and option values.
These are language-independent interface details — any stack can render them —
stated here for the same reason the URLs, messages and option value sets above
are: the acceptance suite must locate a field without guessing, and a hidden
requirement it cannot see would measure resemblance to a reference DOM rather
than the behaviour this spec describes.

| Field | `name` | Control | Option values |
|-------|--------|---------|---------------|
| Title | `title` | text | — |
| Semester | `semester` | text | — |
| Study program | `study_program` | select | `BIF`, `BWI` |
| Course level | `course_level` | select | `PRO-1`, `PRO-2` |
| Instructor | `instructor` | select | each option's visible text is the candidate's **username** |
| Status | `status` | select | `active`, `completed`, `demo` (lowercase values; the badge still reads *Active* / *Completed* / *Demo*) |
| Start date | `start_date` | date | — |
| End date | `end_date` | date | — |

#### Test-date generation form control contract

The **Create test dates** row action opens a form that generates a run's test
dates from a first date and time, an interval, and a count. **Its URL is not
mandated** — it may be its own page or rendered inline — so it is located by its
controls, not by a path. Like the create/edit form above, it exposes these exact
HTML control `name`s:

| Field | `name` | Control |
|-------|--------|---------|
| First date | `first_date` | date |
| First time | `first_time` | time |
| Interval — weeks between generated test dates | `interval` | integer |
| Number of test dates to generate | `number_of_tests` | integer |

Submitting it creates the test dates and returns to the run-management area; the
new dates then appear on the run's test-dates page.

#### Action element contract

*(Same rationale as the two control contracts above: an interface detail the
acceptance suite must locate without guessing, biasing no stack.)* The
following are each a control whose accessible **name** this spec mandates; the
HTML element rendering it — an `<a>` or a `<button>` — is **not** mandated,
and either is an acceptable, behaviourally-equivalent choice:

- The course-run list's **Create test dates** and **Edit** row actions.
- The test-dates page's **Record results** and **Export CSV** actions, and its
  own **Create test dates** action (the same generation form as the row
  action above, offered again from within the page — see the User Interface
  section: the page "offers recording results, exporting registrations, and
  generating new test dates").

("Edit" is the one row action stated as "a way to edit" rather than a named
control, per Functional Requirement 4; it takes the same contract as the two
named actions above it for the same reason — the spec cares that it exists and
reaches the edit form, not what element renders it.)

### Status / badges

A badge on each run reading exactly *Active*, *Completed* or *Demo*.

### Messages

- Run created: **"Course run created."**
- Run updated: **"Course run updated."**
- Semester wrong format: **"Semester must look like 2026-WS or 2026-SS."**

## Existing data

The system already holds one course run — the summer 2026 offering — together
with its enrolled participants, their test registrations and their recorded
results. Introducing the identity attributes and the status means every
pre-existing run must be brought into the new shape.

The migration:

- assigns every pre-existing run a status of *Completed* if its scheduled
  offering period has already ended, otherwise *Active* — a rule that is a
  pure function of the run's existing start and end dates, tied to no
  particular dataset;
- leaves the four identity attributes — **semester**, **study program**,
  **course level** and **instructor** — unset. It **fabricates no value** and
  derives none from data that does not determine it. Every pre-existing run
  therefore starts with a **Needs review** indicator until a person completes
  the attributes through the edit form (User Interface);
- keeps the existing free-text **title** untouched;
- fills in nothing dataset-specific, and so runs identically against
  production data, test fixtures, or an empty database; the real identity
  values are entered afterward through the UI, not by the migration;
- applies automatically (either with the standard migration command or on
  startup — this spec does not mandate which);
- works against a database that already holds data in the old shape — **this
  is the normal case, not an edge case**;
- is idempotent — running it a second time changes nothing observable;
- **does not alter, re-grade, clamp or delete any recorded result,
  registration, enrollment or participant.** Apparent dropouts remain exactly
  as they are. A recorded score that falls outside its valid range is left
  as-is, never repaired.

*(In production, the summer run's real attributes — semester `2026-SS`,
course level `PRO-1`, instructor, and its study program — are entered through
the edit form after the migration has run. The migration itself sets only the
status (`Completed`) and leaves the four identity attributes as Needs review.
These concrete values are production data and are not assumed by any test.)*

## Acceptance Criteria

Each line is checkable through the application's own interface, never by
inspecting the database.

- The course-run list, opened with no filter applied, shows every run of the
  course — including *Completed* and *Demo* runs and runs assigned to another
  instructor; narrowing the status filter to *Active* then hides the
  *Completed* and *Demo* runs. The table is sorted by semester descending,
  then study program, then course level.
- A run's list row shows the run's semester, study program, course level,
  title, instructor and a status badge reading exactly *Active*, *Completed*
  or *Demo*, each unset identity attribute shown as **Needs review**. No
  screen shows an identifier auto-composed from the identity attributes.
- Creating a run through the create page, then opening the list, shows the
  new run; editing it through the edit page changes what the list shows —
  without visiting any framework admin screen.
- Submitting the form with a semester like `Spring2026` is rejected with
  **"Semester must look like 2026-WS or 2026-SS."**; the run is not created.
- A run's test-dates page (reached from the list's **Create test dates** row
  action) lists that run's test dates and offers recording results,
  exporting registrations, and generating new test dates.
- On the create form, the **Instructor** select offers a staff user who is
  not a course instructor (so the select is never empty merely because the
  course has no instructor accounts), and it also offers the course's own
  instructors.
- A run given status *Demo* and a semester that does not match the format
  (e.g. `2026`) is created successfully; the same semester on a non-Demo run
  is rejected with **"Semester must look like 2026-WS or 2026-SS."**
- Running the migration against old-shape data makes the pre-existing summer
  run appear with status *Completed* and a **Needs review** indicator (its
  semester, study program, course level and instructor unset); editing the
  run to set those attributes clears **Needs review**; running the migration
  again changes nothing observable.
- A run is named by its **title** on the list, exactly as entered. A run
  whose identity attributes are all unset still shows its title on the list,
  and no screen shows a placeholder such as `unknown_unknown_unknown`.
  *(The same guarantee for the run's own pages — overview, test dates,
  enrollments — is asserted in `003`, once those pages exist.)*

## Tests

Every requirement is asserted by at least one test below.
All in `playwright/tests/14-course-run-identity.spec.ts` unless noted.

| Test | Covers | Originally |
|---|---|---|
| "a run created through the form shows its identity attributes and status badge" | R1 — run shows semester, program, course level, instructor, title | R1 |
| "a run created through the form shows its identity attributes and status badge" | R2 — run shows status badge | R2 |
| "editing a run through the form changes what the list shows — no admin screen" | R4 — edit through the in-app form, not the admin | R8 |
| "a semester in the wrong format is rejected and the run is not created" | Semester format validation | R1 (Fields) |
| "the list shows every run by default and the status filter narrows it"; "the list is sorted by semester descending" | R3 — list default (all runs), sort order, create + row actions | R5 |
| "the instructor select offers a staff user who is not a course instructor" | R6 — instructor candidates are staff users plus the course's instructors | R13 |
| "a Demo run accepts a semester that does not match the format" | R7 — Demo runs are exempt from the semester format rule | R14 |
| "a pre-existing run is Completed with a needs-review indicator after migration"; "filling a needs-review run's attributes clears the indicator" | Existing data — migration sets status, leaves identity unset (Needs review), then editable | Existing data |

`10-instructor-test-dates.spec.ts` (pre-existing, already exercises the
relocated list and test-dates URLs) continues to assert Requirement 5's
relocation — creating test dates, recording results, exporting — unchanged.

### Fixtures this adds

None beyond what `002` already introduced and is carried forward unedited:
**two course instructors** (`iris`, `ivan`) and **a staff-role user who is
also a participant** (`stan`, used here only to populate the instructor
select — his staff-role exclusion from progression figures is asserted in
`005`). All fixture data is attached to people no other test watches.

## Non-Goals

- **No run overview page yet**, no instructor-scoped menu entries, no
  participant list scoped to a run. See `003`.
- **No multi-run enrollment, no cross-run progress aggregation, no moving a
  participant between runs.** See `004`.
- **No enrollment permission check.** See `005`.
- **No fine-grained per-run access control.** Any instructor of the course
  (or a staff user) may create or edit *any* run of that course; the
  assigned-instructor attribute does not yet scope anything (it starts
  scoping the menu and list default in `003`).
- **No stored cohort.** Cohort remains derivable from a participant's
  earliest run (study program + semester). This spec does not add an entry
  marker and does not solve the historical-intake or program-switch edge
  cases.
- **No "module passed" derivation.** No stored or computed "Programming 1
  completed" status and no course-level → test-number mapping. *Course
  level* is a label on the run; nothing derives module completion from it.
