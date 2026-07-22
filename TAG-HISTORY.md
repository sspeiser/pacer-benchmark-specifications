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
| `v0.2.0` (= `baseline`) | `000-v0.2.0-baseline` | 12 files | never |
| `v0.3.0` | `001-v0.3.0-test-results-percentage` | 13 files | never |
| `v0.4.0` | `002-v0.4.0-course-run-identity` | 14 files | never |
| `v0.4.1` | `003-v0.4.1-instructor-run-pages` | 15 files | never |
| `v0.4.2` | `004-v0.4.2-multi-run-enrollment` | 16 files | never |
| `v0.4.3` | `005-v0.4.3-enrollment-permissions` | 17 files | never |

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

## Provenance

These specifications and suites were carried over from the archived first-generation
benchmark (`pacer-specs`, frozen 2026-07-21) with the reference-implementation coupling
removed throughout and the specifications renumbered without the retired gap. Tags here were
cut once, in this repository, and have not been re-pointed. Results measured in the archived
benchmark are **not comparable** with results measured here.
