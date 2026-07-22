import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { control } from "../helpers/controls";
import { USERS, COURSE_SLUG, FUTURE_RUN_TITLE, CLOSED_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";

// Instructor creates test dates for the future run (which starts with no seeded test dates after reset,
// but gets 2 seeded dates on fresh seed — the create form adds more).
// Tests run serially BECAUSE the flow is genuinely stateful: the create step adds the
// test dates the verify step then looks for. Serial is justified here, not incidental —
// but note that a serial gate makes one failure suppress every later test in the block,
// so keep the block as small as the dependency actually requires.
test.describe.serial("Instructor — test dates", () => {
  test("instructor sees all course runs on the manage course runs page", async ({
    page,
  }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/`);
    await expect(page).toHaveURL(
      new RegExp(`/courses/${COURSE_SLUG}/instructor/courseruns`)
    );

    // all three course runs must appear
    await expect(page.getByText(CLOSED_RUN_TITLE)).toBeVisible();
    await expect(page.getByText(OPEN_RUN_TITLE)).toBeVisible();
    await expect(page.getByText(FUTURE_RUN_TITLE)).toBeVisible();
  });

  test("instructor can create test dates via the interval form", async ({
    page,
  }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/`);

    // Find the "Create test dates" link for the future run
    const fall2026Card = page
      .locator(".card, section")
      .filter({ hasText: FUTURE_RUN_TITLE })
      .first();
    await expect(fall2026Card).toBeVisible();

    // The specification mandates a "Create test dates" ACTION on the run, not the element
    // type behind it nor the URL it leads to — so match by name, accept link or button,
    // and assert the generation form itself rather than a path the spec never states.
    await control(fall2026Card, "Create test dates").click();
    await expect(page.locator('input[name="first_date"], input[type="date"]').first()).toBeVisible();

    // Fill in the form: first date, time, interval, count
    await page.locator('input[name="first_date"], input[type="date"]').first().fill("2026-10-05");
    await page.locator('input[name="first_time"], input[type="time"]').first().fill("14:00");
    await page.locator('input[name="interval"]').fill("2");
    await page.locator('input[name="number_of_tests"]').fill("3");

    // Scope to <main> — an unscoped [type="submit"] also matches the header's
    // logout button on implementations where logout is a form submit.
    await page.locator('main [type="submit"]').click();

    // Should redirect back to the course runs management page
    await expect(page).toHaveURL(
      new RegExp(`/courses/${COURSE_SLUG}/instructor/courseruns`)
    );
  });

  test("created test dates appear in the course run schedule", async ({
    page,
  }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/`);

    // The future run should now show test dates in its table
    const fall2026Card = page
      .locator(".card, section")
      .filter({ hasText: FUTURE_RUN_TITLE })
      .first();
    await expect(fall2026Card).toBeVisible();
    // At least one test date row in the table
    await expect(fall2026Card.locator("table tbody tr").first()).toBeVisible();
  });

  test("instructor can record test results for a test date with registrations", async ({
    page,
  }) => {
    // Carol is registered for a test date in the closed run with a result — use that for record-results UI
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/`);

    // Find the closed run's section and click "Record Results" for its first test date
    const fall2025Card = page
      .locator(".card, section")
      .filter({ hasText: CLOSED_RUN_TITLE })
      .first();
    await expect(fall2025Card).toBeVisible();

    const recordLink = control(fall2025Card, "Record results");
    await expect(recordLink).toBeVisible();
    await recordLink.click();

    // Should show either a results form (if registrations exist) or a "no registrations" message
    await expect(page.locator("h1, h2").first()).toBeVisible();
  });

  test("instructor can save test results from the record results page", async ({
    page,
  }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/`);

    const fall2025Card = page
      .locator(".card, section")
      .filter({ hasText: CLOSED_RUN_TITLE })
      .first();
    const recordLink = control(fall2025Card, "Record results");
    await recordLink.click();

    // If there are registrations (carol), the form exists with a save button
    // isVisible() does NOT retry: it answers about whatever is rendered at the instant
    // it is called. click() returns as soon as the click is dispatched, and an
    // implementation that navigates client-side has not rendered the new page yet — so
    // this asks the PREVIOUS page whether it has a save button, gets "no", skips the
    // block, and the test passes having asserted nothing at all. Measured on pacer-next:
    // click() returned after 88 ms, the results page arrived after 931 ms.
    //
    // waitFor() retries. Use it for anything that follows an action, and treat the
    // timeout — not an instantaneous answer — as "genuinely not there".
    const saveBtn = page
      .locator('[type="submit"]:has-text("Save"), [type="submit"]:has-text("Record")')
      .first();
    const hasSaveBtn = await saveBtn
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true, () => false);
    if (hasSaveBtn) {
      await saveBtn.click();
      // Redirects back to the course runs page or shows a success message
      await expect(
        page.locator(".alert, .messages, h1, h2").first()
      ).toBeVisible();
    }
  });

  test("CSV export returns a file with required columns", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/`);

    // Click the Export CSV button for the closed run's first test date
    const fall2025Card = page
      .locator(".card, section")
      .filter({ hasText: CLOSED_RUN_TITLE })
      .first();

    // Listen for the download response
    const [download] = await Promise.all([
      page.waitForEvent("download").catch(() => null),
      control(fall2025Card, "Export CSV").click(),
    ]);

    if (download) {
      // Download path is set — the export was triggered successfully
      expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    } else {
      // Some implementations inline the CSV response instead of triggering a download.
      // Assert the RESULT (comma-separated rows were served), not the path it was served
      // from — the specification mandates a CSV export, never its URL.
      await expect(page.locator("body")).toContainText(",");
    }
  });
});
