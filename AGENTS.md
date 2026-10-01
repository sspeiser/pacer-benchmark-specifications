# AGENTS.md

## What this repository is

**Spec-as-code for the Pacer product.** It holds the language-agnostic specification of what Pacer does, and an executable test suite that proves it.

It is the single source of truth for **evolving a Pacer implementation forward from its baseline** — the `v0.2.0` snapshot, whose behaviour is defined by the Playwright suite at the `v0.2.0` tag. Given a codebase that is functionally equivalent to that baseline, this repository tells you (or an agent) everything needed to take it to any later version, and tells you whether you got there.

Be precise about what that does and does not claim:

* It **does** define the behaviour of every version from the baseline onward, and it **does** define the baseline itself — the suite at `v0.2.0` is a complete behavioural description of it, and `specs/000-v0.2.0-baseline/schema.sql` pins the one storage detail the fixtures depend on.
* It is **not** a from-nothing build recipe. It will not walk you through standing up an application; it describes behaviour, not architecture. In practice you either start from an existing baseline-equivalent codebase or you build one until the `v0.2.0` suite passes — at which point everything here applies to you.

**This repository contains NO implementation code.**

### The core idea

* `specs/` describes the **evolution** of the system (append-only history).
* `playwright/` describes the **current valid state** of behaviour (living snapshot).
* Git tags mark reproducible, synchronised versions of the specification.

---

## Repository structure

```text
.
├── specs/
│   ├── 000-v0.2.0-baseline/
│   │   ├── spec.md
│   │   └── schema.sql          # baseline seeding contract — see below
│   ├── 001-v0.3.0-feature-name/
│   │   └── spec.md
│   └── ...
│
├── playwright/
│   ├── tests/                  # the executable specification
│   ├── fixtures/               # the data the tests assert against
│   ├── helpers/
│   └── scripts/seed.py         # loads the fixtures into a database
│
├── README.md
└── AGENTS.md
```

---

## Specs

Every relevant change to the system gets its own specification directory.

**Format:** `NNN-v<VERSION>-<description>`

* `NNN` dictates the sequential order of evolution.
* `VERSION` dictates the targeted software release.
* `<description>` is short, hyphenated, and descriptive.

**Examples:** `000-v0.2.0-baseline`, `001-v0.3.0-percentage-values`, `002-v0.3.1-session-timeout`

### Creating a new spec

A new directory is created for every functional change. The `spec.md` describes the *desired behaviour*, never the concrete implementation. A complete spec must include:

* **Motivation:** Why is this change needed?
* **Goal:** What does this achieve?
* **Functional Requirements:** What needs to be built?
* **Acceptance Criteria:** Exactly what must happen to consider this done?
* **Non-Goals:** Explicitly what is *not* part of this change.

**Example:**

```markdown
# User Search

## Motivation
Users need a faster way to find other platform members.

## Functional Requirements
- Search by name is supported.
- Search by email is supported.
- Search is case-insensitive.

## Non-Goals
- No changes to user visibility permissions.

## Acceptance Criteria
- Search results populate dynamically without a page reload.
- Searching for a non-existent user returns an empty list UI state.
```

### Behaviour, not instructions

This is the distinction the whole repository turns on, and it is easy to get wrong under time pressure.

* ✅ "Test scores are shown as a percentage."
* ❌ "Rename the `points` column to `percentage`."

The second sentence is an implementation talking. It forecloses design decisions that are not yours to make and, worse, it makes the spec silently wrong for any implementation that models scores differently. Write what a user can observe; let the implementation decide how.

The one deliberate exception is the baseline seeding contract, and it is fenced off for a specific reason — see below.

### Handling changes to existing behaviour

Not every change is a pure addition. A new spec may modify or replace existing behaviour. In that case:

1. The change is documented in a **new** spec.
2. The affected Playwright tests are **updated** to match the new behaviour.
3. The **old spec remains untouched** (immutable history). This rule was broken during the benchmark campaign of 2026-07-22 to 2026-08-03, when specs and suites were re-cut in place; `TAG-HISTORY.md` records each re-cut.

The complete history is reconstructed from git history, the `specs/` directory, and tags. The Playwright suite always reflects the *current, final* state.

---

## Playwright tests

The Playwright suite is the **executable definition** of current product behaviour.

* It is language-agnostic — it drives the browser and the network layer, nothing else.
* It is identical for every implementation.
* It is the ultimate validation tool.

When new specs are introduced, tests may be **added**, **modified**, or **deleted**. If a test becomes obsolete due to a behaviour change, do not artificially preserve it — delete or alter it, provided the reasoning is documented in the corresponding new `spec.md`.

### ⚠️ How the suite may locate things — the decoupling rule

**This is the invariant most easily broken and most expensive to break.** A test must locate
an element only by something the specification actually mandates. Concretely:

| Locate by | Allowed? | Why |
|---|---|---|
| A **specification-mandated accessible name**, across `link` **or** `button` — use `control()` / `controls()` from `playwright/helpers/controls.ts` | ✅ **this is the default** | The spec names the control; it does not say what element renders it. |
| A form field `name=` pinned by the seeding contract | ✅ | The schema fixes it. |
| A route the specification states | ✅ | Routes are a stated cross-stack invariant, and implementations inherit them from the baseline. |
| Visible text a requirement itself states (a flash message, a status badge) | ✅ | The requirement fixes it. |
| `getByRole("link", …)` for a control the spec calls an *action* | ❌ | Pins the element type. Use `control()`. |
| `a[href*="…"]`, `toHaveURL(/…/)` for a path the spec never states | ❌ | Pins one implementation's routing. |
| A **required trailing slash** in a URL/href assertion — `toHaveURL(/\/x\//)` — on a route the spec states without one | ❌ | An impl serving `.../x` (no slash) navigates correctly but false-fails. A **stack bias**: Django appends slashes, go/fastapi/next need not. See below. |
| A CSS class, an `id`, a DOM position (`.first()` on an unscoped selector, `nth-child`) — including a **status by its colour class** (`.status-green`) | ❌ | Pins one implementation's markup. Match a status by the **exact text the spec mandates** (`On track`), never a colour class. |
| A **non-retrying query straight after an action** — `count()`, `isVisible()`, `textContent()`, `innerText()` following a `click()` | ❌ | Pins one implementation's **navigation model**. See below. |
| A **substring name match** on a mandated label — `getByRole(…, { name: "X" })` without an anchor — when another control's name is a **superstring** of `X` | ❌ | Substring-matches the adjacent, spec-permitted label too; strict-mode-fails a correct build. See below. |
| An **`exact` text match** a spec-permitted qualifier would break — `getByText("Passed", { exact: true })` where the spec allows `Passed (late)` | ❌ | Over-tight: excludes a rendering the spec permits, failing a correct build. See below. |

**The rule is about WHEN a test looks, not only WHERE.** `click()` returns as soon as the
click is dispatched. An implementation that navigates by document load has rendered the new
page by then; one that routes client-side has not. `count()` and `isVisible()` do not retry,
so they answer about the *previous* page — and the damage takes two forms, one of which is
invisible:

- inside an `if`, the block is skipped and **the test passes having asserted nothing**;
- outside one, a **correct implementation is reported as failing**.

Both happened here, in the same suite, and were found on 2026-07-22 when full-access Opus
could not make one test green on `pacer-next`. Measured: `click()` returned after 88 ms, the
page arrived after 931 ms; the row the test was looking for was there all along. No
specification mandates a navigation model, so no test may depend on one.

Use `expect(...)` or `locator.waitFor(...)`, which retry, for anything that follows an action,
and treat the **timeout** — never an instantaneous answer — as "genuinely not there".

**Match a mandated label to exactly what the spec mandates — no looser, no tighter.** Playwright's
`name` option is a case-insensitive *substring* match by default; `exact: true` is a whole-string
match. Both extremes have failed a correct build here:

- *Too loose (substring).* `getByRole("link", { name: "Back to course run" })` also matched the
  adjacent **"Back to course run*s*"** (plural — the back-to-list link an implementation may place
  beside it), giving a "strict mode violation: resolved to 2 elements" (2026-07-24, `15-*`, Haiku
  `pacer-django`). Anchor the match — `/back to course run\b/i`, or `$`, or `exact` where the label
  carries no decoration — so a superstring name cannot collide. The `\b`/`$` form still tolerates a
  spec-permitted flourish like **"← Back to course run"**, which `exact: true` would wrongly reject.
- *Too tight (`exact`).* `getByText("Passed", { exact: true })` rejected `pacer-fastapi`'s
  **"Passed (late)"**, a qualifier spec-004 explicitly permits (2026-07-23, `16-*`). Match the
  mandated substring with a boundary, not the whole string, when the spec allows a qualifier.
- *Redundant matches (strict mode).* Even an anchored name can resolve to **more than one**
  element: an implementation may render two affordances to the same target — a plain link AND a
  "← Back to course run" styled button — and a strict single-element assertion then throws
  "resolved to 2 elements" on a correct build (2026-07-24, `15-*`, Haiku `pacer-go`). When
  duplicates are legitimate, do not assert on the bare locator: require **≥1** (`.first()` for
  visibility) and assert the invariant across **all** matches (e.g. every match's `href` is the
  overview), so a redundant pair passes while a mislabelled/mis-targeted one is still caught.

Where the *destination* is the real requirement, anchor on it structurally (assert `href`) and let
the label match be only as strict as the spec's wording — the two together identify the control
without over-coupling to either. A locator that must be **acted on** (`.click()`, `.fill()`) can't
tolerate multiplicity — it needs exactly one target — so scope it to the form/row it belongs to
(a container locator, then the control within), never a short shared name like `"Enroll"` that a
sibling label (`"Enroll participant"`, `"Unenroll"`) can also match.

**If a test needs to identify a control, the specification must name it** — add it to that
spec's *Control contract* section (see `specs/000-v0.2.0-baseline/spec.md` for the pattern),
then match that name. Never let the test encode a name or a path the spec is silent about.

Why this is stated so bluntly: in the first-generation benchmark the suite silently encoded
the reference implementation's markup. Behaviourally-correct implementations in other stacks
failed on cosmetic differences, and those failures were reported as capability gaps until the
cause was found. An agent given full sight of the failing test still could not "fix" it —
there was nothing wrong with its implementation. **A test that fails a correct implementation
is a defect in the test, and it silently corrupts every measurement taken with it.**

**Routes: never require a trailing slash the spec does not mandate.** `toHaveURL(new RegExp("/results/"))`
and `/\/overview\//` demand a trailing slash after the last path segment. An implementation that serves
`.../results` (no slash) has navigated correctly, but the assertion false-fails it — and this is a **stack
bias**, not noise: Django appends a slash (`APPEND_SLASH`), while go / fastapi / next need not, so the whole
group of record-results tests failed on `pacer-java` at spec-002 while every other stack passed (2026-07-25).
A route is a stated invariant *up to* its trailing slash; assert only that far. Write `/\/results\/?(?:[?#]|$)/`
— slash optional, then end-of-string or a query/hash — and the same for `href` checks (`…/overview\/?$`).

**When a spec relocates, removes or renames behaviour, audit the tests that still assume the old shape.**
The suite is cumulative: a later spec's run is graded against every earlier file too. So when spec 003 moved
the per-participant Status from the course-wide `/instructor/overview/` onto each run's own overview, the
baseline test that still navigated to the old page and required its table **false-failed a build that
correctly relocated it** — while the reference build, which happened to keep the old page, passed, so the
suite silently rewarded the reference's choice (invariant 11 again; found 2026-07-25 on sonnet's spec-003
`go`/`django`/`fastapi`). The rule: a spec that supersedes behaviour must, in the same commit, **move the
coverage** — delete or rewrite the now-obsolete assertions and re-assert the behaviour at its new location,
matched by the **new spec's** mandated identifiers (there, the per-run Status by its mandated text
`On track` / `Behind` / `At risk`, not a `.status-green` class). Grading a relocated behaviour at its old
location tests a build on a change the spec did not ask it to keep.

### Detecting these before you cut a tag

These defects are invisible in review and obvious after one honest run — so catch them **before** a run,
mechanically, then let the empirical net catch the rest.

**1. Static lint (run it in CI and before every tag):**

```bash
python3 playwright/scripts/lint_suite.py          # HIGH findings fail; REVIEW findings inform
python3 playwright/scripts/lint_suite.py --strict # also fail on REVIEW
```

It greps the suite for the mechanical shape of each class above: required trailing slashes, non-retrying
reads used in assertions, CSS-class / id / `nth-child` locators, position locators (`[type="submit"].first()`)
that are acted on, substring `getByRole` names, and over-tight `exact:true`. **HIGH** is near-always a
defect; **REVIEW** is legitimate only when the locator is scoped to a container or anchored — confirm each,
and mark a reviewed exception inline with `// lint-ok: <reason>`. The lint is a net, not a proof: it finds
the *shapes*, not every instance.

**2. The reviewer's checklist** — for anything the lint cannot see (a name the spec is silent about, a
relocated behaviour): does every locator key on something **this** spec mandates (accessible name, a
schema-pinned `name=`, a stated route up to its trailing slash, requirement-stated visible text)? Does any
new spec supersede behaviour whose old tests still run? If a control has no natural handle, is it in that
spec's **Control contract** section?

**3. The empirical net (once implementations exist).** Static analysis cannot know what an implementation
will render. Two live checks stand on top of the lint:

- **Validate before you measure** (see `pacer-experiments`, invariant 12): a **full-access reference build
  plus a cross-stack pilot must be green before any model matrix is launched.** Every artifact found so far
  was invisible in review and surfaced on the first honest cross-stack run.
- **Regrade against the corpus of archived renderings.** When a suite is changed, re-grade the already-archived
  implementations against it: a green rung that stays green and a genuine red that stays red confirm no new
  false-red; a red→green **flip on a behaviourally-correct build** is the artifact you just removed.

Interpreting failures without fooling yourself — the traps that cost us a day (2026-07-25):

- **A "flaky" cell is not a flaky test.** Each replication attempt is a *different implementation*; a cell
  that both passes and fails across attempts is usually the agent getting it right some attempts and wrong
  others — genuine variance, not a suite defect. The only honest discriminator is to **re-grade the same
  failing commit against the fixed suite**: it flips ⇒ artifact; it stays red ⇒ genuine.
- **A strong model failing is a canary, not a verdict.** The reference (full-access Opus) failing a test is
  the cheapest signal that the *test* may be wrong — but confirm by regrade; the reference can also just have
  produced a poor implementation on that attempt.
- **Ask whether a class penalises one stack.** The trailing-slash defect hit only `pacer-java`. A defect that
  correlates with a stack is a bias, and biases are the failures that most look like capability results.

### Fixtures and the seeding contract

The suite asserts against fixed, known data, loaded by `playwright/scripts/seed.py` directly into a SQLite database — not through the application. So the loader and the implementation must agree on table and column names, and `specs/000-v0.2.0-baseline/schema.sql` is where that agreement is written down.

Two rules follow, and both matter:

1. **Only the baseline schema is pinned.** `schema.sql` describes `v0.2.0` and is never updated to track later specs. Once past baseline, an implementation stores whatever it likes, however it likes — the loader never looks.

2. **Seed first, migrate second.** Fixtures are always written in the *baseline* shape; the implementation's own migration then carries them forward. This is the only way a migration is exercised the way it will really be used, against pre-existing data. The loader **refuses** to seed a database that has already moved past baseline rather than adapting to it — fixtures that adapt to the code under test can manufacture a passing migration test for a migration that never ran.

The loader takes one implementation-dependent parameter, `--password-hash`, so seeded users' passwords are verifiable by whatever the login flow understands. That is the only permitted axis of variation. If you find yourself wanting to branch the loader on anything else, the divergence belongs in the implementation.

---

## Versioning and tags

Every stable state receives a git tag (e.g. `v0.2.0`, `v0.3.0`, `v0.3.1`). `baseline` is an alias for `v0.2.0`.

**A tag signifies:**

* The `specs/` accurately reflect this software state.
* The `playwright/` suite passes completely for this state.
* Every implementation intended to track this specification passes the suite at this tag.

A release commit ALWAYS includes:

1. New or updated specs.
2. The synchronised Playwright suite.
3. The corresponding version bump.

Do not tag a version whose spec still has open gaps. An untagged spec directory is a legitimate, visible state: "specified, not yet ratified."

### Which number to bump

Version numbers here are primarily **provenance identifiers** — a run is graded against a tag, and comparability depends on the resolved commit (see `TAG-HISTORY.md`), not on the number's shape. So favour a consistent, judgement-free rule over semantic precision:

* **Minor (`0.N.0`) — one per new spec.** Every ratified spec is the next minor. This is the default, and the only bump a new spec ever needs.
* **Patch (`0.N.P`) — a correction to an already-tagged spec** that adds no new requirement: a fixture fix, a wording clarification, a re-pointing. Patch is *only* for fixing a spec that already shipped, never for a new one.
* **Major** — reserved. Bump to `1.0.0` if and when the reference behaviour is declared stable; after that, a genuinely breaking redefinition of existing behaviour is a major.

Historical note: `v0.4.1`–`v0.4.3` used patch bumps for what were actually *new* specs, because specs 002–005 were one epic split into installments. That grouping is the exception, not the rule; those tag names are kept as-is. From `v0.5.0` onward the rule above holds — one minor per spec.

---

## Workflow for a new change

1. **Develop** the change against a reference implementation.
2. **Document** it by creating a new `spec.md`.
3. **Update** or add Playwright tests to validate the new behaviour.
4. **Run** the full suite until green.
5. **Commit** specs and tests together.
6. **Tag** the commit with the new version.

---

## ⚠️ Instructions for coding agents

When tasked with taking an implementation to a new version, you MUST follow these rules:

1. **Read the relevant spec** before writing any code.
2. **Write idiomatic code** — use the patterns, idioms, and architecture natural to the target language and framework. The spec constrains behaviour, not style.
3. **Run the Playwright suite** to validate your work.
4. **DO NOT modify the tests to make a flawed implementation pass.** The tests are the contract. Fix the implementation.
5. **Do not modify this repository** unless the intended product behaviour is deliberately changing.

---

## Core principles

* **Behaviour over implementation:** the spec details *what* the software does, not *how* it is coded.
* **Single source of truth:** there are no per-language specifications. Every implementation adheres to this one repository.
* **Reproducibility:** every tag restores a complete, verifiable historical state.
* **Small, traceable changes:** a spec describes a clearly scoped change. Large features break down into multiple logical specs.
* **Executable specs:** if a requirement cannot be verified by a Playwright test, it is probably not specific enough, and must be rewritten.
