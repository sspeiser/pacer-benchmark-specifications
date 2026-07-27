import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG } from "../fixtures/users";

// Dave's request will be approved; Eve's will be rejected.
// Run serially so the DB changes from approve don't interfere with reject.
test.describe.serial("Instructor — access requests", () => {
  test("instructor sees pending access requests", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/requests/`);
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/instructor/requests`));
    // At least dave and eve's requests should be listed
    await expect(page.getByText(USERS.dave.email)).toBeVisible();
    await expect(page.getByText(USERS.eve.email)).toBeVisible();
  });

  test("instructor approves dave's request with normal pace", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/requests/`);

    // Find dave's row and submit the approve form with pace=normal
    const daveRow = page.locator("tr, li, .request-row").filter({ hasText: USERS.dave.email }).first();  // lint-ok: tolerant multi-selector (tr OR li OR .request-row) + email filter
    const paceSelect = daveRow.locator('select[name="pace"]');
    if (await paceSelect.isVisible()) {
      await paceSelect.selectOption("normal");
    }
    await daveRow.locator('form[action*="/approve"] [type="submit"], button[value="approve"]').click();

    // Dave's entry should be gone from the requests list
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/instructor`));
    await expect(page.getByText(USERS.dave.email)).not.toBeVisible();
  });

  test("dave can now access the course after being approved", async ({ page }) => {
    await loginAs(page, USERS.dave);
    await page.goto(`/courses/${COURSE_SLUG}/units/`);
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units`));
  });

  test("instructor rejects eve's request", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/requests/`);

    const eveRow = page.locator("tr, li, .request-row").filter({ hasText: USERS.eve.email }).first();  // lint-ok: tolerant multi-selector (tr OR li OR .request-row) + email filter
    await eveRow.locator('form[action*="/reject"] [type="submit"], button[value="reject"]').click();

    // Eve's entry should be gone
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/instructor`));
    await expect(page.getByText(USERS.eve.email)).not.toBeVisible();
  });

  test("eve still cannot access the course after rejection", async ({ page }) => {
    await loginAs(page, USERS.eve);
    await page.goto(`/courses/${COURSE_SLUG}/units/`);
    await expect(page).not.toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units`));
  });
});
