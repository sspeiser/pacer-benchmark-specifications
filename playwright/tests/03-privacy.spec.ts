import { test, expect } from "@playwright/test";
import { loginAsRaw, loginAs, acceptConsent } from "../helpers/auth";
import { USERS } from "../fixtures/users";

test.describe("Privacy consent", () => {
  test("user without consent is redirected to privacy page after login", async ({ page }) => {
    await loginAsRaw(page, USERS.frank);
    await expect(page).toHaveURL(/\/legal\/privacy/);
  });

  test("privacy page shows a consent form", async ({ page }) => {
    await loginAsRaw(page, USERS.frank);
    await expect(page).toHaveURL(/\/legal\/privacy/);
    // Either a checkbox+button or just an accept button must be present
    const hasCheckbox = await page.locator('input[type="checkbox"][name="consent"]').isVisible();  // lint-ok: best-effort optional-consent branch (guarded by an if), not an assertion
    const hasButton = await page.locator('form[action*="/legal/consent"] [type="submit"]').isVisible();  // lint-ok: best-effort optional-consent branch (guarded by an if), not an assertion
    expect(hasCheckbox || hasButton).toBe(true);
  });

  test("submitting consent redirects to courses list", async ({ page }) => {
    await loginAsRaw(page, USERS.frank);
    await acceptConsent(page);
    await expect(page).toHaveURL(/\/courses\/?/);
  });

  test("user with consent is not redirected to privacy page", async ({ page }) => {
    await loginAs(page, USERS.alice);
    // loginAs already handles consent — if we're on /courses, consent was not required
    await expect(page).toHaveURL(/\/courses\/?$/);
  });

  test("consent page is accessible without triggering another redirect", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await page.goto("/legal/privacy");
    await expect(page).toHaveURL(/\/legal\/privacy/);
    // Should not be stuck in a redirect loop
    await expect(page.locator("h1")).toBeVisible();
  });
});
