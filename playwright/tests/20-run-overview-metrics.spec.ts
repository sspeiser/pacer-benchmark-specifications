import { test, expect, type Page } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, METRICS_RUN_TITLE } from "../fixtures/users";
import { gotoRunOverview } from "../helpers/courseRuns";

// specs/008-v0.7.0-run-overview-metrics
//
// The run-management overview gains per-student figures — total test failures,
// failures of the test they are currently on, days since they last attended, and
// whether they have a test registered ahead — and a summary of how the run is
// distributed across the tests. The next-unit and next-test columns are dropped.
//
// Every test is expected to FAIL against an implementation that has not built
// spec 008. NOT describe.serial: each logs in, navigates and asserts one thing.
//
// All assertions are on the dedicated "Metrics Cohort" run, whose five
// participants are the only ones in it, so the summary counts are exact. Column
// values are read by locating the column by its header, never by a fixed index.

/**
 * The participant table — located by the "Course runs" column, which is present
 * before and after this change (so the "no next-unit/next-test column" test can't
 * pass vacuously by failing to find the table at all).
 */
function participantTable(page: Page) {
  return page.locator("table").filter({ hasText: "Course runs" });
}

/** The next-test summary table — the one carrying the "2nd+ try" column. */
function summaryTable(page: Page) {
  return page.locator("table").filter({ hasText: "2nd+ try" });
}

async function headerIndex(table: ReturnType<typeof participantTable>, name: string): Promise<number> {
  const headers = (await table.locator("th").allTextContents()).map((h) => h.trim().toLowerCase());
  const idx = headers.indexOf(name.toLowerCase());
  expect(idx, `column "${name}" must exist (found: ${JSON.stringify(headers)})`).toBeGreaterThanOrEqual(0);
  return idx;
}

/** A participant's cell under a named column, by email. */
async function cellFor(page: Page, email: string, column: string): Promise<string> {
  const table = participantTable(page);
  const col = await headerIndex(table, column);
  const row = table.locator("tbody tr").filter({ hasText: email });
  // Gate the non-retrying read on a retrying assertion first: innerText() answers about
  // whatever is rendered at that instant, so on a client-side-routing stack it can report
  // the previous page and false-fail a correct build (AGENTS.md, "the rule is about WHEN a
  // test looks"). Mirrors 19-registration-corrections.spec.ts.
  await expect(row).toBeVisible();
  return (await row.locator("td").nth(col).innerText()).trim(); // lint-ok: gated by the retrying toBeVisible() above
}

/**
 * Course test titles, by running number (playwright/fixtures/java-programming.yaml).
 *
 * The summary row is found by TITLE, which the specification mandates ("the test,
 * identified by its number and title", and "everywhere a test is offered or shown ...
 * it is identified by its title"). It used to be found by /Test N:/ — a separator the
 * specification never asks for and which appeared exactly once in the whole suite, in
 * this file. `Test 3 - Programmierprojekt` satisfies the requirement as written and
 * failed the locator, so the stacks that passed were the ones whose inherited code
 * happened to already carry a colon. See findings/2026-07-31-specs-006-008-audit.md.
 */
const TEST_TITLES: Record<number, string> = {
  1: "Java Grundlagen",
  2: "Rekursion und OOP",
  3: "Programmierprojekt",
  4: "Fortgeschrittene Konzepte",
  5: "Testing und Funktionale Programmierung",
  6: "Webprojekt",
};

/** The Up-next and 2nd+-try counts for a course test, from the summary. */
async function summaryCounts(page: Page, testNumber: number): Promise<{ up: string; retry: string }> {
  const table = summaryTable(page);
  const up = await headerIndex(table, "up next");
  const retry = await headerIndex(table, "2nd+ try");
  const title = TEST_TITLES[testNumber];
  expect(title, `no fixture title for course test ${testNumber}`).toBeTruthy();
  const row = table.locator("tbody tr").filter({ hasText: title });
  const why = `the summary must have a row for test ${testNumber} ("${title}")`;
  // Keep this gate on ONE line: lint_suite.py recognises it by looking back four lines
  // from each read, so wrapping it turns two gated reads into two HIGH findings.
  await expect(row, why).toBeVisible(); // gate the non-retrying reads below, as in cellFor
  return {
    up: (await row.locator("td").nth(up).innerText()).trim(),
    retry: (await row.locator("td").nth(retry).innerText()).trim(),
  };
}

async function openMetricsRun(page: Page) {
  await loginAs(page, USERS.instructor);
  await gotoRunOverview(page, COURSE_SLUG, METRICS_RUN_TITLE);
  // The participant table must have rendered before the non-retrying cell reads.
  await participantTable(page).locator("tbody tr").first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
}

test.describe("Run overview — per-student metrics and next-test summary", () => {
  test("two failed sittings of the current test count toward both test failures and open failures", async ({ page }) => {
    // R1, R2. mtwofail failed test 3 twice and is still on it.
    await openMetricsRun(page);
    expect(Number(await cellFor(page, USERS.mtwofail.email, "Test failures"))).toBeGreaterThanOrEqual(2);
    expect(await cellFor(page, USERS.mtwofail.email, "Open failures")).toBe("2");
  });

  test("a failure of a since-passed test counts in test failures but not open failures", async ({ page }) => {
    // R1, R2. mpastfail failed test 1, passed it, then failed test 2 (now current).
    await openMetricsRun(page);
    expect(await cellFor(page, USERS.mpastfail.email, "Test failures")).toBe("2");
    expect(await cellFor(page, USERS.mpastfail.email, "Open failures")).toBe("1");
  });

  test("a no-show counts as neither a test failure nor an open failure", async ({ page }) => {
    // R1, R2. mnoshow was registered but absent for test 1.
    await openMetricsRun(page);
    expect(await cellFor(page, USERS.mnoshow.email, "Test failures")).toBe("0");
    expect(await cellFor(page, USERS.mnoshow.email, "Open failures")).toBe("0");
  });

  test("days since last attended is a number for an attended student and none for a never-attended one", async ({ page }) => {
    // R3. mahead attended in the past; mnoshow never attended.
    await openMetricsRun(page);
    expect(await cellFor(page, USERS.mahead.email, "Days since last attended")).toMatch(/^\d+$/);
    expect(await cellFor(page, USERS.mnoshow.email, "Days since last attended")).not.toMatch(/^\d+$/);
  });

  test("registered ahead is marked only for a student with a future registration", async ({ page }) => {
    // R4. mahead has an upcoming registration; mnoshow's only registration is past.
    await openMetricsRun(page);
    const ahead = await cellFor(page, USERS.mahead.email, "Registered ahead");
    const notAhead = await cellFor(page, USERS.mnoshow.email, "Registered ahead");
    expect(ahead).not.toBe(notAhead); // present vs absent
    expect(ahead).not.toMatch(/^—?$/); // a mark, not empty or a dash
  });

  test("the participant table has no next-unit or next-test column", async ({ page }) => {
    // R5.
    await openMetricsRun(page);
    const headers = (await participantTable(page).locator("th").allTextContents()).map((h) => h.trim().toLowerCase());
    expect(headers).not.toContain("next unit");
    expect(headers).not.toContain("next test");
  });

  test("the summary counts each test's up-next and 2nd+-try over this run's participants", async ({ page }) => {
    // R6. Test 3: mtwofail (a retry) and mfirsttry (a first try) are up next.
    //     Test 2: mpastfail (a retry) and mahead (a first try) are up next.
    await openMetricsRun(page);
    const t3 = await summaryCounts(page, 3);
    expect(t3.up).toBe("2");
    expect(t3.retry).toBe("1");
    const t2 = await summaryCounts(page, 2);
    expect(t2.up).toBe("2");
    expect(t2.retry).toBe("1");
  });
});
