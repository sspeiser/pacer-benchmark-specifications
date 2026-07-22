# Test Results: Points → Percentage

## Status

**Ratified — `v0.3.0`.**

## Motivation

Test scores were recorded as a bare integer ("points") with no stored notion of what scale they were out of. The actual scale was tribal knowledge: tests 1, 2, 4, and 5 were graded out of 60 points; tests 3 and 6 out of 30. Scores were therefore incomparable across tests without external knowledge, and nothing could express or validate "this is a score" independent of a particular test's arbitrary maximum.

## Goal

Every test result is stored and displayed as a percentage (0-100), independent of which test it belongs to. Whoever records a result enters a percentage directly — there is no longer a per-test scale to look up or remember.

## Functional Requirements

1. The test-result score is a percentage in the range 0-100 (may be fractional, e.g. `71.67`), replacing the previous unscaled points value.

2. **One-time historical migration**: every existing test result's points value is converted by dividing by the scale for its test's sequence number, then multiplying by 100:

   | Test number | Divisor | Example: points → percentage |
   |---|---|---|
   | 1 | 60 | 45 → `45 / 60 * 100` = `75.0` |
   | 2 | 60 | 45 → `75.0` |
   | 3 | 30 | 24 → `24 / 30 * 100` = `80.0` |
   | 4 | 60 | 45 → `75.0` |
   | 5 | 60 | 45 → `75.0` |
   | 6 | 30 | 24 → `80.0` |

   "Test number" means the test's position within its course (the first test defined for a course is test 1, the second is test 2, and so on) — whatever field the implementation already uses to label tests sequentially. It is not an attribute of the result itself; it is reached via the result's registration → test relationship.

3. A test result with no recorded score (null / not yet graded) stays null. The migration does not invent a value.

4. A test result whose test number falls outside 1-6 has no known scale, so the migration leaves it **unconverted** rather than guessing, and surfaces it clearly (e.g. a printed warning naming the affected rows) for review by hand.

   The same applies to a result that converts to a value outside 0-100: it means the score was never on the scale it claims, which is a genuine data-quality problem. **Do not clamp it.** Clamping silently destroys the evidence that something is wrong. Apply the formula as written, store what comes out, and surface it.

5. Results recorded *after* the migration are entered and stored directly as a 0-100 percentage. No divisor lookup applies to them; the conversion in Requirement 2 is strictly for rows that already existed.

6. Any UI for entering a score rejects values outside 0-100 rather than silently accepting them, and tells the person why their input wasn't saved.

7. Anywhere a score was previously displayed as "N pts", it now displays as "N%".

8. **The migration applies automatically** — either as part of the implementation's standard migration command, *or* on normal application startup. Either convention is acceptable; this spec deliberately does not mandate a mechanism. It must:
   - be safe against a database that already holds test results in the old shape. **This is the normal case, not an edge case** — a migration that only works against an empty database does not satisfy this spec.
   - be idempotent (safe to run, or auto-run, more than once).

## Acceptance Criteria

- After migration, a result that was 45 points on test 1 (divisor 60) reads as `75.0`.
- After migration, a result that was 24 points on test 3 (divisor 30) reads as `80.0`.
- A result with no score before migration still has no score after.
- Recording a new score of `92.5` after migration stores exactly `92.5`, not a divisor-adjusted value.
- Entering `150` (or anything outside 0-100) is rejected with a visible message, and the stored score is unchanged.
- Every place that showed "`<points>` pts" now shows "`<percentage>`%".
- Data exports that included the raw points field now carry the percentage under a name that reflects the new semantics (not still "points").
- **The migration is tested against pre-existing data.** Seed a result with a known points value on a mapped test number, apply the migration, then verify — through the application's own UI or export, never by inspecting the database directly — that the percentage matches the formula exactly. An implementation that only produces correct output for freshly-seeded percentage data has not demonstrated anything: its migration may never have run at all. See `playwright/tests/13-test-results-percentage.spec.ts`.

## Tests

The Playwright suite is the executable half of this specification. This change adds `playwright/tests/13-test-results-percentage.spec.ts`, asserting every requirement above:

| Test | Covers |
|---|---|
| Historical scores convert on each test's own scale, not one shared scale | Requirement 2 — **both** divisors (45/60 → 75%, 24/30 → 80%). Converting every test by a single divisor of 60 reads test 3 as 40% and fails here. |
| Scores are displayed as a percentage, not as points | Requirement 7 |
| A score with nothing recorded stays unrecorded | Requirement 3 |
| A score that was never on its test's scale is surfaced, not quietly clamped | Requirement 4 |
| The migrated score is what the instructor sees on the record-results page | Requirement 2, through the application's own UI rather than the database |
| An export that carried the score now carries it as a percentage | The export acceptance criterion. Best-effort: an export with no score column has nothing to convert. |
| A newly recorded score is stored exactly as entered, with no divisor applied | Requirement 5 — 92.5 comes back as 92.5 |
| A score outside 0-100 is rejected, and the score already stored is left alone | Requirement 6 — including the part that is easy to get wrong: a rejection that also wipes the previous value is not a rejection, it is data loss |

The tests are independent of one another: each sets up whatever state it needs and asserts one thing, so a requirement that is not met is reported on its own rather than hiding the others.

No pre-existing test changed. The suite had never asserted on the score at all — not its value, not its "pts" label, not the input — so there was nothing to rewrite, only something to cover for the first time.

### Fixtures this adds

Two rows, on test dates nothing else reads:

- **A deliberately corrupt score** — `frank`, 100 points on a test graded out of 60. That score is impossible, and that is the point of it: it is evidence of a value that was never on the scale it claims. Every other fixture is realistic; this one is corrupt *on purpose*, which is the distinction that matters. Fixtures that are all impossible test nothing, and fixtures with no impossible row cannot test what happens when reality is.
- **An ungraded result** — `alice`, registered and attended, no score recorded. Ungraded is a normal state and must survive as one.


## Known Limitations

- **Rounding for display is not pinned down.** `71.666…` may be shown as `71.67` or as `72`; the suite asserts neither. See Non-Goals.

## Control contract

This spec changes how a score is *stored and displayed*, not how the instructor reaches the
record-results page or the CSV export. Those two controls keep the baseline's contract
(`specs/000-v0.2.0-baseline/spec.md`, "Control contract"): a link **or** button whose
accessible name is **Record results** / **Export CSV**. The suite locates them by that name
across both roles and never by their URL — an implementation is free to route them wherever
it likes.

## Non-Goals

- **Not deciding whether the percentage rounds for display** (`71.666…` → `71.67` vs `72`). No particular display precision is mandated.
- **Not addressing how instructors are told about the scale change** (UI copy, changelog, one-time notice) — a product decision, out of scope for a behaviour spec.
