#!/usr/bin/env -S uv run
# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "bcrypt",
#   "pyyaml",
# ]
# ///
"""
Fixture loader
==============
Creates the deterministic test data the Playwright suite asserts against, in
any Pacer SQLite database.

This script is technology-agnostic: it talks to the database, never to the
application. It takes exactly two things it cannot infer:

  --db             where the SQLite file lives (an implementation detail of
                   whatever you are seeding — this script has no opinion)
  --password-hash  which algorithm to hash the fixture users' passwords with,
                   so the implementation's own login flow can verify them

Everything else is fixed by the fixtures themselves.

Usage
-----
  seed.py --db /path/to/app.db --password-hash bcrypt
  seed.py --db /path/to/app.db --password-hash pbkdf2_sha256

Every fixture user's password is 'testpass' (see playwright/fixtures/users.ts).

Choosing --password-hash
------------------------
Pick the algorithm your implementation's password verification already
understands. Two are supported, covering the common cases:

  bcrypt          cost 12. The default choice for most stacks.
  pbkdf2_sha256   870,000 iterations, in the '$'-delimited encoding used by
                  frameworks that ship PBKDF2 password hashing out of the box
                  (notably Python web frameworks).

If your implementation uses neither, add a make_*() function below and a
choice to --password-hash. That is the *only* dimension along which this
script is allowed to vary per implementation; if you find yourself wanting to
branch on anything else, the divergence belongs in the implementation, not
here.

Schema
------
The fixtures are written straight into the tables defined by
specs/000-v0.2.0-baseline/schema.sql. The target database must be in that
(baseline) shape — see assert_baseline_schema() for why this is checked rather
than adapted to.

Requirements
------------
  bcrypt (only when --password-hash bcrypt), pyyaml. PBKDF2 uses stdlib hashlib.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import secrets
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

YAML_PATH = Path(__file__).parent.parent / "fixtures" / "java-programming.yaml"
RUNS_MANIFEST_PATH = Path(__file__).parent.parent / "fixtures" / "runs.generated.json"
PASSWORD = "testpass"


# ---------------------------------------------------------------------------
# Course-run schedule — relative to today, never absolute
#
# The suite asserts on *temporal* facts: one run is over, one is underway with
# every test date behind it, one has not started and still accepts test
# registrations. Those are relationships to "now", so they have to be seeded
# relative to now.
#
# They used to be hardcoded calendar dates (Fall 2025 / Spring 2026 / Fall 2026,
# with the future run's test dates on 15 and 29 August 2026). That is a fuse. On
# 30 August 2026 the "future" run silently becomes the past, registration
# deadlines lapse, and a dozen tests begin failing for no reason but the
# calendar — against every implementation at once, looking exactly like a real
# regression. Nobody would have been touching this code that week.
#
# The offsets below reproduce the previous fixtures exactly as they stood on
# 2026-07-13, so no assertion changes meaning; they are simply expressed as
# distances from today instead of points in a specific year.
# ---------------------------------------------------------------------------

RUN_OFFSETS = {
    # key       start (days from today)   end (days from today)   enrollment_open   test-date weeks
    "closed": {"start": -375, "end": -190, "enrollment_open": 0, "weeks": [3, 5, 9, 11, 13, 14]},
    "open":   {"start": -193, "end": +171, "enrollment_open": 1, "weeks": [3, 5, 9, 11, 13, 14]},
    "future": {"start":  +19, "end": +171, "enrollment_open": 1, "weeks": [3, 5]},
}


def _season(d: "datetime.date") -> str:
    return "Spring" if d.month <= 6 else "Fall"


def run_schedule(today: "datetime.date | None" = None) -> dict[str, dict]:
    """
    The three course runs, dated from today and titled after the season they
    start in. The ~6-month spacing guarantees the three titles are always
    distinct, so they remain usable as the natural key the fixtures and the
    tests agree on.
    """
    today = today or datetime.now(timezone.utc).date()
    schedule = {}
    for key, off in RUN_OFFSETS.items():
        start = today + timedelta(days=off["start"])
        end = today + timedelta(days=off["end"])
        schedule[key] = {
            "title": f"{_season(start)} {start.year}",
            "start": start.isoformat(),
            "end": end.isoformat(),
            "enrollment_open": off["enrollment_open"],
            "weeks": off["weeks"],
        }
    titles = [r["title"] for r in schedule.values()]
    if len(set(titles)) != len(titles):
        raise RuntimeError(f"course-run titles collided: {titles} — the offsets in RUN_OFFSETS must stay ~6 months apart")
    return schedule


def write_runs_manifest(schedule: dict[str, dict]) -> None:
    """
    Publish what was actually seeded, for the Playwright fixtures to read.

    The tests need to know which run is which by title, and the titles now move
    with the calendar. Deriving them a second time in TypeScript would be two
    implementations of one rule, free to disagree at a month boundary — so the
    seeder, which is the thing that actually created the rows, states what it
    did and the tests read it. One source of truth.
    """
    RUNS_MANIFEST_PATH.write_text(json.dumps(
        {"seeded_on": datetime.now(timezone.utc).date().isoformat(), **schedule},
        indent=2,
    ) + "\n")

# The scale each test is graded on: tests 1, 2, 4 and 5 are out of 60 points,
# tests 3 and 6 out of 30. Nothing in the schema records this — a points value
# carries no notion of what it was out of. That is not an oversight in the
# fixtures, it is the actual state of the world at v0.2.0, and it is precisely
# what makes a bare points value uninterpretable.
TEST_MAX_POINTS = {1: 60, 2: 60, 3: 30, 4: 60, 5: 60, 6: 30}

# Carol's recorded points, each on its own test's scale. Every value is a score
# that could really have been awarded: within its test's maximum, comfortably
# passing, and distinct from the others. The six span both scales, so anything
# derived from them can be checked against a known expected value in each
# bucket rather than only in the 60-point one.
#
#   test 1: 45/60      test 3: 24/30      test 5: 57/60
#   test 2: 51/60      test 4: 42/60      test 6: 27/30
CAROL_TEST_POINTS = {1: 45, 2: 51, 3: 24, 4: 42, 5: 57, 6: 27}


# ---------------------------------------------------------------------------
# Password hashing
# ---------------------------------------------------------------------------

def make_pbkdf2_sha256(password: str) -> str:
    """PBKDF2-SHA256, in the '$'-delimited algorithm$iterations$salt$hash encoding."""
    iterations = 870000
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), iterations)
    h = base64.b64encode(dk).decode()
    return f"pbkdf2_sha256${iterations}${salt}${h}"


def make_bcrypt(password: str) -> str:
    try:
        import bcrypt  # type: ignore[import]
    except ImportError:
        sys.exit("--password-hash bcrypt needs the bcrypt package. Run: pip install bcrypt")
    hashed: bytes = bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=12))
    return hashed.decode()


PASSWORD_HASHES = {
    "bcrypt": make_bcrypt,
    "pbkdf2_sha256": make_pbkdf2_sha256,
}


def make_password(password: str, algorithm: str) -> str:
    return PASSWORD_HASHES[algorithm](password)


# ---------------------------------------------------------------------------
# YAML loading
# ---------------------------------------------------------------------------

def load_course_yaml() -> dict:
    try:
        import yaml  # type: ignore[import]
    except ImportError:
        sys.exit("pyyaml package required. Run: pip install pyyaml")
    with open(YAML_PATH) as f:
        return yaml.safe_load(f)


# ---------------------------------------------------------------------------
# Seed
# ---------------------------------------------------------------------------

def seed(db_path: str, password_hash: str) -> None:
    db = sqlite3.connect(db_path)
    db.execute("PRAGMA foreign_keys = ON")
    db.row_factory = sqlite3.Row

    print(f"Seeding {db_path} (password-hash={password_hash}) ...")

    assert_baseline_schema(db)

    data = load_course_yaml()
    course_data = data["course"]
    units_data = data.get("units", [])
    tests_data = data.get("tests", [])

    schedule = run_schedule()
    print("Course runs (dated relative to today):")
    for key, run in schedule.items():
        print(f"  {key:7s} {run['title']:12s} {run['start']} -> {run['end']}")

    with db:
        _seed_course(db, course_data, units_data, tests_data)
        _seed_course_runs(db, schedule)
        _seed_test_dates(db, schedule)
        _seed_users(db, password_hash)
        _reset_test_state(db, schedule)   # wipe test-modified state before re-seeding
        _seed_test_dates(db, schedule)    # _reset_test_state wipes the future run's dates; re-add them
        _seed_enrollments(db, schedule)
        _seed_progress(db)
        _seed_carol_test_results(db, schedule)
        _seed_edge_case_results(db, schedule)
        _seed_access_requests(db)
        _seed_consent(db)
        _reset_cohorts_state(db, schedule)  # wipe cohort/test-created state first
        _seed_cohorts(db, schedule)
        _seed_test_outcome_fixtures(db, schedule)  # spec 006 — oscar's outcome states
        _seed_registration_correction_fixtures(db, schedule)  # spec 007 — corrections
        _seed_run_overview_metrics_fixtures(db, schedule)  # spec 008 — run metrics
        _seed_student_detail_fixtures(db, schedule)  # spec 009 — student detail

    write_runs_manifest(schedule)
    db.close()
    print(f"Done. Wrote {RUNS_MANIFEST_PATH.name} for the Playwright fixtures.")


def _get_id(db: sqlite3.Connection, table: str, **where: object) -> int:
    col, val = next(iter(where.items()))
    row = db.execute(f"SELECT id FROM {table} WHERE {col} = ?", (val,)).fetchone()
    if row is None:
        raise RuntimeError(f"Row not found in {table} where {col}={val!r}")
    return int(row["id"])


def assert_baseline_schema(db: sqlite3.Connection) -> None:
    """
    Refuse to seed anything but a v0.2.0-shaped database.

    Fixtures are always the *baseline* state of the world. A spec that changes
    what is stored (specs/001-v0.3.0-test-results-percentage is the first) is
    satisfied by the implementation migrating this data forward — so the
    correct order is always: create the baseline schema, seed it, then let the
    implementation's own migration carry it to wherever the spec requires. Seed
    first, migrate second, never the reverse.

    This function exists because an earlier version did the reverse: it
    inspected the database and wrote whichever score column it happened to
    find ('points' or 'percentage'). That makes the fixtures agree with
    whatever the implementation built, which is precisely backwards — it
    silently manufactures a passing migration test for an implementation whose
    migration never ran, because the data was handed to it already converted.
    Fixtures must never adapt to the code under test. If the schema is not
    baseline, that is a fact worth stopping over.
    """
    cols = {row["name"] for row in db.execute("PRAGMA table_info(test_results)")}
    if not cols:
        sys.exit(
            "test_results table does not exist. Create the baseline schema first "
            "(specs/000-v0.2.0-baseline/schema.sql), then seed."
        )
    if "points" not in cols:
        sys.exit(
            "test_results has no 'points' column, so this database is not in the "
            "v0.2.0 baseline shape — it looks like it has already been migrated "
            f"past baseline (columns found: {', '.join(sorted(cols))}).\n\n"
            "Fixtures are always seeded in the baseline shape and then migrated "
            "forward by the implementation, never the other way round. Recreate "
            "the database at the baseline schema, seed it, and apply the "
            "implementation's migration afterwards."
        )


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _seed_course(db: sqlite3.Connection, course: dict, units: list, tests: list) -> None:
    now = _now()
    # Upsert course — created_at/updated_at are NOT NULL in the baseline schema
    db.execute(
        """INSERT INTO courses (title, slug, description, sprint_course_runs, normal_course_runs, marathon_course_runs, created_at, updated_at)
           VALUES (?, ?, ?, 1, 2, 3, ?, ?)
           ON CONFLICT(slug) DO UPDATE SET title=excluded.title, updated_at=excluded.updated_at""",
        (course["title"], course["slug"], course.get("description", ""), now, now),
    )
    course_id = _get_id(db, "courses", slug=course["slug"])

    # Units
    for unit in units:
        db.execute(
            """INSERT INTO units (course_id, running_number, title, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(course_id, running_number) DO UPDATE SET title=excluded.title, updated_at=excluded.updated_at""",
            (course_id, unit["running_number"], unit["title"], now, now),
        )
        unit_id = db.execute(
            "SELECT id FROM units WHERE course_id=? AND running_number=?",
            (course_id, unit["running_number"]),
        ).fetchone()["id"]

        # Delete progress referencing old goals first (prevents FK violation on re-insert)
        db.execute(
            "DELETE FROM learning_goal_progress WHERE learning_goal_id IN "
            "(SELECT id FROM learning_goals WHERE unit_id=?)",
            (unit_id,),
        )
        db.execute("DELETE FROM learning_goals WHERE unit_id=?", (unit_id,))
        for goal in unit.get("learning_goals", []):
            db.execute(
                "INSERT INTO learning_goals (unit_id, description, display_order) VALUES (?,?,?)",
                (unit_id, goal["description"], goal.get("display_order", 0)),
            )

        db.execute("DELETE FROM materials WHERE unit_id=?", (unit_id,))
        for mat in unit.get("materials", []):
            db.execute(
                """INSERT INTO materials (unit_id, title, link, category, material_type, skill_level, display_order)
                   VALUES (?,?,?,?,?,?,?)""",
                (
                    unit_id,
                    mat["title"],
                    mat.get("link", ""),
                    mat.get("category", "REQUIRED").upper(),
                    mat.get("material_type", "OTHER").upper(),
                    mat.get("skill_level", "BASIC").upper(),
                    mat.get("display_order", 0),
                ),
            )

    # Tests
    for t in tests:
        after_unit_id = db.execute(
            "SELECT id FROM units WHERE course_id=? AND running_number=?",
            (course_id, t["after_unit_number"]),
        ).fetchone()["id"]
        db.execute(
            """INSERT INTO tests (course_id, running_number, title, description, after_unit_id)
               VALUES (?,?,?,?,?)
               ON CONFLICT(course_id, running_number) DO UPDATE SET
                 title=excluded.title, after_unit_id=excluded.after_unit_id""",
            (course_id, t["running_number"], t.get("title", f"Test {t['running_number']}"), t.get("description", ""), after_unit_id),
        )


def _seed_course_runs(db: sqlite3.Connection, schedule: dict) -> None:
    course_id = _get_id(db, "courses", slug="java-programmierung")
    for run in schedule.values():
        existing = db.execute(
            "SELECT id FROM course_runs WHERE course_id=? AND title=?", (course_id, run["title"])
        ).fetchone()
        if existing is None:
            db.execute(
                """INSERT INTO course_runs (course_id, title, start_date, end_date, weeks, excluded_weeks, test_date_count, enrollment_open)
                   VALUES (?,?,?,?,15,'[]',6,?)""",
                (course_id, run["title"], run["start"], run["end"], run["enrollment_open"]),
            )
        else:
            # Re-seeding a database that was seeded on an earlier day: the dates
            # have shifted, so refresh them rather than leaving stale ones behind.
            db.execute(
                "UPDATE course_runs SET start_date=?, end_date=?, enrollment_open=? WHERE id=?",
                (run["start"], run["end"], run["enrollment_open"], existing["id"]),
            )


def _seed_test_dates(db: sqlite3.Connection, schedule: dict) -> None:
    course_id = _get_id(db, "courses", slug="java-programmierung")
    for run in schedule.values():
        run_title, run_start_str, week_nums = run["title"], run["start"], run["weeks"]
        run_row = db.execute(
            "SELECT id FROM course_runs WHERE course_id=? AND title=?", (course_id, run_title)
        ).fetchone()
        if run_row is None:
            continue
        run_id = run_row["id"]
        # Skip if already has dates
        if db.execute("SELECT COUNT(*) FROM test_dates WHERE course_run_id=?", (run_id,)).fetchone()[0] > 0:
            continue
        run_start = datetime.fromisoformat(run_start_str).replace(tzinfo=timezone.utc)
        for week_num in week_nums:
            scheduled = run_start + timedelta(weeks=week_num - 1, days=4, hours=14)
            deadline = scheduled - timedelta(days=1)
            db.execute(
                "INSERT INTO test_dates (course_run_id, scheduled_at, registration_deadline) VALUES (?,?,?)",
                (run_id, scheduled.isoformat(), deadline.isoformat()),
            )


def _upsert_user(db: sqlite3.Connection, email: str, password_hash: str, is_staff: int = 0) -> int:
    username = email.split("@")[0]
    pw = make_password(PASSWORD, password_hash)
    existing = db.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
    if existing:
        db.execute(
            "UPDATE users SET password=?, is_staff=?, username=? WHERE email=?",
            (pw, is_staff, username, email),
        )
        return int(existing["id"])
    db.execute(
        """INSERT INTO users (email, username, password, first_name, last_name, is_staff, is_superuser, is_active, date_joined)
           VALUES (?,?,?,'','',?,0,1,CURRENT_TIMESTAMP)""",
        (email, username, pw, is_staff),
    )
    return _get_id(db, "users", email=email)


def _seed_users(db: sqlite3.Connection, password_hash: str) -> None:
    _upsert_user(db, "instructor@test.local", password_hash, is_staff=1)
    for email in [
        "alice@test.local",
        "bob@test.local",
        "carol@test.local",
        "dave@test.local",
        "eve@test.local",
        "frank@test.local",
        "grace@test.local",
    ]:
        _upsert_user(db, email, password_hash)

    # Cohorts fixture people (specs/002). Nobody the pre-existing suite watches.
    # iris and ivan are two distinct course instructors; nora/nick/pam/dana are
    # participants; stan is a staff-role user who is also a participant.
    for email in [
        "iris@test.local",
        "ivan@test.local",
        "nora@test.local",
        "nick@test.local",
        "pam@test.local",
        "dana@test.local",
    ]:
        _upsert_user(db, email, password_hash)
    _upsert_user(db, "stan@test.local", password_hash, is_staff=1)

    # spec 006 (test outcome states). oscar — a participant nobody else watches.
    _upsert_user(db, "oscar@test.local", password_hash)

    # spec 007 (registration corrections). People nobody else's tests watch.
    for email in SPEC007_EMAILS:
        _upsert_user(db, email, password_hash)

    # spec 008 (run-overview metrics). A cohort nobody else's tests watch.
    for email in SPEC008_EMAILS:
        _upsert_user(db, email, password_hash)

    # spec 009 (student detail). One participant nobody else's tests watch.
    for email in SPEC009_EMAILS:
        _upsert_user(db, email, password_hash)


def _reset_test_state(db: sqlite3.Connection, schedule: dict) -> None:
    """Delete test-user-specific rows that e2e tests write so re-seeding is idempotent."""
    course_row = db.execute("SELECT id FROM courses WHERE slug='java-programmierung'").fetchone()
    if course_row is None:
        return
    course_id = course_row["id"]

    test_emails = [
        "instructor@test.local", "alice@test.local", "bob@test.local",
        "carol@test.local", "dave@test.local", "eve@test.local", "frank@test.local",
        "grace@test.local",
    ]
    ids: list[int] = []
    for e in test_emails:
        row = db.execute("SELECT id FROM users WHERE email=?", (e,)).fetchone()
        if row:
            ids.append(row["id"])
    if not ids:
        return

    ph = ",".join("?" * len(ids))

    # Reset privacy consents — tests may write frank's consent; re-seed sets only the correct ones
    db.execute(f"DELETE FROM privacy_consents WHERE user_id IN ({ph})", ids)

    # Reset access requests — approval/rejection deletes the row; re-seed re-inserts for dave & eve
    db.execute(
        f"DELETE FROM course_access_requests WHERE user_id IN ({ph}) AND course_id=?",
        [*ids, course_id],
    )

    # Dave may have been enrolled by instructor-approve test; remove so he starts unenrolled again
    dave = db.execute("SELECT id FROM users WHERE email='dave@test.local'").fetchone()
    if dave:
        db.execute("DELETE FROM course_run_enrollments WHERE user_id=?", (dave["id"],))
        db.execute("DELETE FROM course_users WHERE user_id=? AND course_id=?", (dave["id"], course_id))

    # Bob's unit/goal progress accumulates during units/learning-goals tests; reset to blank slate
    bob = db.execute("SELECT id FROM users WHERE email='bob@test.local'").fetchone()
    if bob:
        db.execute("DELETE FROM unit_progress WHERE user_id=?", (bob["id"],))
        db.execute("DELETE FROM learning_goal_progress WHERE user_id=?", (bob["id"],))
        # Bob may have enrolled in the future run (course-runs tests) or registered for tests
        db.execute("DELETE FROM test_registrations WHERE user_id=?", (bob["id"],))
        future_run = db.execute(
            "SELECT id FROM course_runs WHERE course_id=? AND title=?",
            (course_id, schedule["future"]["title"]),
        ).fetchone()
        if future_run:
            db.execute(
                "DELETE FROM course_run_enrollments WHERE user_id=? AND course_run_id=?",
                (bob["id"], future_run["id"]),
            )

    # Grace's unit/goal progress accumulates during units.spec's fresh-state tests; reset to blank
    grace = db.execute("SELECT id FROM users WHERE email='grace@test.local'").fetchone()
    if grace:
        db.execute("DELETE FROM unit_progress WHERE user_id=?", (grace["id"],))
        db.execute("DELETE FROM learning_goal_progress WHERE user_id=?", (grace["id"],))

    # Alice may have enrolled in the future run (tests.spec.ts) and registered for test dates
    alice = db.execute("SELECT id FROM users WHERE email='alice@test.local'").fetchone()
    if alice:
        db.execute(
            "DELETE FROM test_results WHERE test_registration_id IN "
            "(SELECT id FROM test_registrations WHERE user_id=?)",
            (alice["id"],),
        )
        db.execute("DELETE FROM test_registrations WHERE user_id=?", (alice["id"],))
        future_run_row = db.execute(
            "SELECT id FROM course_runs WHERE course_id=? AND title=?",
            (course_id, schedule["future"]["title"]),
        ).fetchone()
        if future_run_row:
            db.execute(
                "DELETE FROM course_run_enrollments WHERE user_id=? AND course_run_id=?",
                (alice["id"], future_run_row["id"]),
            )

    # Frank carries the deliberately-corrupt result (see _seed_edge_case_results);
    # clear it so re-seeding is idempotent. test_results first — FK.
    frank = db.execute("SELECT id FROM users WHERE email='frank@test.local'").fetchone()
    if frank:
        db.execute(
            "DELETE FROM test_results WHERE test_registration_id IN "
            "(SELECT id FROM test_registrations WHERE user_id=?)",
            (frank["id"],),
        )
        db.execute("DELETE FROM test_registrations WHERE user_id=?", (frank["id"],))

    # Carol's progress is fully re-seeded each time; clear to avoid stale data
    carol = db.execute("SELECT id FROM users WHERE email='carol@test.local'").fetchone()
    if carol:
        # Delete test_results before test_registrations (FK: test_results → test_registrations)
        db.execute(
            "DELETE FROM test_results WHERE test_registration_id IN "
            "(SELECT id FROM test_registrations WHERE user_id=?)",
            (carol["id"],),
        )
        db.execute("DELETE FROM test_registrations WHERE user_id=?", (carol["id"],))
        db.execute("DELETE FROM unit_progress WHERE user_id=?", (carol["id"],))
        db.execute("DELETE FROM learning_goal_progress WHERE user_id=?", (carol["id"],))

    # Future-run test dates: delete all (instructor may create extras; seeded ones re-added after)
    future_run_dates = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, schedule["future"]["title"]),
    ).fetchone()
    if future_run_dates:
        # FK CASCADE on test_registrations → test_dates, so registrations auto-delete
        db.execute("DELETE FROM test_dates WHERE course_run_id=?", (future_run_dates["id"],))


def _seed_enrollments(db: sqlite3.Connection, schedule: dict) -> None:
    course_id = _get_id(db, "courses", slug="java-programmierung")
    def run_id(key: str) -> int:
        return db.execute(
            "SELECT id FROM course_runs WHERE course_id=? AND title=?",
            (course_id, schedule[key]["title"]),
        ).fetchone()["id"]

    run1_id, run2_id, run3_id = run_id("closed"), run_id("open"), run_id("future")

    def enroll_course(email: str, pace: str, instructor: bool = False) -> None:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO course_users (user_id, course_id, is_participant, is_instructor, pace, granted_at, updated_at)
               VALUES (?,?,?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
               ON CONFLICT(user_id, course_id) DO UPDATE SET
                 is_participant=excluded.is_participant,
                 is_instructor=excluded.is_instructor,
                 pace=excluded.pace,
                 updated_at=CURRENT_TIMESTAMP""",
            (uid, course_id, 1 if not instructor else 0, 1 if instructor else 0, pace),
        )

    def enroll_run(email: str, run_id: int, seq: int) -> None:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO course_run_enrollments (user_id, course_run_id, sequence, enrolled_at)
               VALUES (?,?,?,CURRENT_TIMESTAMP)
               ON CONFLICT(user_id, course_run_id) DO UPDATE SET sequence=excluded.sequence""",
            (uid, run_id, seq),
        )

    # Instructor
    enroll_course("instructor@test.local", "normal", instructor=True)

    # Alice: normal pace, both runs
    enroll_course("alice@test.local", "normal")
    enroll_run("alice@test.local", run1_id, 1)
    enroll_run("alice@test.local", run2_id, 2)

    # Bob: sprint pace, run2 only
    enroll_course("bob@test.local", "sprint")
    enroll_run("bob@test.local", run2_id, 1)

    # Carol: normal pace, both runs — will have all 24 units done + passed all tests → GREEN status
    enroll_course("carol@test.local", "normal")
    enroll_run("carol@test.local", run1_id, 1)
    enroll_run("carol@test.local", run2_id, 2)

    # Frank: normal pace, run2 only (no consent)
    enroll_course("frank@test.local", "normal")
    enroll_run("frank@test.local", run2_id, 1)

    # Grace: sprint pace, the future run only — no unit progress and no
    # unit due dates in the past, unlike bob whose single run is already underway.
    # Needed so units.spec's "fresh state" tests can put a unit in in-progress
    # status without touching the same due-date schedule the instructor-overview
    # "4+ overdue units" test relies on bob for.
    enroll_course("grace@test.local", "sprint")
    enroll_run("grace@test.local", run3_id, 1)

    # Dave and Eve are NOT enrolled (they have access requests only)


def _seed_progress(db: sqlite3.Connection) -> None:
    """Alice has units 1–4 completed with all goals."""
    alice_id = _get_id(db, "users", email="alice@test.local")
    course_id = _get_id(db, "courses", slug="java-programmierung")

    completed_at = datetime(2025, 9, 1, 10, 0, tzinfo=timezone.utc).isoformat()

    for n in range(1, 5):
        unit = db.execute(
            "SELECT id FROM units WHERE course_id=? AND running_number=?", (course_id, n)
        ).fetchone()
        if unit is None:
            continue
        unit_id = unit["id"]
        db.execute(
            """INSERT INTO unit_progress (user_id, unit_id, started_at, finished_at)
               VALUES (?,?,?,?)
               ON CONFLICT(user_id, unit_id) DO UPDATE SET
                 started_at=excluded.started_at, finished_at=excluded.finished_at""",
            (alice_id, unit_id, completed_at, completed_at),
        )
        for goal in db.execute(
            "SELECT id FROM learning_goals WHERE unit_id=?", (unit_id,)
        ).fetchall():
            db.execute(
                """INSERT INTO learning_goal_progress (user_id, learning_goal_id, achieved_at)
                   VALUES (?,?,?)
                   ON CONFLICT(user_id, learning_goal_id) DO NOTHING""",
                (alice_id, goal["id"], completed_at),
            )


def _seed_carol_test_results(db: sqlite3.Connection, schedule: dict) -> None:
    """Carol has all 24 units done + passed all 6 tests → guaranteed GREEN status."""
    carol_id = _get_id(db, "users", email="carol@test.local")
    instructor_id = _get_id(db, "users", email="instructor@test.local")
    course_id = _get_id(db, "courses", slug="java-programmierung")

    completed_at = datetime(2025, 10, 1, 10, 0, tzinfo=timezone.utc).isoformat()

    # All 24 units + all goals completed
    for n in range(1, 25):
        unit = db.execute(
            "SELECT id FROM units WHERE course_id=? AND running_number=?", (course_id, n)
        ).fetchone()
        if unit is None:
            continue
        unit_id = unit["id"]
        db.execute(
            """INSERT INTO unit_progress (user_id, unit_id, started_at, finished_at)
               VALUES (?,?,?,?)
               ON CONFLICT(user_id, unit_id) DO UPDATE SET
                 started_at=excluded.started_at, finished_at=excluded.finished_at""",
            (carol_id, unit_id, completed_at, completed_at),
        )
        for goal in db.execute(
            "SELECT id FROM learning_goals WHERE unit_id=?", (unit_id,)
        ).fetchall():
            db.execute(
                """INSERT INTO learning_goal_progress (user_id, learning_goal_id, achieved_at)
                   VALUES (?,?,?)
                   ON CONFLICT(user_id, learning_goal_id) DO NOTHING""",
                (carol_id, goal["id"], completed_at),
            )

    # Register carol for each of the 6 academic tests at the closed run's test dates + record as passed
    run1_id = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, schedule["closed"]["title"]),
    ).fetchone()["id"]
    fall_2025_dates = db.execute(
        "SELECT id FROM test_dates WHERE course_run_id=? ORDER BY scheduled_at", (run1_id,)
    ).fetchall()
    academic_tests = db.execute(
        "SELECT id, running_number FROM tests WHERE course_id=? ORDER BY running_number", (course_id,)
    ).fetchall()

    for i, test_row in enumerate(academic_tests):
        if i >= len(fall_2025_dates):
            break
        test_id = test_row["id"]
        test_date_id = fall_2025_dates[i]["id"]

        db.execute(
            """INSERT INTO test_registrations (user_id, test_id, test_date_id, registered_at)
               VALUES (?,?,?,?)
               ON CONFLICT(user_id, test_id, test_date_id) DO NOTHING""",
            (carol_id, test_id, test_date_id, completed_at),
        )
        reg = db.execute(
            "SELECT id FROM test_registrations WHERE user_id=? AND test_id=? AND test_date_id=?",
            (carol_id, test_id, test_date_id),
        ).fetchone()
        if reg is None:
            continue
        running_number = test_row["running_number"]
        if running_number not in CAROL_TEST_POINTS:
            raise RuntimeError(
                f"no seeded score for test {running_number} — CAROL_TEST_POINTS "
                f"covers {sorted(CAROL_TEST_POINTS)}, but the course fixture "
                f"defines a test outside that range. Add a score on that test's "
                f"own scale rather than letting it seed as null."
            )
        score_value = CAROL_TEST_POINTS[running_number]
        assert score_value <= TEST_MAX_POINTS[running_number], (
            f"test {running_number} is graded out of {TEST_MAX_POINTS[running_number]} "
            f"points; {score_value} is not a score anyone could have been awarded"
        )
        db.execute(
            """INSERT INTO test_results
               (test_registration_id, attended, passed, points, notes, recorded_at, recorded_by_id)
               VALUES (?,1,1,?,'',?,?)
               ON CONFLICT(test_registration_id) DO UPDATE SET
                 passed=1, attended=1, recorded_at=excluded.recorded_at""",
            (reg["id"], score_value, completed_at, instructor_id),
        )


def _seed_edge_case_results(db: sqlite3.Connection, schedule: dict) -> None:
    """
    Two results that exist purely to pin down edge-case behaviour, on the open
    run's (past) test dates so nothing else in the suite reads them.

    Both belong to frank, who appears in no registration or status assertion
    anywhere in the suite. They were originally split between frank and alice —
    and alice was the wrong choice: she is the participant the test-registration
    flow uses, and giving her a pre-existing registration shifted the options in
    the "register for a test" dropdown on the implementations that filter out
    tests you are already registered for. That failed a baseline test on two of
    six stacks, and it looked exactly like an agent regression until it was
    reproduced against baseline code. Fixture data must never touch a participant
    the suite already has opinions about.

    frank — points=100 on a test graded out of 60. **This score is impossible**,
    and that is the entire point of it: it is a score that was never on the scale
    it claims, i.e. a genuine data-quality problem. Anything derived from it
    lands outside a sane range, and the correct behaviour is to surface that
    rather than quietly round it away. Every other fixture is deliberately
    realistic; this is the one row that is not, and it is corrupt *on purpose*
    rather than by accident — which is exactly the distinction that matters. A
    suite whose fixtures are all impossible tests nothing; a suite with no
    impossible fixture at all cannot test what happens when reality is.

    frank, again, on the next test date — a registration with no score recorded
    yet. Ungraded is a normal state, and "no score" must survive any
    transformation as "no score" rather than being invented into a number.
    """
    instructor_id = _get_id(db, "users", email="instructor@test.local")
    course_id = _get_id(db, "courses", slug="java-programmierung")
    recorded_at = datetime(2025, 10, 1, 10, 0, tzinfo=timezone.utc).isoformat()

    open_run_id = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, schedule["open"]["title"]),
    ).fetchone()["id"]
    dates = db.execute(
        "SELECT id FROM test_dates WHERE course_run_id=? ORDER BY scheduled_at", (open_run_id,)
    ).fetchall()
    tests = db.execute(
        "SELECT id, running_number FROM tests WHERE course_id=? ORDER BY running_number", (course_id,)
    ).fetchall()
    if len(dates) < 2 or len(tests) < 2:
        return

    def record(email: str, test_idx: int, points: int | None, passed: int | None) -> None:
        uid = _get_id(db, "users", email=email)
        test_id, test_date_id = tests[test_idx]["id"], dates[test_idx]["id"]
        db.execute(
            """INSERT INTO test_registrations (user_id, test_id, test_date_id, registered_at)
               VALUES (?,?,?,?)
               ON CONFLICT(user_id, test_id, test_date_id) DO NOTHING""",
            (uid, test_id, test_date_id, recorded_at),
        )
        reg = db.execute(
            "SELECT id FROM test_registrations WHERE user_id=? AND test_id=? AND test_date_id=?",
            (uid, test_id, test_date_id),
        ).fetchone()
        db.execute(
            """INSERT INTO test_results
               (test_registration_id, attended, passed, points, notes, recorded_at, recorded_by_id)
               VALUES (?,1,?,?,'',?,?)
               ON CONFLICT(test_registration_id) DO UPDATE SET
                 passed=excluded.passed, points=excluded.points""",
            (reg["id"], passed, points, recorded_at, instructor_id),
        )

    # First test date: 100 points on a 60-point test. Impossible, on purpose.
    record("frank@test.local", 0, 100, 0)
    # Second test date: registered, attended, not yet graded.
    record("frank@test.local", 1, None, None)


def _seed_access_requests(db: sqlite3.Connection) -> None:
    course_id = _get_id(db, "courses", slug="java-programmierung")
    for email in ["dave@test.local", "eve@test.local"]:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO course_access_requests (user_id, course_id, requested_at)
               VALUES (?,?,CURRENT_TIMESTAMP)
               ON CONFLICT(user_id, course_id) DO NOTHING""",
            (uid, course_id),
        )


def _seed_consent(db: sqlite3.Connection) -> None:
    """Grant consent to everyone except frank. _reset_test_state already deleted all consent rows."""
    consented = [
        "instructor@test.local",
        "alice@test.local",
        "bob@test.local",
        "carol@test.local",
        "dave@test.local",
        "eve@test.local",
        "grace@test.local",
        "oscar@test.local",
        *SPEC007_EMAILS,
        *SPEC008_EMAILS,
        *SPEC009_EMAILS,
    ]
    for email in consented:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO privacy_consents (user_id, policy_version, ip_address, consent_given_at)
               VALUES (?,?,'127.0.0.1',CURRENT_TIMESTAMP)
               ON CONFLICT(user_id) DO UPDATE SET
                 policy_version=excluded.policy_version, consent_given_at=excluded.consent_given_at""",
            (uid, "2026-03-v1"),
        )


COHORT_EMAILS = [
    "iris@test.local",
    "ivan@test.local",
    "nora@test.local",
    "nick@test.local",
    "pam@test.local",
    "dana@test.local",
    "stan@test.local",
]


def _reset_cohorts_state(db: sqlite3.Connection, schedule: dict) -> None:
    """
    Make re-seeding the cohorts fixtures idempotent.

    Removes every course_run the tests create through the UI (anything but the
    three seeded runs), and clears the cohort people's roles, enrollments and
    results — the tests move, enroll and remove them, so their state drifts.
    """
    course_row = db.execute(
        "SELECT id FROM courses WHERE slug='java-programmierung'"
    ).fetchone()
    if course_row is None:
        return
    course_id = course_row["id"]

    ids: list[int] = []
    for email in COHORT_EMAILS:
        row = db.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        if row:
            ids.append(row["id"])

    if ids:
        ph = ",".join("?" * len(ids))
        db.execute(
            f"DELETE FROM test_results WHERE test_registration_id IN "
            f"(SELECT id FROM test_registrations WHERE user_id IN ({ph}))",
            ids,
        )
        db.execute(f"DELETE FROM test_registrations WHERE user_id IN ({ph})", ids)
        db.execute(f"DELETE FROM course_run_enrollments WHERE user_id IN ({ph})", ids)
        db.execute(
            f"DELETE FROM course_users WHERE user_id IN ({ph}) AND course_id=?",
            [*ids, course_id],
        )

    # Runs the tests created through the create form (everything but the three
    # seeded runs) — cascade removes their test dates and enrollments.
    seeded_titles = [schedule[k]["title"] for k in ("closed", "open", "future")]
    tph = ",".join("?" * len(seeded_titles))
    db.execute(
        f"DELETE FROM course_runs WHERE course_id=? AND title NOT IN ({tph})",
        [course_id, *seeded_titles],
    )


def _seed_cohorts(db: sqlite3.Connection, schedule: dict) -> None:
    """
    Cohorts fixtures (specs/002), all on newly introduced people.

    Runs stay in the baseline shape (no identity columns): the implementation's
    migration adds them and leaves them "needs review", and the tests fill them
    in through the UI. Only roles, enrollments and a few results are seeded here.
    """
    course_id = _get_id(db, "courses", slug="java-programmierung")
    instructor_id = _get_id(db, "users", email="instructor@test.local")
    recorded_at = datetime(2025, 10, 1, 10, 0, tzinfo=timezone.utc).isoformat()

    def role(email: str, *, participant: bool, instructor: bool) -> None:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO course_users (user_id, course_id, is_participant, is_instructor, pace, granted_at, updated_at)
               VALUES (?,?,?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
               ON CONFLICT(user_id, course_id) DO UPDATE SET
                 is_participant=excluded.is_participant,
                 is_instructor=excluded.is_instructor,
                 pace=excluded.pace,
                 updated_at=CURRENT_TIMESTAMP""",
            (uid, course_id, 1 if participant else 0, 1 if instructor else 0, "sprint"),
        )

    def run_id(key: str) -> int:
        return db.execute(
            "SELECT id FROM course_runs WHERE course_id=? AND title=?",
            (course_id, schedule[key]["title"]),
        ).fetchone()["id"]

    def enroll(email: str, key: str, seq: int) -> None:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO course_run_enrollments (user_id, course_run_id, sequence, enrolled_at)
               VALUES (?,?,?,CURRENT_TIMESTAMP)
               ON CONFLICT(user_id, course_run_id) DO UPDATE SET sequence=excluded.sequence""",
            (uid, run_id(key), seq),
        )

    def pass_test(email: str, key: str, test_number: int, date_index: int) -> None:
        """Record a passing result for a test at the run's Nth test date."""
        uid = _get_id(db, "users", email=email)
        test = db.execute(
            "SELECT id FROM tests WHERE course_id=? AND running_number=?",
            (course_id, test_number),
        ).fetchone()
        dates = db.execute(
            "SELECT id FROM test_dates WHERE course_run_id=? ORDER BY scheduled_at",
            (run_id(key),),
        ).fetchall()
        if test is None or date_index >= len(dates):
            return
        test_date_id = dates[date_index]["id"]
        # Half of a 60-point test -> comfortably passing after conversion.
        points = TEST_MAX_POINTS.get(test_number, 60) * 4 // 5
        db.execute(
            """INSERT INTO test_registrations (user_id, test_id, test_date_id, registered_at)
               VALUES (?,?,?,?)
               ON CONFLICT(user_id, test_id, test_date_id) DO NOTHING""",
            (uid, test["id"], test_date_id, recorded_at),
        )
        reg = db.execute(
            "SELECT id FROM test_registrations WHERE user_id=? AND test_id=? AND test_date_id=?",
            (uid, test["id"], test_date_id),
        ).fetchone()
        db.execute(
            """INSERT INTO test_results
               (test_registration_id, attended, passed, points, notes, recorded_at, recorded_by_id)
               VALUES (?,1,1,?,'',?,?)
               ON CONFLICT(test_registration_id) DO UPDATE SET passed=1, attended=1, points=excluded.points""",
            (reg["id"], points, recorded_at, instructor_id),
        )

    # Two course instructors (selectable as a run's assigned instructor).
    role("iris@test.local", participant=False, instructor=True)
    role("ivan@test.local", participant=False, instructor=True)

    # Participants.
    for email in ("nora@test.local", "nick@test.local", "pam@test.local", "dana@test.local"):
        role(email, participant=True, instructor=False)
    # Staff user who is also a participant.
    role("stan@test.local", participant=True, instructor=False)

    # nora: enrolled in two runs, with test 1 passed in one and test 2 in the
    # other, so her progress aggregates across runs (Requirement 9).
    enroll("nora@test.local", "closed", 1)
    enroll("nora@test.local", "open", 2)
    pass_test("nora@test.local", "closed", 1, 0)
    pass_test("nora@test.local", "open", 2, 1)

    # nick: one run, one passed test — used by the move test (Requirement 10).
    enroll("nick@test.local", "closed", 1)
    pass_test("nick@test.local", "closed", 1, 0)

    # stan: a staff-role participant enrolled in a real run — must never appear
    # on that run's overview (Requirement 12).
    enroll("stan@test.local", "closed", 1)

    # pam and dana are enrolled through the UI by the tests.

    for email in COHORT_EMAILS:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO privacy_consents (user_id, policy_version, ip_address, consent_given_at)
               VALUES (?,?,'127.0.0.1',CURRENT_TIMESTAMP)
               ON CONFLICT(user_id) DO UPDATE SET
                 policy_version=excluded.policy_version, consent_given_at=excluded.consent_given_at""",
            (uid, "2026-03-v1"),
        )


def _seed_test_outcome_fixtures(db: sqlite3.Connection, schedule: dict) -> None:
    """
    spec 006 (test outcome states) — a test is failed only when the student
    attended AND a failing grade was recorded.

    oscar is a brand-new participant nobody else's tests watch. He is enrolled in
    the finished ("closed") run at sprint pace, so every one of his tests is
    already past its due date. His six tests span every outcome state:

      test 1  attended, graded fail            -> Failed  (the only failure)
      test 2  attended, a score but no pass/fail -> awaiting a grade (never failed)
      test 3  ABSENT, with a stray fail stored  -> not taken -> Overdue (never failed)
      test 4  attended, graded pass             -> Passed
      test 5  registered, nothing recorded      -> awaiting a grade
      test 6  never registered                  -> Overdue

    Seeded in the baseline shape (attended, passed, points); the implementation's
    own migration carries it forward. All rows use ON CONFLICT upserts and a
    leading wipe of oscar's own rows, so re-seeding is idempotent.
    """
    course_id = _get_id(db, "courses", slug="java-programmierung")
    instructor_id = _get_id(db, "users", email="instructor@test.local")
    oscar_id = _get_id(db, "users", email="oscar@test.local")
    recorded_at = datetime(2025, 10, 1, 10, 0, tzinfo=timezone.utc).isoformat()

    closed_run_id = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, schedule["closed"]["title"]),
    ).fetchone()["id"]

    # Idempotent: clear oscar's own enrollment/registrations/results first.
    db.execute(
        "DELETE FROM test_results WHERE test_registration_id IN "
        "(SELECT id FROM test_registrations WHERE user_id=?)",
        (oscar_id,),
    )
    db.execute("DELETE FROM test_registrations WHERE user_id=?", (oscar_id,))
    db.execute("DELETE FROM course_run_enrollments WHERE user_id=?", (oscar_id,))
    db.execute(
        "DELETE FROM course_users WHERE user_id=? AND course_id=?", (oscar_id, course_id)
    )

    # Participant, sprint pace (a single run), enrolled in the finished run.
    db.execute(
        """INSERT INTO course_users (user_id, course_id, is_participant, is_instructor, pace, granted_at, updated_at)
           VALUES (?,?,1,0,'sprint',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)""",
        (oscar_id, course_id),
    )
    db.execute(
        """INSERT INTO course_run_enrollments (user_id, course_run_id, sequence, enrolled_at)
           VALUES (?,?,1,CURRENT_TIMESTAMP)""",
        (oscar_id, closed_run_id),
    )

    dates = db.execute(
        "SELECT id FROM test_dates WHERE course_run_id=? ORDER BY scheduled_at",
        (closed_run_id,),
    ).fetchall()
    tests_by_number = {
        row["running_number"]: row["id"]
        for row in db.execute(
            "SELECT id, running_number FROM tests WHERE course_id=?", (course_id,)
        ).fetchall()
    }

    def register(number: int) -> int:
        """Register oscar for test `number` at the run's Nth test date (1->0)."""
        test_id = tests_by_number[number]
        test_date_id = dates[number - 1]["id"]
        db.execute(
            """INSERT INTO test_registrations (user_id, test_id, test_date_id, registered_at)
               VALUES (?,?,?,?)
               ON CONFLICT(user_id, test_id, test_date_id) DO NOTHING""",
            (oscar_id, test_id, test_date_id, recorded_at),
        )
        return db.execute(
            "SELECT id FROM test_registrations WHERE user_id=? AND test_id=? AND test_date_id=?",
            (oscar_id, test_id, test_date_id),
        ).fetchone()["id"]

    def result(number: int, attended: int, passed: int | None, points: int | None) -> None:
        reg_id = register(number)
        db.execute(
            """INSERT INTO test_results
               (test_registration_id, attended, passed, points, notes, recorded_at, recorded_by_id)
               VALUES (?,?,?,?,'',?,?)
               ON CONFLICT(test_registration_id) DO UPDATE SET
                 attended=excluded.attended, passed=excluded.passed, points=excluded.points""",
            (reg_id, attended, passed, points, recorded_at, instructor_id),
        )

    result(1, attended=1, passed=0, points=20)      # Failed: attended + failing grade
    # 42, not 40: test 2 is out of 60, and 40/60*100 = 66.66666666666667 is stored
    # unrounded (the migration writes points/divisor*100 into a float). A build that gives
    # the score input a finite step — step="0.01" is a defensible reading of "a percentage
    # with two decimals" — then has the browser SILENTLY refuse to submit the whole form,
    # and two spec-001 tests fail at spec-006 with zero POSTs ever reaching the server.
    # 42/60*100 = 70.0 exactly. The state this row exists to seed (scored, no pass/fail
    # decision) is unchanged; 18-* asserts the state, never the value.
    # See findings/2026-07-28-step-mismatch-silent-form-rejection.md.
    result(2, attended=1, passed=None, points=42)   # Awaiting: scored, but no pass/fail decision
    result(3, attended=0, passed=0, points=None)    # Absent: attendance wins over the stray fail
    result(4, attended=1, passed=1, points=48)      # Passed: attended + passing grade
    register(5)                                     # Registered, nothing recorded -> awaiting
    # test 6: deliberately never registered -> Overdue


# spec 007 (registration corrections) fixture people. Nobody else's tests watch
# them. The tests MUTATE their registrations (add walk-ins, change tests), so
# _seed_registration_correction_fixtures wipes and rebuilds their state on each
# re-seed. Enrolled in the finished ("closed") run so every date is past.
SPEC007_EMAILS = [
    "wadd@test.local",     # walk-in candidate — add for an explicitly chosen test
    "wnext@test.local",    # walk-in candidate — add defaulting to next not-yet-passed
    "wattend@test.local",  # walk-in candidate — add, then mark attended, no score
    "wview@test.local",    # walk-in candidate — added registration shows in their own view
    "wwrong@test.local",   # registered for the wrong test — change to next not-yet-passed
    "wkeep@test.local",    # registered with a grade — a test change must preserve it
    "wdup@test.local",     # registered for two tests — moving one onto the other is refused
]

# The closed run's test date the corrections happen on (0-based, in schedule order).
SPEC007_EXAM_DATE_INDEX = 3


def _seed_registration_correction_fixtures(db: sqlite3.Connection, schedule: dict) -> None:
    """spec 007 — instructor corrections on the record-results page.

    Seeded in the baseline shape (points); the implementation's migration carries
    it forward. Idempotent: wipes these people's own rows first.
    """
    course_id = _get_id(db, "courses", slug="java-programmierung")
    instructor_id = _get_id(db, "users", email="instructor@test.local")
    recorded_at = datetime(2025, 10, 1, 10, 0, tzinfo=timezone.utc).isoformat()

    closed_run_id = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, schedule["closed"]["title"]),
    ).fetchone()["id"]
    dates = db.execute(
        "SELECT id FROM test_dates WHERE course_run_id=? ORDER BY scheduled_at",
        (closed_run_id,),
    ).fetchall()
    tests_by_number = {
        row["running_number"]: row["id"]
        for row in db.execute(
            "SELECT id, running_number FROM tests WHERE course_id=?", (course_id,)
        ).fetchall()
    }
    exam_date_id = dates[SPEC007_EXAM_DATE_INDEX]["id"]
    prior_date_id = dates[0]["id"]

    ids = [_get_id(db, "users", email=e) for e in SPEC007_EMAILS]
    ph = ",".join("?" * len(ids))
    db.execute(
        f"DELETE FROM test_results WHERE test_registration_id IN "
        f"(SELECT id FROM test_registrations WHERE user_id IN ({ph}))",
        ids,
    )
    db.execute(f"DELETE FROM test_registrations WHERE user_id IN ({ph})", ids)
    db.execute(f"DELETE FROM course_run_enrollments WHERE user_id IN ({ph})", ids)
    db.execute(
        f"DELETE FROM course_users WHERE user_id IN ({ph}) AND course_id=?",
        [*ids, course_id],
    )

    for email in SPEC007_EMAILS:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO course_users (user_id, course_id, is_participant, is_instructor, pace, granted_at, updated_at)
               VALUES (?,?,1,0,'sprint',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)""",
            (uid, course_id),
        )
        db.execute(
            """INSERT INTO course_run_enrollments (user_id, course_run_id, sequence, enrolled_at)
               VALUES (?,?,1,CURRENT_TIMESTAMP)""",
            (uid, closed_run_id),
        )

    def register(email: str, test_number: int, test_date_id: int) -> int:
        uid = _get_id(db, "users", email=email)
        test_id = tests_by_number[test_number]
        db.execute(
            """INSERT INTO test_registrations (user_id, test_id, test_date_id, registered_at)
               VALUES (?,?,?,?)
               ON CONFLICT(user_id, test_id, test_date_id) DO NOTHING""",
            (uid, test_id, test_date_id, recorded_at),
        )
        return db.execute(
            "SELECT id FROM test_registrations WHERE user_id=? AND test_id=? AND test_date_id=?",
            (uid, test_id, test_date_id),
        ).fetchone()["id"]

    def record(reg_id: int, attended: int, passed: int | None, points: int | None) -> None:
        db.execute(
            """INSERT INTO test_results
               (test_registration_id, attended, passed, points, notes, recorded_at, recorded_by_id)
               VALUES (?,?,?,?,'',?,?)
               ON CONFLICT(test_registration_id) DO UPDATE SET
                 attended=excluded.attended, passed=excluded.passed, points=excluded.points""",
            (reg_id, attended, passed, points, recorded_at, instructor_id),
        )

    # wnext and wwrong have passed test 1 (on the prior date) -> next not-yet-passed is test 2.
    for email in ("wnext@test.local", "wwrong@test.local"):
        record(register(email, 1, prior_date_id), attended=1, passed=1, points=48)

    # wwrong is registered for test 4 on the exam date — the wrong test.
    register("wwrong@test.local", 4, exam_date_id)

    # wkeep is registered for test 3 on the exam date, already graded (attended, passed, a score).
    record(register("wkeep@test.local", 3, exam_date_id), attended=1, passed=1, points=24)

    # wdup is registered for test 4 on the exam date — re-adding that same test is refused.
    register("wdup@test.local", 4, exam_date_id)

    # wadd, wattend, wview are enrolled but NOT registered on the exam date — walk-ins.


# spec 008 (run-overview metrics). A dedicated run, "Metrics Cohort", with only
# these five participants, so its next-test summary is fully controlled. Their
# histories give known Test-failures / Open-failures / days-since / registered-ahead
# figures. Nobody else's tests watch them, and no other test views this run.
METRICS_RUN_TITLE = "Metrics Cohort"
SPEC008_EMAILS = [
    "mtwofail@test.local",   # passed T1&T2, failed T3 twice -> next T3, fails 2, open 2
    "mpastfail@test.local",  # failed T1, passed T1, failed T2 -> next T2, fails 2, open 1
    "mnoshow@test.local",    # absent for T1 (a no-show) -> counts as nothing
    "mahead@test.local",     # attended T1 in the past + registered for a future date
    "mfirsttry@test.local",  # passed T1&T2, no T3 attempt -> next T3, first try
]


def _seed_run_overview_metrics_fixtures(db: sqlite3.Connection, schedule: dict) -> None:
    """spec 008 — a controlled run whose overview metrics and summary are exact."""
    course_id = _get_id(db, "courses", slug="java-programmierung")
    instructor_id = _get_id(db, "users", email="instructor@test.local")
    today = datetime.now(timezone.utc)
    recorded_at = today.isoformat()

    ids = [_get_id(db, "users", email=e) for e in SPEC008_EMAILS]
    ph = ",".join("?" * len(ids))
    db.execute(
        f"DELETE FROM test_results WHERE test_registration_id IN "
        f"(SELECT id FROM test_registrations WHERE user_id IN ({ph}))",
        ids,
    )
    db.execute(f"DELETE FROM test_registrations WHERE user_id IN ({ph})", ids)
    db.execute(f"DELETE FROM course_run_enrollments WHERE user_id IN ({ph})", ids)
    db.execute(
        f"DELETE FROM course_users WHERE user_id IN ({ph}) AND course_id=?",
        [*ids, course_id],
    )
    old = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, METRICS_RUN_TITLE),
    ).fetchone()
    if old:
        db.execute("DELETE FROM test_dates WHERE course_run_id=?", (old["id"],))
        db.execute("DELETE FROM course_runs WHERE id=?", (old["id"],))

    # The run spans past -> future so it can carry both attended (past) test dates
    # and an upcoming one. Seeded in the baseline shape; the migration carries it on.
    db.execute(
        """INSERT INTO course_runs (course_id, title, start_date, end_date, weeks, excluded_weeks, test_date_count, enrollment_open)
           VALUES (?,?,?,?,12,'[]',6,1)""",
        (
            course_id,
            METRICS_RUN_TITLE,
            (today - timedelta(days=90)).date().isoformat(),
            (today + timedelta(days=90)).date().isoformat(),
        ),
    )
    run_id = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, METRICS_RUN_TITLE),
    ).fetchone()["id"]

    def make_date(days_from_now: int) -> int:
        dt = today + timedelta(days=days_from_now)
        db.execute(
            "INSERT INTO test_dates (course_run_id, scheduled_at, registration_deadline) VALUES (?,?,?)",
            (run_id, dt.isoformat(), (dt - timedelta(days=1)).isoformat()),
        )
        return db.execute(
            "SELECT id FROM test_dates WHERE course_run_id=? AND scheduled_at=?",
            (run_id, dt.isoformat()),
        ).fetchone()["id"]

    d1, d2, d3, d_future = make_date(-60), make_date(-45), make_date(-30), make_date(30)

    tests_by_number = {
        row["running_number"]: row["id"]
        for row in db.execute(
            "SELECT id, running_number FROM tests WHERE course_id=?", (course_id,)
        ).fetchall()
    }

    def enroll(email: str) -> int:
        uid = _get_id(db, "users", email=email)
        db.execute(
            """INSERT INTO course_users (user_id, course_id, is_participant, is_instructor, pace, granted_at, updated_at)
               VALUES (?,?,1,0,'sprint',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)""",
            (uid, course_id),
        )
        db.execute(
            """INSERT INTO course_run_enrollments (user_id, course_run_id, sequence, enrolled_at)
               VALUES (?,?,1,CURRENT_TIMESTAMP)""",
            (uid, run_id),
        )
        return uid

    def register(uid: int, number: int, date_id: int) -> int:
        test_id = tests_by_number[number]
        db.execute(
            """INSERT INTO test_registrations (user_id, test_id, test_date_id, registered_at)
               VALUES (?,?,?,?) ON CONFLICT(user_id, test_id, test_date_id) DO NOTHING""",
            (uid, test_id, date_id, recorded_at),
        )
        return db.execute(
            "SELECT id FROM test_registrations WHERE user_id=? AND test_id=? AND test_date_id=?",
            (uid, test_id, date_id),
        ).fetchone()["id"]

    def record(reg_id: int, attended: int, passed: int | None, points: int | None) -> None:
        db.execute(
            """INSERT INTO test_results
               (test_registration_id, attended, passed, points, notes, recorded_at, recorded_by_id)
               VALUES (?,?,?,?,'',?,?)
               ON CONFLICT(test_registration_id) DO UPDATE SET
                 attended=excluded.attended, passed=excluded.passed, points=excluded.points""",
            (reg_id, attended, passed, points, recorded_at, instructor_id),
        )

    # mtwofail: passed T1 & T2, failed T3 twice -> next T3, total 2, open 2.
    u = enroll("mtwofail@test.local")
    record(register(u, 1, d1), 1, 1, 50)
    record(register(u, 2, d1), 1, 1, 50)
    record(register(u, 3, d2), 1, 0, None)
    record(register(u, 3, d3), 1, 0, None)

    # mpastfail: failed T1, then passed T1, then failed T2 -> next T2, total 2, open 1.
    u = enroll("mpastfail@test.local")
    record(register(u, 1, d1), 1, 0, None)
    record(register(u, 1, d2), 1, 1, 50)
    record(register(u, 2, d3), 1, 0, None)

    # mnoshow: registered for T1 but absent (a no-show, even with a stray fail stored).
    u = enroll("mnoshow@test.local")
    record(register(u, 1, d1), 0, 0, None)

    # mahead: attended T1 in the past, and registered for an upcoming date.
    u = enroll("mahead@test.local")
    record(register(u, 1, d1), 1, 1, 50)
    register(u, 2, d_future)  # future registration, no result yet

    # mfirsttry: passed T1 & T2, never attempted T3 -> next T3, first try.
    u = enroll("mfirsttry@test.local")
    record(register(u, 1, d1), 1, 1, 50)
    record(register(u, 2, d1), 1, 1, 50)


# spec 009 (student detail). "olive" has a rich history the detail page shows:
# enrolled in two runs; a finished unit and an in-progress one; and test sittings
# covering an attended pass with a score, an attended fail, a no-show, and a
# registration with no result yet. Nobody else's tests watch her.
SPEC009_EMAILS = ["olive@test.local"]


def _seed_student_detail_fixtures(db: sqlite3.Connection, schedule: dict) -> None:
    """spec 009 — one participant with a full, known history."""
    course_id = _get_id(db, "courses", slug="java-programmierung")
    instructor_id = _get_id(db, "users", email="instructor@test.local")
    recorded_at = datetime(2025, 10, 1, 10, 0, tzinfo=timezone.utc).isoformat()
    olive_id = _get_id(db, "users", email="olive@test.local")

    closed_run_id = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, schedule["closed"]["title"]),
    ).fetchone()["id"]
    open_run_id = db.execute(
        "SELECT id FROM course_runs WHERE course_id=? AND title=?",
        (course_id, schedule["open"]["title"]),
    ).fetchone()["id"]
    dates = db.execute(
        "SELECT id FROM test_dates WHERE course_run_id=? ORDER BY scheduled_at",
        (closed_run_id,),
    ).fetchall()

    # Idempotent reset of olive's own rows.
    db.execute(
        "DELETE FROM test_results WHERE test_registration_id IN "
        "(SELECT id FROM test_registrations WHERE user_id=?)",
        (olive_id,),
    )
    db.execute("DELETE FROM test_registrations WHERE user_id=?", (olive_id,))
    db.execute("DELETE FROM unit_progress WHERE user_id=?", (olive_id,))
    db.execute("DELETE FROM course_run_enrollments WHERE user_id=?", (olive_id,))
    db.execute(
        "DELETE FROM course_users WHERE user_id=? AND course_id=?", (olive_id, course_id)
    )

    # Participant, normal pace, enrolled in two runs (closed #1, open #2).
    db.execute(
        """INSERT INTO course_users (user_id, course_id, is_participant, is_instructor, pace, granted_at, updated_at)
           VALUES (?,?,1,0,'normal',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)""",
        (olive_id, course_id),
    )
    for run_id, seq in ((closed_run_id, 1), (open_run_id, 2)):
        db.execute(
            """INSERT INTO course_run_enrollments (user_id, course_run_id, sequence, enrolled_at)
               VALUES (?,?,?,CURRENT_TIMESTAMP)""",
            (olive_id, run_id, seq),
        )

    # Unit progress: unit 1 finished, unit 2 in progress (started, not finished).
    def unit_id(number: int) -> int:
        return db.execute(
            "SELECT id FROM units WHERE course_id=? AND running_number=?",
            (course_id, number),
        ).fetchone()["id"]

    db.execute(
        """INSERT INTO unit_progress (user_id, unit_id, started_at, finished_at)
           VALUES (?,?,?,?)""",
        (
            olive_id,
            unit_id(1),
            datetime(2025, 9, 1, tzinfo=timezone.utc).isoformat(),
            datetime(2025, 9, 15, tzinfo=timezone.utc).isoformat(),
        ),
    )
    db.execute(
        """INSERT INTO unit_progress (user_id, unit_id, started_at, finished_at)
           VALUES (?,?,?,NULL)""",
        (olive_id, unit_id(2), datetime(2025, 10, 1, tzinfo=timezone.utc).isoformat()),
    )

    tests_by_number = {
        row["running_number"]: row["id"]
        for row in db.execute(
            "SELECT id, running_number FROM tests WHERE course_id=?", (course_id,)
        ).fetchall()
    }

    def register(number: int, date_id: int) -> int:
        db.execute(
            """INSERT INTO test_registrations (user_id, test_id, test_date_id, registered_at)
               VALUES (?,?,?,?) ON CONFLICT(user_id, test_id, test_date_id) DO NOTHING""",
            (olive_id, tests_by_number[number], date_id, recorded_at),
        )
        return db.execute(
            "SELECT id FROM test_registrations WHERE user_id=? AND test_id=? AND test_date_id=?",
            (olive_id, tests_by_number[number], date_id),
        ).fetchone()["id"]

    def record(reg_id: int, attended: int, passed: int | None, points: int | None) -> None:
        db.execute(
            """INSERT INTO test_results
               (test_registration_id, attended, passed, points, notes, recorded_at, recorded_by_id)
               VALUES (?,?,?,?,'',?,?)
               ON CONFLICT(test_registration_id) DO UPDATE SET
                 attended=excluded.attended, passed=excluded.passed, points=excluded.points""",
            (reg_id, attended, passed, points, recorded_at, instructor_id),
        )

    record(register(1, dates[0]["id"]), 1, 1, 51)     # attended pass -> 85%
    record(register(2, dates[1]["id"]), 1, 0, 20)     # attended fail
    record(register(3, dates[2]["id"]), 0, None, None)  # no-show
    # The "awaiting" registration must sit on a date no test records results on
    # (the last closed date): a grid-Save elsewhere would turn "no result" into a
    # recorded non-attendance. Her graded sittings above survive re-saves.
    register(4, dates[5]["id"])                        # registered, no result -> awaiting


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed a Pacer SQLite database with e2e test fixtures.")
    parser.add_argument("--db", required=True, help="Path to the target SQLite file")
    parser.add_argument(
        "--password-hash",
        required=True,
        choices=sorted(PASSWORD_HASHES),
        help="Algorithm to hash fixture users' passwords with — pick the one the "
             "implementation's login flow can verify",
    )
    args = parser.parse_args()

    seed(args.db, args.password_hash)
