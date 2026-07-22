# Provenance / status — NOT part of the implementable spec

Kept out of `spec.md` so it is never fed to an agent under test as task
instructions (the experiment's prompt-leak guard refuses meta like this).

## Status

**Not yet validated in this benchmark.** No implementation has been confirmed to pass
`14-course-run-identity.spec.ts` in full here. The tag `v0.4.0` marks where implementation
should aim; move that tag rather than adding a new one once a build is confirmed to pass.
Validating this — and every other specification in this repository — is the job of the
full-access reference build and the cross-stack pilot described in `pacer-experiments`'
roadmap, which must both be green before any model matrix is launched.

## The four-specification split

The cohorts work is deliberately **four sequential specifications** rather than one large
document, because a single 488-line pass proved too big to implement reliably:

1. **`002-v0.4.0-course-run-identity`** (this spec) — a course run gets identity
   attributes, a status, and ordinary CRUD pages.
2. [`003-v0.4.1-instructor-run-pages`](../003-v0.4.1-instructor-run-pages/spec.md) —
   instructor-scoped navigation and the run's own overview.
3. [`004-v0.4.2-multi-run-enrollment`](../004-v0.4.2-multi-run-enrollment/spec.md) —
   multi-run enrollment, cross-run progress, and moving participants.
4. [`005-v0.4.3-enrollment-permissions`](../005-v0.4.3-enrollment-permissions/spec.md) —
   locking down who may change an enrollment.

Each is independently satisfiable and independently tag-able; implement and verify them in
order. Requirement numbers are local to each specification.

The four share one product minor version (`v0.4.x`) because they evolve the same release of
the production application: the version reflects the product, not the experiment.

## Relationship to the archived first-generation benchmark

These specifications and their acceptance suites were carried over from the archived
first-generation repositories, with two deliberate changes: the coupling to the reference
implementation's markup was removed throughout (controls are matched by
specification-mandated accessible name across link-or-button, never by element type or URL),
and the specifications were renumbered without the retired gap. Results measured in the
archived benchmark are **not comparable** with results measured here — different suite,
different pipeline.
