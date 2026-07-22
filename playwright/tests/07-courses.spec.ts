import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, COURSE_TITLE } from "../fixtures/users";

test.describe("Course access", () => {
  test("enrolled user sees course in the course list", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await expect(page).toHaveURL(/\/courses\/?$/);
    await expect(page.getByText(COURSE_TITLE)).toBeVisible();
  });

  test("course list link navigates to course overview", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.getByText(COURSE_TITLE).click();
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}`));
  });

  test("non-enrolled user visiting course is shown the request-access page", async ({ page }) => {
    await loginAs(page, USERS.dave);
    await page.goto(`/courses/${COURSE_SLUG}/`);
    // Should redirect to or render a request-access page
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}`));
    // The page should contain a request/access form or message — not the full course detail
    const requestIndicator = page.locator(
      "text=/request access|access request|Zugang beantragen/i"
    );
    await expect(requestIndicator).toBeVisible();
  });

  test("non-enrolled user can submit an access request", async ({ page }) => {
    await loginAs(page, USERS.dave);
    await page.goto(`/courses/${COURSE_SLUG}/request-access/`);

    // Scope to <main> — an unscoped [type="submit"] also matches the header's
    // logout button on implementations where logout is a form submit.
    const submitBtn = page.locator('main [type="submit"]');
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    // Should show success message or redirect back to course overview
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}`));
  });

  test("enrolled user can navigate to units list", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/units/`);
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units`));
    await expect(page.locator("h1, h2")).toContainText(/unit|einheit/i);
  });

  test("enrolled user can navigate to tests list", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);
    await expect(page).toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/tests`));
  });

  test("unenrolled user cannot access units list directly", async ({ page }) => {
    await loginAs(page, USERS.dave);
    await page.goto(`/courses/${COURSE_SLUG}/units/`);
    // Should be redirected away (to course overview / request-access / courses list)
    await expect(page).not.toHaveURL(new RegExp(`/courses/${COURSE_SLUG}/units`));
  });
});
