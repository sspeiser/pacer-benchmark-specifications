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

  // --- Cohorts fixtures, introduced starting with specs/002 (see its Status
  // section for the "spec-002 split" this is part of). People nobody else's
  // tests watch. ---

  /** Course instructor. Assign runs to her; she should see only her own. */
  iris: { email: "iris@test.local", password: "testpass" },

  /** A second course instructor — used as "the other instructor". */
  ivan: { email: "ivan@test.local", password: "testpass" },

  /**
   * Participant enrolled in TWO runs (the closed and open runs), with test 1
   * passed in one and test 2 in the other — her progress aggregates across
   * runs, and her "Course runs" count is 2.
   */
  nora: { email: "nora@test.local", password: "testpass" },

  /** Participant enrolled in the closed run with test 1 passed — used for the move test. */
  nick: { email: "nick@test.local", password: "testpass" },

  /** Participant enrolled in NO run yet — enrolled through the UI by tests. */
  pam: { email: "pam@test.local", password: "testpass" },

  /** Participant enrolled in NO run yet — enrolled into a Demo run by tests. */
  dana: { email: "dana@test.local", password: "testpass" },

  /**
   * Staff-role user who is ALSO a participant enrolled in the closed run.
   * Must never appear on a run's overview.
   */
  stan: { email: "stan@test.local", password: "testpass" },

  // --- Test-outcome fixture, introduced with specs/006. Nobody else watches him. ---

  /**
   * Participant, sprint pace, the finished (closed) run only — so every test is
   * past due. His six tests span every outcome state: test 1 attended+fail
   * (Failed), test 2 attended+scored-but-ungraded (awaiting), test 3 absent
   * (Overdue, never Failed), test 4 attended+pass (Passed), test 5
   * registered-nothing-recorded (awaiting), test 6 never-registered (Overdue).
   */
  oscar: { email: "oscar@test.local", password: "testpass" },

  // --- Registration-correction fixtures, introduced with specs/007. All are
  // participants in the finished (closed) run; the corrections happen on that
  // run's exam date (SPEC007_EXAM_DATE_INDEX in seed.py). Nobody else watches
  // them; the tests mutate their registrations. ---

  /** Walk-in candidate — not registered on the exam date; add for a chosen test. */
  wadd: { email: "wadd@test.local", password: "testpass" },
  /** Walk-in candidate — passed test 1, so next-not-yet-passed is test 2. */
  wnext: { email: "wnext@test.local", password: "testpass" },
  /** Walk-in candidate — add, then mark attended with no score. */
  wattend: { email: "wattend@test.local", password: "testpass" },
  /** Walk-in candidate — added registration must show in their own tests view. */
  wview: { email: "wview@test.local", password: "testpass" },
  /** Registered for the wrong test (test 4); passed test 1 → next is test 2. */
  wwrong: { email: "wwrong@test.local", password: "testpass" },
  /** Registered for test 3 with a recorded grade — a test change must keep it. */
  wkeep: { email: "wkeep@test.local", password: "testpass" },
  /** Registered for test 4 — adding them again for test 4 is refused as a duplicate. */
  wdup: { email: "wdup@test.local", password: "testpass" },

  // --- Run-overview-metrics fixtures, introduced with specs/008. The only
  // participants in the dedicated "Metrics Cohort" run, so its next-test summary
  // is fully controlled. Nobody else watches them. ---

  /** Passed T1 & T2, failed T3 twice → next T3, test failures 2, open failures 2. */
  mtwofail: { email: "mtwofail@test.local", password: "testpass" },
  /** Failed T1, passed T1, failed T2 → next T2, test failures 2, open failures 1. */
  mpastfail: { email: "mpastfail@test.local", password: "testpass" },
  /** Absent for T1 (a no-show) → counts as neither a failure nor an open failure. */
  mnoshow: { email: "mnoshow@test.local", password: "testpass" },
  /** Attended T1 in the past and registered for a future date. */
  mahead: { email: "mahead@test.local", password: "testpass" },
  /** Passed T1 & T2, never attempted T3 → next T3, a first try. */
  mfirsttry: { email: "mfirsttry@test.local", password: "testpass" },

  // --- Student-detail fixture, introduced with specs/009. Enrolled in two runs,
  // with a finished + an in-progress unit and a full test history. Nobody watches. ---

  /** Two runs; unit 1 finished, unit 2 in progress; T1 pass 85%, T2 fail, T3 no-show, T4 awaiting. */
  olive: { email: "olive@test.local", password: "testpass" },
} as const;

/** The dedicated run whose overview specs/008 asserts on (matches seed.py). */
export const METRICS_RUN_TITLE = "Metrics Cohort";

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
