# Tag history — every SHA each frozen suite tag has pointed at

**Why this file exists.** A measured run is graded against a *tag* (`specs_ref`), and a tag
that moves silently re-grades history: a re-pointed tag is invisible in `git log`, so two runs
recorded against "the same" tag can have been graded by different suites. This table is the
audit trail.

**Reading rule.** Two results are comparable only if they were graded at the **same resolved
SHA**, not merely the same tag name. When in doubt, join on the `specs_commit` recorded in
`pacer-experiments`' `results.jsonl`, never on the tag string.

## Current tags

Each tag freezes the acceptance suite **as it stands for that specification** — cumulative, so
`v0.4.1` contains every test up to and including spec-003's. A run for spec-N is graded at
spec-N's tag and never against a later one (grading a run against tests for changes it was
never asked to make fails every agent uniformly and looks exactly like a capability result).

| Tag | Specification | Tests | Re-pointed? |
|---|---|---|---|
| `v0.2.0` (= `baseline`) | `000-v0.2.0-baseline` | 12 files | **once**, 2026-07-22 |
| `v0.3.0` | `001-v0.3.0-test-results-percentage` | 13 files | **once**, 2026-07-22 |
| `v0.4.0` | `002-v0.4.0-course-run-identity` | 14 files | **once**, 2026-07-22 |
| `v0.4.1` | `003-v0.4.1-instructor-run-pages` | 15 files | **three times** (2026-07-22 retry; 2026-07-24 locator ×2) |
| `v0.4.2` | `004-v0.4.2-multi-run-enrollment` | 16 files | **four times** (2026-07-22 ×2; 2026-07-24 locator ×2) |
| `v0.4.3` | `005-v0.4.3-enrollment-permissions` | 17 files | **four times** (2026-07-22 ×2; 2026-07-24 locator ×2) |

## Re-pointings

### 2026-07-25 — the terminating re-cut (spec-002..005): all coupling classes closed at once
`v0.4.0 → d26515c`, `v0.4.1 → d449e2d`, `v0.4.2 → 155d646`, `v0.4.3 → 0078245`. `v0.3.0`
**unchanged** — spec-001 had no firing artifact (verified empirically; its file-10/13 variants
predate the `/results/` URL checks), so it is not re-cut and its runs stay valid. Backups of the
pre-move commits: `pre-hardening/v0.4.{0,1,2,3}`. Fixes, all corpus-validated against the archived
renderings: (1) **enroll + backlink** substring locators scoped/anchored; (2) **trailing-slash URL
over-specification** relaxed (`toHaveURL(/…\//)` → `/…\/?(?:[?#]|$)/`) across record-results /
overview navigation — a real **java-stack bias** (java served `.../results` without a slash);
(3) **participant Status relocated** from the removed course-wide overview (baseline test 02) onto
each run's own overview (test 15), matched by the spec-mandated text `On track/Behind/At risk`, not
a `.status-green` class; (4) proactive hardening — non-retry reads → retrying assertions, run-form
and move submits form-scoped, needs-review clearing clarified (no measurement change; greens held).
Superseding **every** spec-002..005 run (they sit at several older SHAs — the original cut and the
2026-07-22/24 re-cuts); all are quarantined and re-run. The class catalogue + a static lint that
detects these before a tag is cut were added to `AGENTS.md` / `playwright/scripts/lint_suite.py`
the same day.

### 2026-07-24 (b) — spec-003 back-link locator: redundant matching links (multiplicity)

| Tag | Old SHA | New SHA | Backup |
|---|---|---|---|
| `v0.4.1` | `591de0e` | `1d67a22` | `pre-spec15fix2/v0.4.1` |
| `v0.4.2` | `b9cc426` | `6011874` | `pre-spec15fix2/v0.4.2` |
| `v0.4.3` | `0865ceb` | `1bcbf8b` | `pre-spec15fix2/v0.4.3` |

**Reason.** The first locator fix (`591de0e`, below) anchored the name with a word boundary to
exclude the plural "Back to course runs", but kept a strict single-element match. That still
strict-mode-collided on a correct build that renders TWO affordances to the same overview — a
plain text link AND a "← Back to course run" styled button (Haiku `pacer-go`, spec-003). Same
class as the original, prefix-duplication variant; it would have failed under the pre-fix
locator too. Fix: match the label (`/back to course run\b/i`), require ≥1 visible, and require
**every** matching link to point at the overview — a redundant pair is tolerated, a mislabelled
or mis-targeted link still caught. Only file 15 changed; identical across the three tags
(cherry-pick), 16/17 untouched.

**Proven before moving.** Greens stayed 86/0/0 for all six Opus spec-003 stacks under the fix
(`scripts/regrade.py`, VMNET); the colliding Haiku `pacer-go` run flipped (the backlink test
left `failed_tests`; other real failures remained) against the fix vs reproduced under the
pre-fix `v0.4.1` (vmloc1 regrade). Rationale for cutting though no scored data changed: a
false-red test steers the agent DURING the run (it tries to satisfy an unsatisfiable test, burns
budget, can hit no_progress) — invariant 7 is about trajectory, not just the final score.

**A wider audit** of the spec files (13–17) for the same class found the `getByRole("button",
{ name: "Enroll" })` `.click()` (files 15/16) as the one remaining latent candidate — a short
substring that could match `Enroll participant` / `Unenroll`. Left as-is with a monitor trigger,
not hardened: its most likely collision source (an `Unenroll` button) already violates the
mandated `Remove from run` label, so it rarely could be a *sole-cause* false-red, and a
tightening `exact` fix would itself risk flipping greens. `getByText(participant)` uses
`.first()` and the composed "… — <title>" headings are deliberately substring — both fine.

### 2026-07-24 — spec-003 back-link locator (substring → word boundary)

| Tag | Old SHA | New SHA | Backup |
|---|---|---|---|
| `v0.4.1` | `c06e4af0` | `591de0e` | `pre-spec15fix/v0.4.1` |
| `v0.4.2` | `cb9f22ee` | `b9cc4262` | `pre-spec15fix/v0.4.2` |
| `v0.4.3` | `47076a8b` | `0865ceb1` | `pre-spec15fix/v0.4.3` |

**Reason.** `15-instructor-run-pages.spec.ts` located the run sub-pages' back link with
`getByRole("link", { name: "Back to course run" })` — a case-insensitive *substring* match that
also resolved the adjacent **"Back to course runs"** (plural, the back-to-list link an
implementation may render beside it), giving a "strict mode violation: resolved to 2 elements" on
a correct build. Haiku's `pacer-django` hit it (85/1/0, all three attempts). The label is
spec-mandated, so the fix is locator precision, not dropping the assertion: `/back to course
run\b/i` — the `\b` excludes the plural while tolerating a spec-permitted flourish like
"← Back to course run" (which `exact: true` would wrongly reject). Only file 15 changed; it is
byte-identical across the three tags, so the same one-line fix was cherry-picked at each level,
files 16/17 untouched.

**Proven before moving (`pacer-experiments/scripts/regrade.py`).** The six green Opus spec-003
stacks stayed 86/0/0 under the fix (incl. pacer-go's "← Back to course run"); the failing Haiku
`pacer-django` flipped 85/1/0 → 86/0/0; the same code against the pre-fix `v0.4.1` reproduced
85/1/0 — isolating the suite change as the sole cause. Authoring guidance added to `AGENTS.md`
(the label-precision anti-patterns).

**Backups kept, not deleted this time.** Unlike the `v0.4.x` retry-fix backups, these are
retained: measured runs point at the old SHAs — VMNET's Opus spec-003/004/005 and VMLOC's Haiku
spec-003 were graded against them. Comparability (invariant 9) needs those commits reachable
until every affected run is re-run and the old rows quarantined to `invalid_runs.jsonl`.

### 2026-07-22 — non-retrying queries after an action

| Tag | Old SHA | New SHA | Backup |
|---|---|---|---|
| `v0.2.0` | `8377388c` | `8a256cd5` | `pre-retry-fix/v0.2.0` |
| `v0.3.0` | `3cf1d36d` | `32e4e027` | `pre-retry-fix/v0.3.0` |
| `v0.4.0` | `f373bf8f` | `ca74fea7` | deleted — see below |
| `v0.4.1` | `f8cd4a1a` | `c06e4af0` | deleted — see below |
| `v0.4.2` | `f62b613c` | `29c6da7b` | deleted — see below |
| `v0.4.3` | `cdee43db` | `814f2e65` | deleted — see below |

**On the deleted backups.** The new tags were validated against the production application on
2026-07-22 and the `v0.4.x` backups were dropped, local and remote, because no recorded
measurement points at those SHAs — the four commits are referenced by nothing but this table,
and the table keeps them.

The two that survive are kept deliberately: `pre-retry-fix/v0.2.0` (`8377388c`) is the suite
eight verify-cost measurements in `pacer-experiments/findings/` were taken against, and
`pre-retry-fix/v0.3.0` (`3cf1d36d`) is the one the six quarantined runs in
`invalid_runs.jsonl` were graded by. Without a ref those commits become unreachable and are
eventually collected, and `specs_commit` stops resolving — which is the whole mechanism by
which comparability is decided (invariant 9). A row whose suite cannot be reconstructed is
not provenance, it is a claim.

**The `v0.4.x` tags may still move.** Whether the same defect bites at those levels could not
be tested: reaching the affected helper needs an implementation at spec-002 state or later,
and none existed when the fix was made. The change there is precautionary hardening, not a
verified fix. If the reference ladder shows it must change again, the backup-and-record
procedure above applies as normal — and at that point runs measured against `v0.4.x` will
exist, so it will no longer be free.

**Reason.** Two tests queried the page with a non-retrying call (`count()`, `isVisible()`)
immediately after a `click()`. On an implementation that navigates client-side the new page
has not rendered when `click()` returns, so both asked the previous page. In
`13-test-results-percentage.spec.ts` that made `openResultsPageFor` walk every link, find
nothing and throw — reporting a correct implementation as failing. In
`10-instructor-test-dates.spec.ts` it sat inside an `if`, so the block was skipped and the
test **passed while asserting nothing**, on one stack out of six, since `v0.2.0`.

Found by the reference-ladder gate (`pacer-experiments` ROADMAP step 3a): full-access Opus,
with the test in plain sight, could not make it green on `pacer-next`. Measured there:
`click()` returned after 88 ms, the page arrived after 931 ms, and the row was present all
along. This is the decoupling rule applied to *when* a test looks rather than *where* — see
`AGENTS.md`.

**Affected results: all six `spec-001` reference cells, re-run rather than re-graded**
(five green, one red, all recorded at `specs_commit 3cf1d36d`), plus
`pacer-experiments/results/baseline.jsonl`. No other measurement existed at the time of the
re-cut; the campaign had not started, which is exactly why the gate is placed before it.

The four `v0.4.x` specifications share one product minor version because they evolve the same
release of the production application: the version tracks the product, the `NNN` prefix tracks
the experiment's sequence.

## Rules for changing a tag

1. **Prefer never.** Once results have been measured against a tag, moving it invalidates
   them: the suite that graded them no longer exists at that name.
2. If a tag must be re-cut (a genuine defect in the suite — see AGENTS.md's decoupling rule
   for the class that forced it once already), then, in order:
   - preserve the current SHA under a descriptive backup tag (`pre-<reason>/<tag>`),
   - re-cut the tag,
   - **add a row to this file** naming the old SHA, the new SHA, the date and the reason,
   - and **re-run every affected result**. Re-grading is not sufficient: the acceptance suite
     is fed back to the agent during a run, so it steers the agent's trajectory and cost, not
     just its score. A cohort graded by the old suite cannot be pooled with one graded by the new.

### 2026-07-22 (second re-cut) — an exact Status text the specification excludes

| Tag | Old SHA | New SHA | Backup |
|---|---|---|---|
| `v0.4.2` | `29c6da7b` | `cb9f22e0` | `pre-passedfix/v0.4.2` |
| `v0.4.3` | `814f2e65` | `47076a8b` | `pre-passedfix/v0.4.3` |

**Reason.** `16-multi-run-enrollment.spec.ts` asserted
`getByText("Passed", { exact: true })` three times. No specification names the status
vocabulary at all, and spec 004 Requirement 3 explicitly carves the schedule-derived
Status out of what it guarantees: *"(The schedule-derived on-track Status may differ …
that is expected and is not part of this guarantee.)"* What the specification does
guarantee is each test's pass/fail by test number.

`pacer-fastapi` renders a pass that was late as `Passed (late)`. Its results were
correctly aggregated across two runs and shown with their scores — the requirement was
met — and the exact-text match reported it as a failure. Full-access Opus made six
verify calls and stopped at a fixed point (`no_progress`): with the test in plain sight
there was nothing in the implementation to fix. That is the signature the decoupling
rule names.

Replaced by a `passedRows()` helper matching the pass/fail part, tolerating the
schedule-derived decoration, and excluding a negated form explicitly.

**Verified before the tags were moved**, on the four already-archived spec-004 commits:
pacer-fastapi went 90/92 → 92/92 (twice), and pacer-go, pacer-django and
pacer-django-untyped stayed at exactly 92/92 rather than rising — the check that the
looser assertion had not been loosened into vacuity. Evidence in
`pacer-experiments/results/injections.jsonl`, injection `passedfix`.

**Affected results: all four spec-004 cells, re-run rather than re-graded.** Invariant 7
was applied without exception, deliberately: re-grading was considered for the three that
had passed — their feedback was provably identical under both suites — and rejected,
because an exception applied quietly is how an invariant stops being one.

**Still open, not fixed here:** the same file scopes with `page.locator("table").first()`,
a DOM-position selector the decoupling rule forbids. It resolves to the right table on
every stack measured so far, so it did not cause this failure. Fixing it properly means
giving spec 004 a control contract that names the table — a separate decision with its own
re-cut.

## Provenance

These specifications and suites were carried over from the archived first-generation
benchmark (`pacer-specs`, frozen 2026-07-21) with the reference-implementation coupling
removed throughout and the specifications renumbered without the retired gap. Tags here were
first cut in this repository and then re-pointed as recorded above, the last time on 2026-08-03.
Results measured in the archived
benchmark are **not comparable** with results measured here.
