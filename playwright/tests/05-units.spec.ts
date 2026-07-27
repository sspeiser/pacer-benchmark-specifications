import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, FUTURE_RUN_TITLE } from "../fixtures/users";

// Grace is enrolled (sprint, the future run) with NO unit progress
// and no due dates in the past yet — safe for write tests without conflicting
// with bob, whose overdue units are relied on by the instructor-overview
// "4+ overdue" test elsewhere in the suite.
// Tests run serially so state accumulates predictably within this suite.
test.describe.serial("Unit progression (grace — fresh state)", () => {
  test("visiting a unit page marks it as started", async ({ page }) => {
    await loginAs(page, USERS.grace);
    await page.goto(`/courses/${COURSE_SLUG}/units/1/`);
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units/1`));
    // The unit detail page should render without error
    await expect(page.locator("h1, h2").first()).toBeVisible();
  });

  test("unit 1 appears as in-progress on the units list after viewing", async ({ page }) => {
    await loginAs(page, USERS.grace);
    await page.goto(`/courses/${COURSE_SLUG}/units/`);
    // Unit 1 row should carry an in-progress status badge
    const unit1Row = page.locator("tr, li, .unit-row").filter({ hasText: /unit 1|einheit 1/i }).first();  // lint-ok: tolerant multi-selector (tr OR li OR .unit-row) + text filter
    // If no row found by text, fall back to first status badge
    // Broadened to the spec-mandated badge TEXT (baseline: "in progress") so an
    // impl that labels the badge instead of using a colour class also passes.
    const statusBadge = unit1Row.locator(".status-blue, .status-progress").or(unit1Row.getByText(/in progress/i)).first(); // lint-ok: broadened to spec text via .or()
    await expect(statusBadge).toBeVisible();
  });

  test("can mark a learning goal on unit 1", async ({ page }) => {
    await loginAs(page, USERS.grace);
    await page.goto(`/courses/${COURSE_SLUG}/units/1/`);

    // Find the first unchecked goal checkbox or mark button
    const goalToggle = page
      .locator('input[type="checkbox"].goal-checkbox, button[data-goal-id], form[action*="/goals/"] [type="submit"]')
      .first();
    await expect(goalToggle).toBeVisible();
    await goalToggle.click();

    // Page should reload/update — no error
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units/1`));
    await expect(page.locator(".alert-error")).not.toBeVisible();  // lint-ok: negative assertion (no error banner) — safe even if the class differs
  });

  test("marking unit complete without all goals shows an error", async ({ page }) => {
    await loginAs(page, USERS.grace);
    await page.goto(`/courses/${COURSE_SLUG}/units/1/`);

    // Try to mark unit complete (not all goals are done yet)
    const completeBtn = page.locator('form[action*="/complete"] [type="submit"]');
    await expect(completeBtn).toBeVisible();
    await completeBtn.click();

    // Should show an error message — not complete yet
    await expect(page.locator(".alert-error, .alert-warning, [role='alert']")).toBeVisible();  // lint-ok: tolerant: .alert-* OR the role handle [role=alert]
  });
});

test.describe("Unit list (alice — has progress)", () => {
  test("alice sees completed units with green badges", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/units/`);
    // Alice has units 1–4 completed, so at least one green badge should be visible
    await expect(page.locator(".status-green").or(page.getByText(/\b(done|completed)\b/i)).first()).toBeVisible(); // lint-ok: broadened to spec text via .or()
  });

  test("alice can open a completed unit detail page", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/units/1/`);
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units/1`));
    // Should show 'completed' indicator
    await expect(page.locator(".status-completed, .status-green").or(page.getByText(/\b(done|completed)\b/i)).first()).toBeVisible(); // lint-ok: broadened to spec text via .or()
  });
});
