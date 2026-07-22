/** Centralised test credentials. Mirror of what seed.py creates. */
export const USERS = {
  /** Course instructor — can see all participants, approve requests, etc. */
  instructor: { email: "instructor@test.local", password: "testpass" },

  /** Enrolled, normal pace, both runs (seq 1 + 2), units 1–4 done, has consent. */
  alice: { email: "alice@test.local", password: "testpass" },

  /** Enrolled, sprint pace, the open run only, no unit progress, has consent. */
  bob: { email: "bob@test.local", password: "testpass" },

  /**
   * Enrolled, normal pace, both runs — all 24 units done with all goals,
   * passed all 6 tests → guaranteed GREEN status in instructor overview.
   */
  carol: { email: "carol@test.local", password: "testpass" },

  /** NOT enrolled — submitted access request. Has consent. Use for access-request tests. */
  dave: { email: "dave@test.local", password: "testpass" },

  /** NOT enrolled — submitted access request (second one, to test rejection). Has consent. */
  eve: { email: "eve@test.local", password: "testpass" },

  /** Enrolled, normal pace, run2 only — but has NO privacy consent record yet. */
  frank: { email: "frank@test.local", password: "testpass" },

  /**
   * Enrolled, sprint pace, the future run only, no unit progress, has
   * consent. Unlike bob, none of her unit due dates are in the past yet —
   * use her for "fresh state" unit-progression tests instead of bob, so they
   * don't conflict with tests that need bob's units overdue.
   */
  grace: { email: "grace@test.local", password: "testpass" },
} as const;

export const COURSE_SLUG = "java-programmierung";
export const COURSE_TITLE = "Java Programmierung";

// Course-run titles come from the seeder, not from this file.
//
// The runs are dated relative to today (one finished, one underway with every
// test date behind it, one not yet started), so their titles move with the
// calendar. Recomputing that rule here in TypeScript would be a second
// implementation of it, free to disagree with the Python one at a month
// boundary — so the seeder publishes what it actually created and we read it.
//
// runs.generated.json is written by playwright/scripts/seed.py. If this import
// fails, the database has not been seeded: seed it before running the suite.
import runs from "./runs.generated.json";

/** Not yet started: open enrollment, test dates still in the future. */
export const FUTURE_RUN_TITLE = runs.future.title;
/** Underway: open enrollment, every test date already in the past. */
export const OPEN_RUN_TITLE = runs.open.title;
/** Finished: enrollment closed. */
export const CLOSED_RUN_TITLE = runs.closed.title;
