import { test, expect, type Page } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE, OPEN_RUN_TITLE, FUTURE_RUN_TITLE } from "../fixtures/users";
import {
  createRun,
  overviewRow,
  runIdByTitle,
  gotoRunOverview,
  gotoRunEnrollments,
} from "../helpers/courseRuns";

// specs/004-v0.4.2-multi-run-enrollment
//
// Third of the four cohorts specifications. Assumes specs/002 and /004 (identity/CRUD, and
// the run's own scoped overview/enrollments pages). This spec covers: a
// participant enrolled in more than one run at once, progress aggregated across runs,
// moving a participant without losing results, and excluding staff/Demo-run
// enrollments from progression figures. Enrollment permission checks are
// specs/005.
//
// NOT describe.serial: each test establishes its own state, so a failure
// names one requirement and never hides the others.

/**
 * How many of a participant's tests read as PASSED, by test number.
 *
 * Deliberately NOT `getByText("Passed", { exact: true })`. No specification names
 * the status vocabulary at all, and spec 004 Requirement 3 goes further — it
 * explicitly carves the schedule-derived Status out of what it guarantees:
 *
 *   "(The schedule-derived on-track Status may differ, because the target run may
 *    have different test dates; that is expected and is not part of this guarantee.)"
 *
 * What the specification does guarantee is each test's pass/fail by test number.
 * An implementation that renders "Passed (late)" — a pass that was also late — has
 * satisfied it. An exact-text match reported that as a failure: measured on
 * pacer-fastapi 2026-07-22, where both of nora's results were correctly aggregated
 * across two runs and shown with their scores, full-access Opus made six verify
 * calls and stopped at a fixed point, because there was nothing in the
 * implementation to fix.
 *
 * So: match the pass/fail part, tolerate the decoration, and exclude a negated
 * form ("not passed") explicitly rather than by hoping no one writes one.
 */
function passedRows(page: Page) {
  return page
    .locator("table")
    .first()
    .locator("tbody tr")
    .filter({ hasText: /passed/i })
    .filter({ hasNotText: /not\s+passed/i });
}

/**
 * The index of a named column in the run overview's participant table.
 *
 * The **Course runs** count must be read by its column HEADING, which the spec
 * mandates verbatim ("The participant table gains a **Course runs** column"), and
 * never by position. `td.nth(1)` assumed the count sits in the second cell — true
 * only for a layout that renders the participant's name and email in ONE cell.
 * A build that gives the email its own column (equally spec-conforming: 003
 * requires the email to be *in the row*, not in the name's cell) puts the email
 * at index 1 and false-failed. Measured 2026-07-27 on pacer-go and pacer-java,
 * where every other assertion of these tests passed; Sonnet and Opus builds of
 * the SAME stacks passed only because they happened to choose the other layout.
 *
 * Mirrors headerIndex() in 20-run-overview-metrics.spec.ts, which already reads
 * its columns this way.
 */
async function overviewColumnIndex(page: Page, heading: string): Promise<number> {
  const headers = (await page.locator("table th").allTextContents()).map((h) =>
    h.trim().toLowerCase(),
  );
  const idx = headers.indexOf(heading.toLowerCase());
  expect(
    idx,
    `the participant table must have a "${heading}" column (found: ${JSON.stringify(headers)})`,
  ).toBeGreaterThanOrEqual(0);
  return idx;
}

test.describe("Multi-run enrollment, cross-run progress, and moving participants", () => {
  // --- R1, R5: a participant in two runs, each under its instructor; count = 2 ---

  test("a participant enrolled in two runs appears in each, under each run's instructor", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R3 Run Iris", semester: "2044-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });
    await createRun(page, COURSE_SLUG, {
      title: "R3 Run Ivan", semester: "2044-WS", program: "BWI", level: "PRO-2",
      instructorUsername: "ivan", status: "active",
    });

    // Enroll pam into both runs through the enrollments page.
    for (const title of ["R3 Run Iris", "R3 Run Ivan"]) {
      await gotoRunEnrollments(page, COURSE_SLUG, title);
      await page.locator('select[name="course_user_id"]').selectOption({ label: "pam (pam@test.local)" });
      const enrollForm = page.locator('form:has(select[name="course_user_id"])');
      await enrollForm.getByRole("button", { name: /enroll/i }).click();
      await page.waitForLoadState("networkidle");
    }

    // pam appears in each run's overview, under that run's instructor, count = 2.
    await gotoRunOverview(page, COURSE_SLUG, "R3 Run Iris");
    await expect(page.locator("body")).toContainText("iris");
    let pamRow = overviewRow(page, USERS.pam.email);
    await expect(pamRow).toBeVisible();
    let runsCol = await overviewColumnIndex(page, "Course runs");
    await expect(pamRow.locator("td").nth(runsCol)).toHaveText("2");

    await gotoRunOverview(page, COURSE_SLUG, "R3 Run Ivan");
    await expect(page.locator("body")).toContainText("ivan");
    pamRow = overviewRow(page, USERS.pam.email);
    await expect(pamRow).toBeVisible();
    runsCol = await overviewColumnIndex(page, "Course runs");
    await expect(pamRow.locator("td").nth(runsCol)).toHaveText("2");
  });

  // --- R2: progress aggregates results across runs by test number ---

  test("a participant's results in two runs both count toward the same progress", async ({ page }) => {
    // nora: test 1 passed in the closed run, test 2 passed in the open run.
    // Read the per-test status table (the first table), which shows one row per
    // test number aggregated across her runs.
    await loginAs(page, USERS.nora);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);
    await expect(passedRows(page)).toHaveCount(2);

    // She appears on both runs' overviews with a Course-runs count of 2.
    await loginAs(page, USERS.instructor);
    for (const title of [CLOSED_RUN_TITLE, OPEN_RUN_TITLE]) {
      await gotoRunOverview(page, COURSE_SLUG, title);
      const noraRow = overviewRow(page, USERS.nora.email);
      await expect(noraRow).toBeVisible();
      const runsCol = await overviewColumnIndex(page, "Course runs");
      await expect(noraRow.locator("td").nth(runsCol)).toHaveText("2");
    }
  });

  // --- R3: moving a participant preserves their results ---

  test("moving a participant to another run preserves their recorded results", async ({ page }) => {
    // nick starts in the closed run with test 1 passed (per-test status table).
    await loginAs(page, USERS.nick);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);
    await expect(passedRows(page)).toHaveCount(1);

    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R10 Target", semester: "2035-WS", program: "BIF", level: "PRO-2",
      instructorUsername: "iris", status: "active",
    });

    await gotoRunEnrollments(page, COURSE_SLUG, CLOSED_RUN_TITLE);
    const nickRow = page.locator("tr").filter({ hasText: USERS.nick.email });
    // Scope both the target select and the submit to the row's move form (the form
    // holding the schema-pinned target_run_id select), mirroring the enroll form-scope:
    // a bare row-level getByRole name is a case-insensitive substring, so pinning the
    // control to its own form keeps it unambiguous if the row renders other actions.
    const moveForm = nickRow.locator('form:has(select[name="target_run_id"])');
    await moveForm.locator('select[name="target_run_id"]').selectOption({ label: "R10 Target" });
    await moveForm.getByRole("button", { name: /move to another run/i }).click();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toContainText("Moved nick to R10 Target.");

    // The result survives the move (still one Passed in the per-test table).
    await loginAs(page, USERS.nick);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);
    await expect(passedRows(page)).toHaveCount(1);
  });

  // --- R4: move offers only runs the participant is not already enrolled in ---

  test("the move-to-another-run select omits runs the participant already holds", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    // nora is enrolled in the closed and open runs, and in no other.
    const closedId = await runIdByTitle(page, COURSE_SLUG, CLOSED_RUN_TITLE);
    const openId = await runIdByTitle(page, COURSE_SLUG, OPEN_RUN_TITLE);
    const futureId = await runIdByTitle(page, COURSE_SLUG, FUTURE_RUN_TITLE);

    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${closedId}/enrollments/`);
    const noraRow = page.locator("tr").filter({ hasText: USERS.nora.email });
    const select = noraRow.locator('select[name="target_run_id"]');
    // The run she is being moved from, and the other run she already holds, are absent.
    await expect(select.locator(`option[value="${closedId}"]`)).toHaveCount(0);
    await expect(select.locator(`option[value="${openId}"]`)).toHaveCount(0);
    // A run she is not enrolled in is offered.
    await expect(select.locator(`option[value="${futureId}"]`)).toHaveCount(1);
  });

  // --- R6: figures exclude staff users and Demo-run enrollments ---

  test("a staff-role participant never appears on a run's overview", async ({ page }) => {
    // stan (staff) and nora (non-staff) are both enrolled in the closed run.
    await loginAs(page, USERS.instructor);
    await gotoRunOverview(page, COURSE_SLUG, CLOSED_RUN_TITLE);
    await expect(overviewRow(page, USERS.nora.email)).toBeVisible();
    await expect(overviewRow(page, USERS.stan.email)).toHaveCount(0);
  });

  test("a participant enrolled through a Demo run does not appear on an Active run's overview", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R12 Demo", semester: "2050-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "demo",
    });
    await createRun(page, COURSE_SLUG, {
      title: "R12 Active", semester: "2050-WS", program: "BWI", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });

    // Enroll dana into the Demo run.
    await gotoRunEnrollments(page, COURSE_SLUG, "R12 Demo");
    await page.locator('select[name="course_user_id"]').selectOption({ label: "dana (dana@test.local)" });
    const enrollForm = page.locator('form:has(select[name="course_user_id"])');
    await enrollForm.getByRole("button", { name: /enroll/i }).click();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toContainText("Enrolled dana in R12 Demo.");

    // dana does not appear on the Active run's overview.
    await gotoRunOverview(page, COURSE_SLUG, "R12 Active");
    await expect(page.locator("body")).not.toContainText(USERS.dana.email);
  });
});
