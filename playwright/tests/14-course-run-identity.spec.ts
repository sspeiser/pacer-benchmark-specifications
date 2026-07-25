import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE } from "../fixtures/users";
import { createRun, gotoRunsList, runRow, runIdByTitle } from "../helpers/courseRuns";

// specs/002-v0.4.0-course-run-identity
//
// First of the four cohorts specifications. This
// one covers only: a course run's identity attributes and status, its
// create/edit/list pages, and the migration that brings a pre-existing run
// into the new shape. It does not touch the run's own overview,
// test-dates-as-reached-from-the-overview, enrollments, navigation, multi-run
// enrollment or permissions — those are specs/003 through /005.
//
// NOT describe.serial: each test establishes its own state (creating the runs
// it needs under a unique title) and asserts one thing, so a failure names one
// requirement and never hides the others. The suite runs in file order with a
// single worker, so runs a test creates cannot perturb assertions above it.

test.describe("Course runs become identity-bearing, addressable entities", () => {
  // --- R1, R2: identity attributes and status badge, shown in the list ---

  test("a run created through the form shows its identity attributes and status badge", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R1 Alpha", semester: "2027-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });
    await expect(page.locator("body")).toContainText("Course run created.");

    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    const row = runRow(page, "R1 Alpha");
    await expect(row).toContainText("2027-WS");
    await expect(row).toContainText("BIF");
    await expect(row).toContainText("PRO-1");
    await expect(row).toContainText("iris");
    await expect(row).toContainText("Active");
  });

  // --- R4: created/edited through ordinary pages, not the admin ---

  test("editing a run through the form changes what the list shows — no admin screen", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R8 Editable", semester: "2027-SS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });

    const id = await runIdByTitle(page, COURSE_SLUG, "R8 Editable");
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${id}/edit/`);
    await page.locator('input[name="semester"]').fill("2028-WS");
    // Submit the edit form itself (the one holding the semester field), not the
    // first submit in <main> — see createRun's note on why the position locator
    // false-failed correct builds intermittently.
    await page.locator('form:has(input[name="semester"]) [type="submit"]').first().click();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toContainText("Course run updated.");

    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await expect(runRow(page, "R8 Editable")).toContainText("2028-WS");
  });

  test("a semester in the wrong format is rejected and the run is not created", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R8 BadSemester", semester: "Spring2026", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });
    await expect(page.locator("body")).toContainText("Semester must look like 2026-WS or 2026-SS.");

    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await expect(runRow(page, "R8 BadSemester")).toHaveCount(0);
  });

  // --- R3: list default is every run of the course; sorted semester-descending ---

  test("the list shows every run by default and the status filter narrows it", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R5 Some Active", semester: "2041-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });
    await createRun(page, COURSE_SLUG, {
      title: "R5 Some Demo", semester: "2041-SS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "demo",
    });

    // The bare list URL — no query params at all — shows every run: the Active
    // one, the Demo one, and the pre-existing Completed run (assigned to nobody).
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/`);
    await expect(runRow(page, "R5 Some Active")).toBeVisible();
    await expect(runRow(page, "R5 Some Demo")).toBeVisible();
    await expect(runRow(page, CLOSED_RUN_TITLE)).toBeVisible(); // Completed after migration

    // Narrowing the status filter to Active hides the Demo and Completed runs.
    await gotoRunsList(page, COURSE_SLUG, { status: "active", scope: "all" });
    await expect(runRow(page, "R5 Some Active")).toBeVisible();
    // Absence checks use the un-narrowed row locator (not runRow's .first()), so
    // toHaveCount(0) asserts that NO row matches, not merely that a first one is absent.
    await expect(page.locator("table tbody tr").filter({ hasText: "R5 Some Demo" })).toHaveCount(0);
    await expect(page.locator("table tbody tr").filter({ hasText: CLOSED_RUN_TITLE })).toHaveCount(0);
  });

  test("the list is sorted by semester descending", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R5 Sort Earlier", semester: "2043-SS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });
    await createRun(page, COURSE_SLUG, {
      title: "R5 Sort Later", semester: "2043-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });

    await loginAs(page, USERS.iris);
    await gotoRunsList(page, COURSE_SLUG);
    // Row order verifies the sort; read whole rows by their unique titles rather
    // than a fixed column index or a table id the spec does not mandate.
    const rows = await page.locator("table tbody tr").allTextContents();
    const later = rows.findIndex((t) => t.includes("R5 Sort Later"));
    const earlier = rows.findIndex((t) => t.includes("R5 Sort Earlier"));
    expect(later).toBeGreaterThanOrEqual(0);
    expect(earlier).toBeGreaterThanOrEqual(0);
    expect(later, "2043-WS must sort before 2043-SS (semester descending)").toBeLessThan(earlier);
  });

  // --- R6: instructor candidates are staff users plus the course's instructors ---

  test("the instructor select offers a staff user who is not a course instructor", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/new/`);
    const select = page.locator('select[name="instructor"]');
    // stan has the staff role but is a participant, not a course instructor —
    // the old "course instructors only" rule would have left him out.
    await expect(select.locator('option', { hasText: "stan" })).toHaveCount(1);
    // The course's own instructors are offered too (iris is a course instructor).
    await expect(select.locator('option', { hasText: "iris" })).toHaveCount(1);
  });

  // --- R7: Demo runs are exempt from the semester format rule ---

  test("a Demo run accepts a semester that does not match the format", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R14 Demo Semester", semester: "2026", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "demo",
    });
    await expect(page.locator("body")).toContainText("Course run created.");
    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await expect(runRow(page, "R14 Demo Semester")).toBeVisible();

    // The very same semester on a non-Demo (Active) run is still rejected.
    await createRun(page, COURSE_SLUG, {
      title: "R14 Active Semester", semester: "2026", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });
    await expect(page.locator("body")).toContainText("Semester must look like 2026-WS or 2026-SS.");
    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await expect(runRow(page, "R14 Active Semester")).toHaveCount(0);
  });

  // --- Existing data: migration sets status and leaves identity "needs review" ---

  test("a pre-existing run is Completed with a needs-review indicator after migration", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    const row = runRow(page, CLOSED_RUN_TITLE); // its offering period has ended
    await expect(row).toContainText("Completed");
    await expect(row).toContainText("Needs review");
  });

  test("filling a needs-review run's attributes clears the indicator", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    // A run created with no identity attributes shows "Needs review".
    await createRun(page, COURSE_SLUG, { title: "R-Partial", status: "active" });
    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await expect(runRow(page, "R-Partial")).toContainText("Needs review");

    // Editing it to set the attributes clears the indicator on its row.
    const id = await runIdByTitle(page, COURSE_SLUG, "R-Partial");
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${id}/edit/`);
    await page.locator('input[name="semester"]').fill("2029-WS");
    await page.locator('select[name="study_program"]').selectOption("BIF");
    await page.locator('select[name="course_level"]').selectOption("PRO-1");
    await page.locator('select[name="instructor"]').selectOption({ label: "iris" });
    // Submit the edit form itself, not `main [type="submit"].first()` (position
    // locator) — this test's high flakiness, even for Opus, was that wrong-button click.
    await page.locator('form:has(input[name="semester"]) [type="submit"]').first().click();
    await page.waitForLoadState("networkidle");

    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await expect(runRow(page, "R-Partial")).not.toContainText("Needs review");
  });
});
