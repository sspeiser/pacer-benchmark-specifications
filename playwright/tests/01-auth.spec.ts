import { test, expect } from "@playwright/test";
import { loginAs, loginAsRaw, logout } from "../helpers/auth";
import { USERS } from "../fixtures/users";

test.describe("Authentication", () => {
  test("login with valid credentials redirects to course list", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await expect(page).toHaveURL(/\/courses\/?$/);
  });

  test("login with wrong password stays on login page with error", async ({ page }) => {
    await page.goto("/accounts/login");
    await page.locator('input[type="email"]').fill(USERS.alice.email);
    await page.locator('input[type="password"]').fill("wrongpassword");
    await page.locator('[type="submit"]').click();

    await expect(page).toHaveURL(/\/accounts\/login/);
    // All implementations show some form of error message
    await expect(page.locator(".alert-error, .alert.alert-danger, [role='alert']")).toBeVisible();  // lint-ok: tolerant: .alert-error OR the role handle [role=alert]
  });

  test("accessing protected page without login redirects to login", async ({ page }) => {
    await page.goto("/courses/");
    await expect(page).toHaveURL(/\/accounts\/login/);
  });

  test("logout redirects to login page", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await logout(page);
    await expect(page).toHaveURL(/\/accounts\/login/);
  });

  test("after logout, protected page redirects to login again", async ({ page }) => {
    await loginAs(page, USERS.alice);
    await logout(page);
    await page.goto("/courses/");
    await expect(page).toHaveURL(/\/accounts\/login/);
  });
});
