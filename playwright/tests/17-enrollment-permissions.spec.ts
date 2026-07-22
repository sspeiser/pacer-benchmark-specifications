import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE } from "../fixtures/users";
import { runIdByTitle } from "../helpers/courseRuns";

// specs/005-v0.4.3-enrollment-permissions
//
// Last of the four cohorts specifications.
//. Assumes specs/002 through /004: a run's enrollments page can enroll,
// remove and move a participant. This spec covers the one remaining
// requirement — only an instructor of the course (or a staff user) may use
// those controls.

test.describe("Enrollment changes are limited to instructors", () => {
  // --- R1: only instructors can change enrollments ---

  test("a non-instructor participant cannot change enrollments and is told so", async ({ page }) => {
    // Reach the enrollments page id as staff, then visit it as a participant.
    await loginAs(page, USERS.instructor);
    const id = await runIdByTitle(page, COURSE_SLUG, CLOSED_RUN_TITLE);

    await loginAs(page, USERS.pam);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${id}/enrollments/`);
    await expect(page.locator("body")).toContainText("Only instructors can change enrollments.");
    await expect(page.locator('select[name="course_user_id"]')).toHaveCount(0);
  });
});
