# pacer-specifications

Spec-as-code for **Pacer**, a course-pacing tool: students enroll in course runs, work through units and required tests at a chosen pace, and instructors track their progress.

This repository defines what Pacer *does*. It contains no implementation code, and it names no particular technology stack. What it holds is:

- **`specs/`** — an append-only history of the product's evolution, one directory per change.
- **`playwright/`** — an end-to-end test suite that is the *executable* definition of current behaviour.

Together they are the single source of truth for evolving a Pacer implementation forward from its baseline. Any implementation, in any language, that passes the suite is a valid Pacer.

## How it fits together

```
specs/000-v0.2.0-baseline/     what the product was at v0.2.0  (+ schema.sql)
specs/001-v0.3.0-.../          one change, described as behaviour
specs/002-v0.3.1-.../          the next
        │
        └──> playwright/tests/   always reflects the LATEST state, not the history
```

A spec says *what should be true*. The Playwright suite proves it. Git tags mark the states where both agree and everything passes — `v0.2.0` (aliased `baseline`), `v0.3.0`, and so on.

To find out what the product did at some past version, check out that tag. To find out *why* something changed, read the spec that changed it. The rule is that a spec is superseded, not edited; during the benchmark campaign (2026-07-22 to 2026-08-03) specs 002–009 and their suites were nonetheless revised in place and their tags re-pointed, and `TAG-HISTORY.md` records every such re-cut with its reason.

## Using this repository

### To evolve an implementation

1. Read the spec for the version you're targeting (`specs/NNN-.../spec.md`).
2. Implement the described behaviour, idiomatically for your stack. The spec constrains *behaviour*; how you build it is yours to decide.
3. Run the suite. It is the contract — if it fails, fix the implementation, not the test.

An agent doing this should read [`AGENTS.md`](AGENTS.md) first.

### To run the test suite

Three steps, in this order, always:

1. **Create the database at the *baseline* (`v0.2.0`) schema.** Not your current schema — the baseline one. However your stack does that: run your migrations up to the last one that existed at baseline, or apply `specs/000-v0.2.0-baseline/schema.sql` directly.
2. **Seed.** The loader writes the fixtures in the baseline shape and refuses a database that has already moved past it.
3. **Migrate up to your current version, using your own migration mechanism.** This is the step being tested.

```bash
cd playwright
npm ci

# 2. Load the fixtures. --password-hash must match what your login flow verifies.
uv run scripts/seed.py --db /path/to/your/app.db --password-hash bcrypt

# Start your application (against that database), then:
BASE_URL=http://localhost:8000 npx playwright test
```

**Use a throwaway database.** The loader deletes rows as well as inserting them (test registrations, progress, consents, a course run's test dates) so that re-seeding is idempotent. Never point it at data you care about.

Why the order matters: seeding *after* your migrations would hand the migration its own output as its input, and a migration that never ran at all would look identical to one that ran correctly. Seeding before it is the only way the migration is exercised against pre-existing data — which is the only way it will ever be used for real.

Supported `--password-hash` values are `bcrypt` and `pbkdf2_sha256`. If your implementation uses neither, add a hashing function to `seed.py` — that is the only dimension along which the loader is allowed to vary per implementation.

**Note**: the seeder writes `playwright/fixtures/runs.generated.json`, which the tests read. Course runs are dated relative to the day you seed (one finished, one underway, one not yet started), so the suite must be run against a database seeded by *this* checkout. Seed before you test; don't reuse a stale database.

### To start a new implementation from scratch

Build until the suite passes at the `v0.2.0` tag, then follow the specs forward from `001`. Two things make this tractable:

- The `v0.2.0` suite is a complete behavioural description of the baseline — 61 tests across the twelve areas of the product.
- `specs/000-v0.2.0-baseline/schema.sql` gives you the database schema the fixtures are loaded into.

That schema is a **seeding contract, not a design**. It is the one place this repository constrains storage, and it exists for a single reason: the fixture loader writes test data straight into the database rather than through your application, so the two have to agree on table and column names. Beyond the baseline nothing is pinned — later specs change *what the product does with* the data, and you model that however you see fit.

One rule follows from this, and it is worth internalising: **seed first, migrate second.** Fixtures are always written in the baseline shape, and your migration carries them forward. That is the only way a migration gets tested the way it will actually be used — against data that already exists. The loader refuses to seed a database that has already moved past the baseline shape rather than quietly adapting to it.

### To write a new spec

See [`AGENTS.md`](AGENTS.md) for the required format, the tagging rules, and the one distinction that matters most:

> ✅ "Test scores are shown as a percentage."
> ❌ "Rename the `points` column to `percentage`."

The second sentence is an implementation talking. Write what a user can observe; let the implementation decide how.
