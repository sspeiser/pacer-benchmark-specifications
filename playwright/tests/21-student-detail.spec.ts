import { test, expect, type Page } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";
import { gotoRunOverview } from "../helpers/courseRuns";

// specs/009-v0.8.0-student-detail
//
// Clicking a student on the run overview opens a read-only detail page: the
// headline statistics, the course runs they are enrolled in, their finished and
// in-progress units, and their full test history (attended / % / passed).
//
// Every test is expected to FAIL against an implementation that has not built
// spec 009. NOT describe.serial: each logs in, navigates and asserts one thing.
//
// olive is the fixture student: two runs; unit 1 finished, unit 2 in progress;
// test 1 attended pass 85%, test 2 attended fail, test 3 a no-show, test 4
// registered with no result yet.

const TEST1 = "Java Grundlagen"; // attended pass, 85%
const TEST3 = "Programmierprojekt"; // a no-show
const TEST4 = "Fortgeschrittene Konzepte"; // registered, no result

/** Open olive's detail page by clicking her name on the closed run's overview. */
async function openOliveDetail(page: Page) {
  await loginAs(page, USERS.instructor);
  await gotoRunOverview(page, COURSE_SLUG, CLOSED_RUN_TITLE);
  const row = page.locator("table tbody tr").filter({ hasText: USERS.olive.email });
  await row.getByRole("link", { name: /olive/i }).first().click();
  await expect(page.getByRole("heading", { name: /olive/i })).toBeVisible();
}

/**
 * A vertical statistics row's value, by its label.
 *
 * Takes the row's cells EXCEPT the one carrying the label. The plain
 * `.locator("td")` assumed the label lives in a `<th>`, leaving exactly one `<td>`
 * to assert on. A build that renders the pair as `<td>Course runs</td><td>2</td>`
 * is equally spec-conforming — R3 names the statistics, not the markup that
 * carries them — but yields two cells, and `toHaveText("2")` then fails on the
 * element count rather than on the value. Same class as the position-coupled
 * `td.nth(1)` removed from 16-multi-run-enrollment.spec.ts on 2026-07-27; caught
 * by inspection here, before spec 009 had ever been run.
 */
function statValue(page: Page, label: string) {
  return page
    .locator("tr")
    .filter({ hasText: label })
    .locator("td")
    .filter({ hasNotText: label })
    .first();
}

/** A test-history row, by the test's title. */
function historyRow(page: Page, title: string) {
  return page.locator("tr").filter({ hasText: title });
}

/**
 * A unit row, located by the unit's TITLE — which R5 mandates ("each identified by
 * unit number and title"). The obvious `hasText: "Unit 1"` does not work: R5 fixes no
 * label format, so "Einheit 1", "1. Einführung …" and "Unit 1" all satisfy it and a
 * fixed string false-fails two of the three. Matching the number alone is worse — a
 * bare `\b1\b` matches any row carrying a 1 (a date, a count). The seeded title is
 * unique per unit, so it identifies the row without pinning a rendering.
 */
const UNIT_TITLE = {
  1: "Einführung in die Java-Programmierung",
  2: "Arrays und Kontrollfluss",
} as const;

function unitRow(page: Page, n: 1 | 2) {
  return page.locator("tr").filter({ hasText: UNIT_TITLE[n] });
}

test.describe("Instructor student detail page", () => {
  test("clicking a student's name on the run overview opens their detail page", async ({ page }) => {
    // R1, R2. The heading check is inside the helper.
    await openOliveDetail(page);
  });

  test("the detail page shows the student's headline statistics", async ({ page }) => {
    // R3. olive is enrolled in two runs and has failed one test.
    await openOliveDetail(page);
    await expect(statValue(page, "Course runs")).toHaveText("2");
    await expect(statValue(page, "Test failures")).toHaveText(/\d/); // gate the non-retry read
    expect(Number(await statValue(page, "Test failures").innerText())).toBeGreaterThanOrEqual(1); // lint-ok: gated above
  });

  test("the detail page lists the course runs the student is enrolled in", async ({ page }) => {
    // R4.
    await openOliveDetail(page);
    await expect(page.getByText(CLOSED_RUN_TITLE, { exact: false }).first()).toBeVisible();
    await expect(page.getByText(OPEN_RUN_TITLE, { exact: false }).first()).toBeVisible();
  });

  test("the detail page shows a finished unit and an in-progress unit, distinctly", async ({ page }) => {
    // R5. olive finished unit 1 and has unit 2 in progress.
    // R5 mandates "unit number and title", never a rendering — so match the number
    // tolerantly, the way the baseline suite has always done it (05-units.spec.ts:23).
    // `hasText: "Unit 1"` would false-fail a build labelling the row "Einheit 1" or
    // "1. Introduction", both of which satisfy the requirement.
    await openOliveDetail(page);
    await expect(unitRow(page, 1)).toContainText(/finished/i);
    await expect(unitRow(page, 2)).toContainText(/in progress/i);
  });

  test("an attended, graded sitting shows its percentage, pass/fail and attendance", async ({ page }) => {
    // R6. Test 1: attended, passed, 85%.
    await openOliveDetail(page);
    const row = historyRow(page, TEST1);
    await expect(row).toContainText("85");
    await expect(row).toContainText(/passed/i);
    await expect(row).toContainText(/\byes\b/i); // attended
  });

  test("a no-show sitting shows attended = no, not a pass or fail", async ({ page }) => {
    // R6. Test 3: registered, did not attend.
    await openOliveDetail(page);
    const row = historyRow(page, TEST3);
    await expect(row).toContainText(/\bno\b/i); // attended = No
    // Row-wide negation, deliberately kept. The same shape false-failed
    // 18-test-outcome-states, but only because oscar's absent sitting carries a STRAY
    // stored fail (passed=0) that a build may legitimately print as recorded. olive's
    // no-show is seeded attended=0, passed=NULL, points=NULL — there is no recorded
    // result to print, so no correct build has anything here to say "passed"/"failed"
    // about. R6 also has no mandated column captions for the history, so there is no
    // heading to resolve a state cell by; scoping would have to guess one. Re-examine
    // if spec 009 ever seeds an absent-with-result sitting.
    await expect(row).not.toContainText(/passed|failed/i); // lint-ok: reasoned above
  });

  test("a registration with no result shows as awaiting a result", async ({ page }) => {
    // R6. Test 4: registered, nothing recorded.
    await openOliveDetail(page);
    await expect(historyRow(page, TEST4)).toContainText(/awaiting/i);
  });

  test("the page has no control that changes the student's data", async ({ page }) => {
    // R2. Read-only: the content has no editable field or button (the nav's
    // logout/menu controls live outside the page's main content region).
    await openOliveDetail(page);
    const main = page.locator("main");
    await expect(main.locator("input, select, textarea")).toHaveCount(0);
    await expect(main.locator("button")).toHaveCount(0);
  });
});
