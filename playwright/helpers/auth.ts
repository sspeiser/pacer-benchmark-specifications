import { Page, expect } from "@playwright/test";

type Credentials = { email: string; password: string };

/**
 * Navigate to the login page, logging out first if a previous test on this
 * page already authenticated as someone else. Some implementations redirect
 * an already-authenticated visitor away from /accounts/login (avoiding a
 * login/logout button collision elsewhere), which means the login form
 * never appears unless the old session is cleared first.
 */
async function goToFreshLoginPage(page: Page): Promise<void> {
  await page.goto("/accounts/login");
  if (await page.locator('input[type="email"]').isVisible().catch(() => false)) {
    return;
  }
  await logout(page).catch(() => {});
  await page.goto("/accounts/login");
}

/**
 * Submit the currently-filled login form and wait for it to settle.
 * Next.js (Server Actions) doesn't trigger a browser-level navigation that
 * Playwright's click() auto-waits for — it's an async fetch under the hood,
 * so returning immediately after click() risks a caller's next page.goto()
 * racing (and cancelling) the in-flight login. waitForLoadState covers both
 * outcomes (redirect on success, re-rendered form with an error on failure).
 */
async function submitLoginForm(page: Page): Promise<void> {
  await page.locator('[type="submit"]').click();
  await page.waitForLoadState("networkidle");
}

/**
 * Log in as the given user. Handles the consent redirect automatically —
 * if the implementation sends us to /legal/privacy first, we accept and
 * continue. After this returns, the page is on /courses/ (or /courses).
 */
export async function loginAs(page: Page, user: Credentials): Promise<void> {
  await goToFreshLoginPage(page);

  // The field's name attribute varies (some implementations call it
  // "username", others "email") but every one of them renders it as
  // type="email", so target by type rather than by name.
  await page.locator('input[type="email"]').fill(user.email);
  await page.locator('input[type="password"]').fill(user.password);
  await submitLoginForm(page);

  // If redirected to the privacy/consent page, accept it.
  if (page.url().includes("/legal/privacy")) {
    await acceptConsent(page);
  }
}

/**
 * Log in, but do NOT auto-accept consent. Returns after the form is
 * submitted — useful for testing the consent redirect itself.
 */
export async function loginAsRaw(page: Page, user: Credentials): Promise<void> {
  await goToFreshLoginPage(page);
  await page.locator('input[type="email"]').fill(user.email);
  await page.locator('input[type="password"]').fill(user.password);
  await submitLoginForm(page);
}

/**
 * Submit the privacy-consent form on the current page. Tolerates both shapes
 * the form is known to take: an explicit checkbox plus a submit button, or a
 * bare accept button.
 */
export async function acceptConsent(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/legal\/privacy/);

  // Some implementations show a checkbox; others just a button.
  const checkbox = page.locator('input[type="checkbox"][name="consent"]');
  if (await checkbox.isVisible()) {
    await checkbox.check();
  }

  // Submit — target the button inside the consent form specifically.
  // See submitLoginForm for why we wait for the async action to settle.
  await page.locator('form[action*="/legal/consent"] [type="submit"]').click();
  await page.waitForLoadState("networkidle");
}

/** Log out via the logout link/button. Lands on login page. */
export async function logout(page: Page): Promise<void> {
  // Logout lives in the nav either as a POST form or as a plain link.
  // Try the form first, fall back to the link.
  const logoutForm = page.locator('form[action*="logout"]');
  if (await logoutForm.isVisible()) {
    await logoutForm.locator('[type="submit"]').click();
  } else {
    await page.locator('a[href*="logout"]').click();
  }
  await expect(page).toHaveURL(/\/accounts\/login/);
}
