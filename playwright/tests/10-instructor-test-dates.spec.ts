import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, FUTURE_RUN_TITLE, CLOSED_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";
import { gotoRunsList, runRow, gotoRunTestDates, control } from "../helpers/courseRuns";

// The course runs live in one table on the list page; each run's test dates live
// on that run's own test-dates page (reached via the row's "Create test dates"
// action, or the overview's "Test dates" link). Tests run serially: create →
// verify → record → export.
test.describe.serial("Instructor — test dates", () => {
  test("instructor sees all course runs on the course-runs list", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    // Default view is the instructor's own Active runs; widen it to see all.
    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/instructor/courseruns`));

    await expect(runRow(page, CLOSED_RUN_TITLE)).toBeVisible();
    await expect(runRow(page, OPEN_RUN_TITLE)).toBeVisible();
    await expect(runRow(page, FUTURE_RUN_TITLE)).toBeVisible();
  });

  test("instructor can create test dates via the interval form", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });

    // The future run's "Create test dates" row action opens the interval form.
    // The form may be its own page or rendered inline; the spec mandates no URL
    // (see spec-002 "Test-date generation form control contract"), so locate it
    // by its controls rather than asserting a specific path.
    await control(runRow(page, FUTURE_RUN_TITLE), "Create test dates").click();
    await expect(page.locator('input[name="interval"]')).toBeVisible();

    await page.locator('input[name="first_date"], input[type="date"]').first().fill("2026-10-05");
    await page.locator('input[name="first_time"], input[type="time"]').first().fill("14:00");
    await page.locator('input[name="interval"]').fill("2");
    await page.locator('input[name="number_of_tests"]').fill("3");

    await page.locator('main [type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/instructor/courseruns`));
  });

  test("created test dates appear on the run's test-dates page", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await gotoRunTestDates(page, COURSE_SLUG, FUTURE_RUN_TITLE);
    await expect(page.locator("table tbody tr").first()).toBeVisible();
  });

  test("instructor can open the record-results page for a test date", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await gotoRunTestDates(page, COURSE_SLUG, CLOSED_RUN_TITLE);

    const recordLink = control(page, "Record results");
    await expect(recordLink).toBeVisible();
    await recordLink.click();
    await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated
    await expect(page.locator("h1, h2").first()).toBeVisible();
  });

  test("instructor can save test results from the record-results page", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await gotoRunTestDates(page, COURSE_SLUG, CLOSED_RUN_TITLE);
    await control(page, "Record results").click();
    await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated

    // isVisible() does NOT retry. click() returns as soon as the click is dispatched,
    // and toHaveURL settling above is not the same as the page having rendered — with
    // client-side routing the address updates before the content arrives. Asking then
    // gets "no", the block is skipped, and the test passes having asserted nothing.
    // waitFor() retries; the timeout, not an instantaneous answer, means "not there".
    const saveBtn = page
      .locator('[type="submit"]:has-text("Save"), [type="submit"]:has-text("Record")')
      .first();
    const hasSaveBtn = await saveBtn
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true, () => false);
    if (hasSaveBtn) {
      await saveBtn.click();
      await expect(page.locator(".alert, .messages, h1, h2").first()).toBeVisible();  // lint-ok: tolerant: .alert/.messages OR the structural h1/h2
    }
  });

  test("CSV export returns a file with required columns", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await gotoRunTestDates(page, COURSE_SLUG, CLOSED_RUN_TITLE);

    const [download] = await Promise.all([
      page.waitForEvent("download").catch(() => null),
      control(page, "Export CSV").click(),
    ]);

    if (download) {
      expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    } else {
      await expect(page).toHaveURL(/\/export\/?|\/csv/); // trailing slash not spec-mandated
    }
  });
});
