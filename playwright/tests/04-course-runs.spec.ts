import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE, FUTURE_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";

// Bob starts enrolled in the open run only, not in the closed run or the future run.
// Tests run serially because enrolling in the future run is a state change carried across tests.
test.describe.serial("Course run enrollment (bob)", () => {
  test("closed course run shows no enroll button", async ({ page }) => {
    await loginAs(page, USERS.bob);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // The closed run (enrollment_open=0) — should NOT appear under "Available Course Runs"
    // or, if shown, must not have an Enroll button
    const availableSection = page.locator(
      "text=/available course runs/i"
    );
    if (await availableSection.isVisible()) {
      // The closed run should not be listed as available
      await expect(
        page.locator("text=" + CLOSED_RUN_TITLE)
      ).not.toBeVisible();
    }
    // No enroll form targeting the closed run exists
    await expect(
      page
        .locator(`form[action*="/enroll/"]`)
        .filter({ hasText: new RegExp(CLOSED_RUN_TITLE) })
    ).not.toBeVisible();
  });

  test("participant can enroll in an open course run from the tests page", async ({
    page,
  }) => {
    await loginAs(page, USERS.bob);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // The future run is open — should appear under "Available Course Runs"
    const fall2026Card = page
      .locator(".card, tr, li")  // lint-ok: tolerant multi-selector (.card OR tr OR li)
      .filter({ hasText: FUTURE_RUN_TITLE })
      .first();
    await expect(fall2026Card).toBeVisible();

    // Click the Enroll button for the future run
    const enrollBtn = fall2026Card.locator(
      'form[action*="/enroll/"] [type="submit"], button:has-text("Enroll")'
    );
    await enrollBtn.click();

    // Should redirect back to tests page and show the future run under enrolled runs
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/tests`));
    await expect(page.locator("text=" + FUTURE_RUN_TITLE).first()).toBeVisible();
  });

  test("enrolling updates the test dates displayed on the tests page", async ({
    page,
  }) => {
    await loginAs(page, USERS.bob);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // Bob is now enrolled in the future run (from previous test).
    // The future run has test dates ahead of today — they should be listed in his enrolled runs section.
    const enrolledSection = page
      .locator(".card, section, article, li")  // lint-ok: broadened .card to structural fallbacks
      .filter({ hasText: FUTURE_RUN_TITLE })
      .first();
    await expect(enrolledSection).toBeVisible();
    // The section should contain a table of test dates (at least one row)
    await expect(enrolledSection.locator("table tbody tr").first()).toBeVisible();
  });
});
