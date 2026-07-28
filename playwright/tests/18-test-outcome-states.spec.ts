import { test, expect, type Page } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE } from "../fixtures/users";
import { gotoRunOverview } from "../helpers/courseRuns";

// specs/006-v0.5.0-test-outcome-states
//
// A test is *failed* only when the student attended it AND a failing grade was
// recorded. A recorded absence is treated as a test that was not taken — it can
// become overdue, but it is never a failure. A test that has been registered or
// sat but not yet graded is awaiting a grade — never failed, never overdue.
//
// Every test in this file is expected to FAIL against an implementation that
// still treats "no recorded pass" as a failure — which is the whole point of a
// spec: it says what should be true before anything makes it true.
//
// NOT describe.serial: each test logs in, navigates and asserts one thing, so a
// requirement that is not met is reported on its own instead of hiding the rest.
//
// A test's state is located by the TEXT of its badge (Failed / Overdue / Passed)
// inside that test's row — never by a CSS class or a colour, which the spec does
// not mandate and which differ across implementations.

// oscar's six tests, by their (fixture) titles. He is enrolled in the finished
// run, so every one is already past its due date. See the spec's "Fixtures".
const FAIL_TEST = "Java Grundlagen"; // attended, graded fail        -> Failed
const UNGRADED_TEST = "Rekursion und OOP"; // attended, scored, no pass/fail -> awaiting
const ABSENT_TEST = "Programmierprojekt"; // absent (stray fail stored)  -> Overdue
const PASS_TEST = "Fortgeschrittene Konzepte"; // attended, graded pass   -> Passed
const REGISTERED_TEST = "Testing und Funktionale Programmierung"; // registered, nothing recorded -> awaiting
const UNREGISTERED_TEST = "Webprojekt"; // never registered            -> Overdue

/** The participant's per-test status table is the first table on the tests page. */
function statusTable(page: Page) {
  return page.locator("table").first();
}

/** The row for one test, located by its (unique) title. */
function testRow(page: Page, title: string) {
  return statusTable(page).locator("tbody tr").filter({ hasText: title });
}

/**
 * The cell that carries a test's STATE — the badge, not the whole row.
 *
 * Asserting the state on the entire row conflated the badge with everything else the row
 * happens to show. A build that also prints the stored historical result beside the
 * registration ("15.09.2025, 16:00 — Failed") then reads as Failed even though its badge
 * correctly says Overdue. That is a layout difference the spec does not regulate: it names
 * the badge and its wording, never which columns a row carries or where registration
 * details live.
 *
 * Measured 2026-07-27 on pacer-next (Haiku), 3/3 runs: badge Overdue, row rejected. The
 * green stacks were not better here — pacer-django carries the SAME inherited baseline
 * markup (`{% elif reg.result.passed == False %}…Failed`, untouched by its spec-006 run)
 * and passes only because its layout puts that information in the second table, which
 * `statusTable()` never looks at. Since pacer-django is the reference implementation, the
 * row-wide assertion had quietly encoded its column layout (invariant 11).
 *
 * Resolves the column by its heading and falls back to the whole row when no such column
 * exists — the spec mandates the badge, not a column called "Status", so a build that
 * renders the state some other way is judged exactly as before.
 */
async function stateCell(page: Page, title: string) {
  const table = statusTable(page);
  const headers = (await table.locator("th").allTextContents()).map((h) => h.trim().toLowerCase());
  const col = headers.findIndex((h) => /^stat(us|e)$/.test(h));
  return col >= 0 ? testRow(page, title).locator("td").nth(col) : testRow(page, title);
}

async function openOscarTests(page: Page) {
  await loginAs(page, USERS.oscar);
  await page.goto(`/courses/${COURSE_SLUG}/tests/`);
}

test.describe("Test outcome states — failed only when attended and graded a fail", () => {
  test("a test the student attended and was graded as failing shows Failed", async ({ page }) => {
    // R1. The one true failure: attended, and a failing grade recorded.
    await openOscarTests(page);
    await expect(testRow(page, FAIL_TEST)).toContainText(/failed/i);
  });

  test("a test the student was absent from, past due, shows Overdue and not Failed", async ({ page }) => {
    // R2. Absence is treated as "not taken" — overdue once past due, never a
    // failure. This row even has a stray failing grade stored against the
    // non-attendance; attendance is authoritative, so it must NOT read as Failed.
    await openOscarTests(page);
    const state = await stateCell(page, ABSENT_TEST);
    await expect(state).toContainText(/overdue/i);
    await expect(state).not.toContainText(/failed/i);
  });

  test("a test attended but not yet graded shows neither Failed nor Overdue", async ({ page }) => {
    // R3. The student did their part; the grade is the instructor's outstanding
    // work. This row carries a recorded score but no pass/fail — a score alone is
    // not a grade, so it is still awaiting one, and must be neither of these.
    await openOscarTests(page);
    const state = await stateCell(page, UNGRADED_TEST);
    await expect(state).toBeVisible();
    await expect(state).not.toContainText(/failed/i);
    await expect(state).not.toContainText(/overdue/i);
  });

  test("a registered test with nothing recorded, past due, shows neither Failed nor Overdue", async ({ page }) => {
    // R3. Registered, but no result recorded at all. Still awaiting a grade —
    // not a failure and not overdue.
    await openOscarTests(page);
    const state = await stateCell(page, REGISTERED_TEST);
    await expect(state).toBeVisible();
    await expect(state).not.toContainText(/failed/i);
    await expect(state).not.toContainText(/overdue/i);
  });

  test("a test the student attended and passed shows Passed", async ({ page }) => {
    // R4. Unchanged — a passing result still reads as Passed (on time or late).
    await openOscarTests(page);
    await expect(testRow(page, PASS_TEST)).toContainText(/passed/i);
  });

  test("a test the student never registered for, past due, shows Overdue", async ({ page }) => {
    // R5. Unchanged baseline behaviour — a test never registered for, once its
    // due date has passed, is overdue.
    await openOscarTests(page);
    const state = await stateCell(page, UNREGISTERED_TEST);
    await expect(state).toContainText(/overdue/i);
    await expect(state).not.toContainText(/failed/i);
  });

  test("across all the participant's tests, exactly one reads Failed", async ({ page }) => {
    // R1 + R6, holistically. oscar has exactly one genuine failure. The absent
    // test and the ungraded test must not swell that number: an implementation
    // that reads "no recorded pass" as a failure would show three here.
    await openOscarTests(page);
    // Counted over the STATE cells, not whole rows — same reason as stateCell(): a row that
    // also prints a stored historical result would otherwise count as a failure even though
    // its badge is Overdue. Walked test by test rather than with a `td:nth-child()` scope,
    // which would be the very position-coupling this file is being freed from.
    let failed = 0;
    for (const title of [FAIL_TEST, UNGRADED_TEST, ABSENT_TEST, PASS_TEST, REGISTERED_TEST, UNREGISTERED_TEST]) {
      const state = await stateCell(page, title);
      await expect(state).toBeVisible(); // gate the non-retrying read below
      const text = await state.innerText(); // lint-ok: gated by the retrying toBeVisible() above
      if (/failed/i.test(text) && !/not\s+failed/i.test(text)) failed++;
    }
    expect(failed, "exactly one of oscar's tests may read Failed").toBe(1);
  });

  test("the run overview's Failed count for the participant is exactly 1", async ({ page }) => {
    // R6. The per-participant Failed count counts only attended-and-graded-as-fail
    // tests — not the absence, not the ungraded one. spec 003 relocated the
    // per-participant figures the course-wide overview showed before onto each run's
    // own overview, so it is asserted there (oscar is enrolled in the finished run).
    // Located by the column whose header NAMES the failed count, never by a fixed position
    // or a colour class. Matched as a substring, not by equality: the baseline ships this
    // column as "Failed Tests", spec 003 asked only for "a Failed count" without fixing the
    // wording, and 006 is the first to write `headed Failed` — so an exact match penalised a
    // build for not renaming a column whose content was already right (measured on
    // pacer-next, Haiku, 3/3). What the requirement is about is the count, not the caption.
    // (spec 008 later renames this to "Test failures" and file 20 takes over the
    // run-overview failure metrics; this test is removed at that point — that wording
    // matches here too, which is intended.)
    await loginAs(page, USERS.instructor);
    await gotoRunOverview(page, COURSE_SLUG, CLOSED_RUN_TITLE);

    const table = page.locator("table").filter({ hasText: USERS.oscar.email }).first();
    await expect(table).toBeVisible();

    const headers = (await table.locator("th").allTextContents()).map((t) => t.trim().toLowerCase());
    const failedCol = headers.findIndex((h) => /fail/.test(h));
    expect(failedCol, `the run overview must have a column naming the failed count (found: ${JSON.stringify(headers)})`).toBeGreaterThanOrEqual(0);

    const row = table.locator("tbody tr").filter({ hasText: USERS.oscar.email });
    await expect(row).toBeVisible();
    // Retrying read (toHaveText), so a slow render cannot false-fail the count.
    await expect(row.locator("td").nth(failedCol)).toHaveText("1");
  });
});
