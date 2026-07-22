import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG } from "../fixtures/users";

// Seed state: instructor sees alice (normal), bob (sprint), carol (normal), frank (normal) as participants.
// Tests run serially because pace change and removal are state changes.
test.describe.serial("Instructor — participants", () => {
  test("instructor sees enrolled participants in the participants list", async ({
    page,
  }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/participants/`);
    await expect(page).toHaveURL(
      new RegExp(`/courses/${COURSE_SLUG}/instructor/participants`)
    );

    // At least alice and bob must be listed
    await expect(page.getByText(USERS.alice.email)).toBeVisible();
    await expect(page.getByText(USERS.bob.email)).toBeVisible();
  });

  test("instructor can change a participant's pace", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/participants/`);

    // Bob is currently sprint; change him to normal via the pace select
    const bobRow = page
      .locator("tr")
      .filter({ hasText: USERS.bob.email })
      .first();
    await expect(bobRow).toBeVisible();

    const paceSelect = bobRow.locator('select[name="pace"]');
    await expect(paceSelect).toBeVisible();
    await paceSelect.selectOption("normal");

    // The form submits on change (onchange="this.form.submit()") or via explicit submit
    // If the select's form isn't auto-submitted, click the submit button
    const submitBtn = bobRow.locator('[type="submit"]').first();
    if (await submitBtn.isVisible()) {
      await submitBtn.click();
    }

    await expect(page).toHaveURL(
      new RegExp(`/courses/${COURSE_SLUG}/instructor`)
    );

    // Reload participants page to verify change persisted
    await page.goto(`/courses/${COURSE_SLUG}/instructor/participants/`);
    const bobRowAfter = page
      .locator("tr")
      .filter({ hasText: USERS.bob.email })
      .first();
    const paceAfter = bobRowAfter.locator('select[name="pace"]');
    await expect(paceAfter).toHaveValue("normal");
  });

  test("instructor can remove a participant from the course", async ({
    page,
  }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/participants/`);

    // Remove frank (who has no consent, safe to remove for testing)
    const frankRow = page
      .locator("tr")
      .filter({ hasText: USERS.frank.email })
      .first();
    await expect(frankRow).toBeVisible();

    // Dismiss the confirm dialog automatically
    page.on("dialog", (dialog) => dialog.accept());

    await frankRow
      .locator('form[action*="/remove/"] [type="submit"]')
      .click();

    await expect(page).toHaveURL(
      new RegExp(`/courses/${COURSE_SLUG}/instructor`)
    );
  });

  test("removed participant no longer appears in the participants list", async ({
    page,
  }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/participants/`);

    // Frank was removed in the previous test
    await expect(page.getByText(USERS.frank.email)).not.toBeVisible();
  });

  test("removed participant loses access to the course", async ({ page }) => {
    // Frank was removed — he should no longer be able to access the units page
    await loginAs(page, USERS.frank);
    // Frank also has no consent, so after removal he can't access units
    await page.goto(`/courses/${COURSE_SLUG}/units/`);
    await expect(page).not.toHaveURL(
      new RegExp(`/courses/${COURSE_SLUG}/units`)
    );
  });
});
