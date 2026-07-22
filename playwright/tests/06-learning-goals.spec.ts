import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG } from "../fixtures/users";

// Bob starts with no goal progress on unit 2 (units.spec.ts only touches unit 1).
// Tests run serially so goal state accumulates predictably within this suite.
test.describe.serial("Learning goals (bob — unit 2)", () => {
  test("unachieved goal shows a mark button on the unit page", async ({ page }) => {
    await loginAs(page, USERS.bob);
    await page.goto(`/courses/${COURSE_SLUG}/units/2/`);

    // Goal mark buttons exist (○ circle button inside a form targeting /goals/)
    const goalBtn = page
      .locator('form[action*="/goals/"] [type="submit"]')
      .first();
    await expect(goalBtn).toBeVisible();
  });

  test("marking a goal redirects back and shows the goal as achieved", async ({ page }) => {
    await loginAs(page, USERS.bob);
    await page.goto(`/courses/${COURSE_SLUG}/units/2/`);

    const goalBtn = page
      .locator('form[action*="/goals/"] [type="submit"]')
      .first();
    await goalBtn.click();

    // Stay on the same unit page after POST-redirect
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units/2`));
    // At least one ✓ is now visible (the goal we just marked)
    await expect(page.locator("text=✓").first()).toBeVisible();
  });

  test("achieved goal state persists across page reloads", async ({ page }) => {
    await loginAs(page, USERS.bob);
    await page.goto(`/courses/${COURSE_SLUG}/units/2/`);

    // ✓ from the previous test should still be there after a fresh page load
    await expect(page.locator("text=✓").first()).toBeVisible();
  });

  test("marking all goals on a unit enables the Mark Complete button", async ({
    page,
  }) => {
    await loginAs(page, USERS.bob);
    await page.goto(`/courses/${COURSE_SLUG}/units/2/`);

    // Click every remaining unmarked goal button until none are left
    let remaining = page.locator('form[action*="/goals/"] [type="submit"]');
    while ((await remaining.count()) > 0) {
      await remaining.first().click();
      await expect(page).toHaveURL(
        new RegExp(`/courses/${COURSE_SLUG}/units/2`)
      );
      remaining = page.locator('form[action*="/goals/"] [type="submit"]');
    }

    // All goals done — "Mark Complete" button must now appear
    const completeBtn = page.locator('form[action*="/complete"] [type="submit"]');
    await expect(completeBtn).toBeVisible();
  });
});
