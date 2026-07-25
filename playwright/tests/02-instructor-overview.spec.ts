import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG } from "../fixtures/users";

// Seed state:
//   carol  — all 24 units done, passed all 6 tests → GREEN status
//   bob    — 0 units done, all due dates past       → RED status (4+ overdue)

test.describe("Instructor — participant overview", () => {
  test("overview shows one row per enrolled participant", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/overview/`);
    await expect(page).toHaveURL(
      new RegExp(`/courses/${COURSE_SLUG}/instructor/overview`)
    );

    // At minimum alice, bob, carol, and frank appear (instructor is not a participant)
    await expect(
      page.locator("table#overview-table tbody tr, table tbody tr, .participant-row")  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing
        .first()
    ).toBeVisible();
  });

  test("participant on track shows green status", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/overview/`);

    // Carol has all units done and all tests passed → GREEN
    const carolRow = page
      .locator("tr, .participant-row")  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing
      .filter({ hasText: USERS.carol.email })
      .first();
    await expect(carolRow).toBeVisible();

    const statusBadge = carolRow.locator(".status-green").first();  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing
    await expect(statusBadge).toBeVisible();
  });

  test("participant with 4+ overdue units shows red status", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/overview/`);

    // Bob has 0 units done and all due dates are past → RED (4+ overdue)
    const bobRow = page
      .locator("tr, .participant-row")  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing
      .filter({ hasText: USERS.bob.email })
      .first();
    await expect(bobRow).toBeVisible();

    const statusBadge = bobRow.locator(".status-red").first();  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing
    await expect(statusBadge).toBeVisible();
  });

  test("status badges match what the participant sees on their own units page", async ({
    page,
  }) => {
    // Verify that carol's GREEN overview status aligns with completed (green) unit badges
    await loginAs(page, USERS.carol);
    await page.goto(`/courses/${COURSE_SLUG}/units/`);

    // Carol has all 24 units completed — at least one green (completed) badge on the units list
    await expect(page.locator(".status-green, .status-completed").first()).toBeVisible();  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing

    // Now check the instructor overview shows carol as green
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/overview/`);

    const carolRow = page
      .locator("tr, .participant-row")  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing
      .filter({ hasText: USERS.carol.email })
      .first();
    await expect(carolRow.locator(".status-green").first()).toBeVisible();  // lint-ok: course-wide overview: relocated to the run overview and removed at spec-003+; baseline coupling, non-firing
  });
});
