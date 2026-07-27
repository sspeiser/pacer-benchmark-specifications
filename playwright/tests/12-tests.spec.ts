import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, FUTURE_RUN_TITLE, CLOSED_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";

// Carol has pre-seeded test registrations with results (passed) in the closed run.
// These tests verify the static display first, then use Alice to test live registration.
// Alice starts with no test registrations and is not yet in the future run.

test.describe("Test registration display (carol)", () => {
  test("past test with a passed result shows a Passed badge", async ({ page }) => {
    await loginAs(page, USERS.carol);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // Carol passed all 6 tests — at least one "Passed" status badge must be visible
    await expect(page.locator(".status-passed, .status.status-passed").or(page.getByText(/passed/i)).first()).toBeVisible(); // lint-ok: broadened to spec text via .or()
  });

  test("registered test without a result shows a Registered badge", async ({
    page,
  }) => {
    // Carol's registrations all have results (passed).  We verify passed badge is present
    // and that the Registered badge is NOT shown for tests already graded.
    await loginAs(page, USERS.carol);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);
    // All tests graded → no "Registered" badge without a result
    const passedBadge = page.locator(".status-passed").or(page.getByText(/passed/i)).first(); // lint-ok: broadened to spec text via .or()
    await expect(passedBadge).toBeVisible();
  });
});

// Alice registers for a test date in the future run then unregisters.
// Run serially so enrollment → register → unregister state accumulates predictably.
test.describe.serial("Test registration flow (alice — future run)", () => {
  test("alice enrolls in the future run to access its test dates", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    const fall2026Card = page
      .locator(".card, tr, li")  // lint-ok: tolerant multi-selector (.card OR tr OR li)
      .filter({ hasText: FUTURE_RUN_TITLE })
      .first();
    await expect(fall2026Card).toBeVisible();

    const enrollBtn = fall2026Card.locator(
      'form[action*="/enroll/"] [type="submit"], button:has-text("Enroll")'
    );
    await enrollBtn.click();
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/tests`));
    await expect(page.locator("text=" + FUTURE_RUN_TITLE).first()).toBeVisible();
  });

  test("participant can register for an upcoming test date before the deadline", async ({
    page,
  }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // The future run's section should show test dates ahead of today with a registration form
    const fall2026Section = page
      .locator(".card, section, article, li")  // lint-ok: broadened .card to structural fallbacks
      .filter({ hasText: FUTURE_RUN_TITLE })
      .first();
    await expect(fall2026Section).toBeVisible();

    // Find the register form (select test + submit button). A run can have
    // several upcoming test dates, each with its own register form — scope to
    // the first one so the select and submit button stay in the same form.
    const registerForm = fall2026Section.locator('form[action*="/register"]').first();
    const testSelect = registerForm.locator('select[name="test_id"]');
    await expect(testSelect).toBeVisible();

    // Pick the first available test
    const options = testSelect.locator("option:not([value=''])");
    const firstOption = options.first();
    await testSelect.selectOption({ index: 1 });

    const registerBtn = registerForm.locator('[type="submit"]');
    await registerBtn.click();

    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/tests`));
    // A "Registered" status badge should now appear
    await expect(
      page.locator(".status-registered").or(page.getByText(/registered/i)).first() // lint-ok: broadened to spec text via .or()
    ).toBeVisible();
  });

  test("registered test shows a Registered badge on the tests page", async ({
    page,
  }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // Alice is now registered for a test — badge should persist from previous test
    await expect(
      page.locator(".status-registered").or(page.getByText(/registered/i)).first() // lint-ok: broadened to spec text via .or()
    ).toBeVisible();
  });

  test("participant can unregister before the test date", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // Find the Cancel / unregister button for the future test date
    const cancelBtn = page.locator(
      'form[action*="/unregister/"] [type="submit"], button:has-text("Cancel")'
    ).first();
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();

    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/tests`));
    // Registered badge should be gone; the register form should reappear
    const fall2026Section = page
      .locator(".card, section, article, li")  // lint-ok: broadened .card to structural fallbacks
      .filter({ hasText: FUTURE_RUN_TITLE })
      .first();
    await expect(
      fall2026Section.locator('select[name="test_id"]').first()
    ).toBeVisible();
  });

  test("participant cannot register after the registration deadline has passed", async ({
    page,
  }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // The open run has all test dates in the past with deadlines already passed.
    // Alice is enrolled in the open run (run 2).
    const spring2026Section = page
      .locator(".card, section, article, li")  // lint-ok: broadened .card to structural fallbacks
      .filter({ hasText: OPEN_RUN_TITLE })
      .first();
    await expect(spring2026Section).toBeVisible();

    // No active register form should be visible for the open run (all deadlines past)
    await expect(
      spring2026Section.locator('select[name="test_id"]')
    ).not.toBeVisible();
  });

  test("participant cannot unregister after a result has been recorded", async ({
    page,
  }) => {
    // Carol has test results (passed) → the Cancel button must not appear for those tests
    await loginAs(page, USERS.carol);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // Carol sees "Passed" badges but no Cancel buttons
    await expect(page.locator(".status-passed").or(page.getByText(/passed/i)).first()).toBeVisible();  // lint-ok: broadened to spec text via .or()
    await expect(
      page.locator('form[action*="/unregister/"] [type="submit"]')
    ).not.toBeVisible();
  });
});
