import { test, expect, type Page } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE } from "../fixtures/users";
import { controls, gotoRunTestDates } from "../helpers/courseRuns";

// specs/007-v0.6.0-registration-corrections
//
// On the record-results page an instructor can correct reality: register a
// walk-in who showed up but wasn't registered, and move a registration that is
// for the wrong test to the right one (defaulting to the participant's next
// not-yet-passed test) — without touching a score or pass/fail, and regardless of
// deadlines or the date being past.
//
// Every test is expected to FAIL against an implementation that has not built
// spec 007.
//
// NOT describe.serial: each test logs in, navigates and asserts one thing. Each
// acts on its OWN fixture participant so the mutations never collide.
//
// Test identity is by TITLE (the shared course fixture); controls by accessible
// name. The corrections all happen on the finished run's exam date — a date whose
// scheduled time and registration deadline are already in the past — which is how
// each test also exercises "works after the fact" (Requirement 8).

const TEST2 = "Rekursion und OOP"; // course test 2
const TEST4 = "Fortgeschrittene Konzepte"; // course test 4
const TEST5 = "Testing und Funktionale Programmierung"; // course test 5

// The closed run's exam date, in the run's schedule order (matches the seeder's
// SPEC007_EXAM_DATE_INDEX). The record-results links are listed in that order.
const EXAM_DATE_INDEX = 3;

/** Open the record-results page for the closed run's exam date. */
async function openExamResults(page: Page): Promise<void> {
  await gotoRunTestDates(page, COURSE_SLUG, CLOSED_RUN_TITLE);
  await controls(page, "Record results").nth(EXAM_DATE_INDEX).click();
  await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated
  // Wait for the grade grid to render before the non-retrying cell reads below observe it.
  await page.locator("table tbody tr").first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
}

/** The form that holds the "Add participant" control. */
function addForm(page: Page) {
  return page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Add participant" }) });
}

/**
 * Register a walk-in through the add control. If `testTitle` is omitted, the test
 * chooser is left at its default (the participant's next not-yet-passed test).
 * Selects are chosen by option value looked up from the option's text, so the
 * exact option wording is not pinned.
 */
async function addWalkIn(page: Page, username: string, testTitle?: string): Promise<void> {
  const form = addForm(page);
  const participantSelect = form.locator("select").filter({ hasText: username });
  const pval = await participantSelect
    .locator("option", { hasText: username })
    .first()
    .getAttribute("value");
  await participantSelect.selectOption(pval);

  if (testTitle) {
    const testSelect = form.locator("select").filter({ hasText: testTitle });
    const tval = await testSelect
      .locator("option", { hasText: testTitle })
      .first()
      .getAttribute("value");
    await testSelect.selectOption(tval);
  }

  await form.getByRole("button", { name: "Add participant" }).click();
  await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated
}

/** A participant's grade row on the record-results grid, by their name. */
function gridRow(page: Page, username: string) {
  return page.locator("table tbody tr").filter({ hasText: username });
}

/**
 * The test a participant's registration is CURRENTLY for, read from the grid's
 * "Test" column (located by header, so it is not confused by the "Change to"
 * column's dropdown of every test).
 */
async function currentTest(page: Page, username: string): Promise<string> {
  const table = page.locator("table").filter({ hasText: username });
  const headers = (await table.locator("th").allTextContents()).map((h) =>
    h.trim().toLowerCase(),
  );
  // Say which of the two things went wrong. `filter({hasText: username})` matching nothing
  // yields an empty header list and an indexOf of -1, so the old message blamed a missing
  // "Test" column when the real cause was "this participant is not in any table at all" —
  // it cost an hour on pacer-next spec-007 (2026-07-28), where the column was plainly there.
  await expect(table,
    `no table on the record-results page contains "${username}" — the participant is not listed`
  ).not.toHaveCount(0);
  const col = headers.indexOf("test");
  expect(col, `record-results grid must have a "Test" column`).toBeGreaterThanOrEqual(0);
  await expect(gridRow(page, username)).toBeVisible(); // row must have rendered before the non-retrying read
  return (await gridRow(page, username).locator("td").nth(col).innerText()).trim(); // lint-ok: gated by the retrying toBeVisible() on the line above
}

/** The score input on a participant's grade row. */
function scoreInput(page: Page, username: string) {
  return gridRow(page, username).locator('input[type="number"]').first();
}

/**
 * The pass/fail select on a participant's grade row. Located as the row's select
 * that is NOT the change-test select — the change select lists every test title,
 * the pass/fail select lists none — so this needs no assumption about the exact
 * pass/fail wording, only that "unset" is the empty value.
 */
function passFailSelect(page: Page, username: string) {
  return gridRow(page, username).locator("select").filter({ hasNotText: TEST2 });
}

/** The page's save control — named "Save" or "Record", per the baseline. */
function saveButton(page: Page) {
  return page.locator('[type="submit"]').filter({ hasText: /save|record/i }).first();
}

test.describe("Registration corrections on the record-results page", () => {
  test("a walk-in added for a chosen test is listed for that test, with no grade", async ({ page }) => {
    // R1, R4 (explicit), R6, R8. wadd was not registered on this (past) date.
    await loginAs(page, USERS.instructor);
    await openExamResults(page);
    await addWalkIn(page, "wadd", TEST5);

    expect(await currentTest(page, "wadd")).toContain(TEST5);
    await expect(scoreInput(page, "wadd")).toHaveValue(""); // no score
    await expect(passFailSelect(page, "wadd")).toHaveValue(""); // pass/fail unset
  });

  test("a walk-in added without a chosen test goes to their next not-yet-passed test", async ({ page }) => {
    // R4 (default). wnext has passed test 1, so their next not-yet-passed is test 2.
    await loginAs(page, USERS.instructor);
    await openExamResults(page);
    await addWalkIn(page, "wnext"); // leave the test at its default

    expect(await currentTest(page, "wnext")).toContain(TEST2);
  });

  test("a registration for the wrong test moves to the next not-yet-passed test, same date", async ({ page }) => {
    // R3, R4. wwrong is registered for test 4 but has passed test 1 → next is test 2.
    await loginAs(page, USERS.instructor);
    await openExamResults(page);
    expect(await currentTest(page, "wwrong")).toContain(TEST4);

    // The change control defaults to the next not-yet-passed test; just apply it.
    await gridRow(page, "wwrong").getByRole("button", { name: "Change test" }).click();
    await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated

    const nowFor = await currentTest(page, "wwrong");
    expect(nowFor).toContain(TEST2);
    expect(nowFor).not.toContain(TEST4);
  });

  test("changing a registration's test leaves its recorded grade untouched", async ({ page }) => {
    // R6. wkeep is registered for test 3, already graded with a score.
    await loginAs(page, USERS.instructor);
    await openExamResults(page);

    await expect(scoreInput(page, "wkeep")).not.toHaveValue(""); // gate the non-retry reads below
    await expect(passFailSelect(page, "wkeep")).not.toHaveValue("");
    const scoreBefore = await scoreInput(page, "wkeep").inputValue(); // lint-ok: gated above
    const passBefore = await passFailSelect(page, "wkeep").inputValue(); // lint-ok: gated above
    expect(scoreBefore, "fixture must carry a recorded score").not.toEqual("");
    expect(passBefore, "fixture must carry a recorded pass/fail").not.toEqual("");

    await gridRow(page, "wkeep").getByRole("button", { name: "Change test" }).click();
    await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated

    // The registration moved, but the score and pass/fail are exactly as before.
    await expect(scoreInput(page, "wkeep")).toHaveValue(scoreBefore);
    await expect(passFailSelect(page, "wkeep")).toHaveValue(passBefore);
  });

  test("a walk-in marked attended with no score ends up attended, no score, no pass/fail", async ({ page }) => {
    // R6, R7. Add wattend, tick attendance, save — score and pass/fail stay unset.
    await loginAs(page, USERS.instructor);
    await openExamResults(page);
    await addWalkIn(page, "wattend", TEST5);

    await gridRow(page, "wattend").getByRole("checkbox").check();
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated

    await expect(gridRow(page, "wattend").getByRole("checkbox")).toBeChecked();
    await expect(scoreInput(page, "wattend")).toHaveValue("");
    await expect(passFailSelect(page, "wattend")).toHaveValue("");
  });

  test("adding a participant for a test they already hold is refused, with no duplicate", async ({ page }) => {
    // R9. wdup is already registered for test 4 on this date.
    await loginAs(page, USERS.instructor);
    await openExamResults(page);
    await expect(gridRow(page, "wdup")).toHaveCount(1);

    await addWalkIn(page, "wdup", TEST4);

    // Still exactly one wdup row, and the instructor is told why.
    await expect(gridRow(page, "wdup")).toHaveCount(1);
    await expect(page.locator("body")).toContainText(/already registered/i);
  });

  test("a corrected registration shows in the participant's own view of their tests", async ({ page }) => {
    // R10. After the instructor adds wview for test 5, wview sees it as registered
    // (not overdue, which is what an unregistered past-due test would show).
    await loginAs(page, USERS.instructor);
    await openExamResults(page);
    await addWalkIn(page, "wview", TEST5);

    await loginAs(page, USERS.wview);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);
    // The per-test status table (the first) shows one row per test.
    // Asserted on the STATE cell, not the whole row: a row legitimately carries other
    // things (a stored result beside the registration, a note), so negating over the row
    // pins one layout. Same class as 18-test-outcome-states, measured there 2026-07-27.
    // Falls back to the row when the table has no state column — the spec mandates the
    // badge wording, not a column called Status.
    const table = page.locator("table").first();
    const headers = (await table.locator("th").allTextContents()).map((h) => h.trim().toLowerCase());
    const col = headers.findIndex((h) => /^stat(us|e)$/.test(h));
    const test5Row = table.locator("tbody tr").filter({ hasText: TEST5 });
    const test5State = col >= 0 ? test5Row.locator("td").nth(col) : test5Row;
    await expect(test5State).not.toContainText(/overdue/i);
    await expect(test5State).toContainText(/registered|pending/i);
  });
});
