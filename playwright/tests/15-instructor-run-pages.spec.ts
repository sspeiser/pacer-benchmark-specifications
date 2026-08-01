import { test, expect } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";
import {
  createRun,
  gotoRunsList,
  runRow,
  overviewRow,
  runIdByTitle,
  gotoRunOverview,
  gotoRunTestDates,
  gotoRunEnrollments,
  instructorMenuEntryNames,
  control,
} from "../helpers/courseRuns";

// specs/003-v0.4.1-instructor-run-pages
//
// Second of the four cohorts specifications. Assumes specs/002
// (14-course-run-identity.spec.ts): runs already have identity, status, and
// create/edit/list pages. This spec adds
// instructor-scoped navigation and each run's own overview, relocating the
// existing test-dates/schedule/enrollments pages under it. It does not touch
// multi-run enrollment, cross-run progress, or enrollment permissions — those
// are specs/004 and /006.
//
// Several tests below (marked NEW) do not come from the original spec-002
// suite as their own test: that spec bundled "the overview shows this run's
// title/instructor/badge" into the same test as run creation, never isolated
// "the overview shows only this run's participants" from the multi-run-count
// assertion, never tested "Remove from run" on its own, and never asserted
// directly on the list's View action. Splitting the work this way means each
// of those needs its own coverage, so this spec is verifiable on its own
// before specs/004 and /006 exist. See specs/003's spec.md, "Newly added
// tests", for the full accounting.
//
// Ordering note: the enroll/remove test below enrolls and then removes `pam`,
// leaving her back in "no run" — the same state specs/004's multi-run test
// (16-multi-run-enrollment.spec.ts) expects to find her in. Playwright runs
// test files in filename order by default, so 15 always completes before 16.

test.describe("Instructor-scoped navigation and the run's own overview", () => {
  // --- R1: menu offers each Active assigned run; no instructor Overview entry ---

  test("the instructor menu links to each Active assigned run and has no Overview entry", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R4 Menu", semester: "2040-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });

    await loginAs(page, USERS.iris);
    await page.goto(`/courses/${COURSE_SLUG}/instructor/`);

    // A direct menu entry, labelled with the run's title, linking to that run's
    // overview. Located by accessible name + destination (both spec-mandated),
    // not by a sidebar CSS class the spec never names.
    const entry = control(page, "R4 Menu");
    await expect(entry).toBeVisible();
    await expect(entry).toHaveAttribute("href", /\/courseruns\/\d+\/overview\/?$/);

    // The former instructor "Overview" entry is gone. Scoped to "the instructor
    // section of the left-hand course menu" (spec 003, Navigation) itself --
    // NOT the whole page, which also carries the application's own, unrelated,
    // always-present course-wide navigation tab to the course home page. See
    // instructorMenuEntryNames' doc: a page-wide check here only ever happened
    // to pass for the reference build by coincidence of that unrelated tab's
    // label, and separately failed a build (go) whose instructor menu was
    // actually correct. This is what R1 means by "no Overview entry": within
    // the instructor menu, not anywhere on the page.
    const menu = await instructorMenuEntryNames(page);
    expect(menu, `instructor menu entries: ${JSON.stringify(menu)}`).not.toContain("Overview");
  });

  // --- R2 (NEW): the overview shows the run's title, instructor and status badge ---

  test("a run's overview shows its title, instructor and status badge", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R2 Overview", semester: "2047-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });

    await gotoRunOverview(page, COURSE_SLUG, "R2 Overview");
    // The heading is the manually-entered title, never an auto-composed label.
    // Located by heading role, not a hard-coded <h1> tag the spec never pins.
    await expect(page.getByRole("heading", { name: "R2 Overview", exact: true })).toBeVisible();
    await expect(page.locator("body")).toContainText("iris");
    await expect(page.locator("body")).toContainText("Active");
  });

  // --- R2 (NEW): the overview lists exactly this run's enrolled participants ---

  test("a run's overview lists exactly its own enrolled participants", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    // bob is enrolled in the open run only (baseline fixture) — a clean,
    // already-single-run negative case that needs no new fixture data.
    await gotoRunOverview(page, COURSE_SLUG, OPEN_RUN_TITLE);
    await expect(overviewRow(page, USERS.bob.email)).toBeVisible();

    await gotoRunOverview(page, COURSE_SLUG, CLOSED_RUN_TITLE);
    await expect(overviewRow(page, USERS.bob.email)).toHaveCount(0);
  });

  // --- R2 (NEW): the per-run overview shows each participant's overall Status ---
  //
  // Relocated here from the course-wide instructor overview (baseline test 02),
  // which spec 003 supersedes: the per-participant Status the course-wide page
  // showed "before" is now scoped to one run's roster (spec 003 R2). Requiring
  // the old course-wide page at /instructor/overview/ false-failed a build that
  // correctly relocated it (measured: sonnet spec-003, go/django/fastapi). The
  // Status is matched by the exact vocabulary the SPEC mandates — "On track",
  // "Behind" or "At risk" — never by a CSS class (.status-green) the spec never
  // names; a status badge located by colour class encodes the reference's markup.

  test("a run's overview shows each participant's overall Status", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    // carol is enrolled in the closed run (baseline fixture) with a full record.
    await gotoRunOverview(page, COURSE_SLUG, CLOSED_RUN_TITLE);
    const carolRow = overviewRow(page, USERS.carol.email);
    await expect(carolRow).toBeVisible();
    // Spec 003 R2 mandates an overall Status badge reading exactly one of these.
    // (Which one is schedule-derived and not pinned here — spec 004 R3 notes it
    // may differ per run — so assert the mandated vocabulary is present, not a
    // specific value.)
    //
    // NO \b HERE, and it must not come back. This is matched against the ROW's
    // concatenated text, and a row has no whitespace between sibling <td>s in a
    // JSX build. Spec 008 puts a numeric column (Days since last attended) next
    // to Status, with a cell between them that is empty for carol per the spec, so
    // the row text runs "...280On track": correct badge, correct cell, and \b fails
    // because 0 and O are both word characters. Template stacks kept the newline and
    // passed; a React build did not. Measured on pacer-next spec-008, three runs.
    // See findings/2026-07-31-specs-006-008-audit.md.
    //
    // Locating the Status CELL by a column header would be the tighter assertion but
    // is not available: spec 003 mandates the badge per row, not a column headed
    // "Status", and asserting a header the spec never asks for is the same class of
    // defect this replaces.
    await expect(carolRow).toContainText(/(On track|Behind|At risk)/);
  });

  // --- R3: a run's test-dates page lists dates with record/export and generate ---

  test("a run's test-dates page lists its dates with record, export and generate", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await gotoRunTestDates(page, COURSE_SLUG, CLOSED_RUN_TITLE);

    await expect(page.locator("table tbody tr").first()).toBeVisible();
    // R3/R7 mandate the test-dates page ACTIONS (record results, CSV export,
    // create test dates -- the last carried from 003); the spec does not say
    // whether each is rendered as an <a> or a <button>, so match by accessible
    // name across BOTH roles -- spec 003's "Test-dates page action contract",
    // the same tolerance already used for the Enroll control below and
    // centralised in courseRuns.ts's control() (also used by test-10/13's
    // identical assertions on this same page). Hard-coding role: link here
    // failed every non-reference build that renders "Create test dates" as a
    // button (a behaviourally-correct choice the spec never forbids); only the
    // django reference happened to use an <a>. See METHODOLOGY §10.
    await expect(control(page, "Record results")).toBeVisible();
    await expect(control(page, "Export CSV")).toBeVisible();
    await expect(control(page, "Create test dates")).toBeVisible();
  });

  // --- R4 (NEW): enroll/remove relocated to the run's own enrollments page ---

  test("enrolling and removing a participant on the run's enrollments page", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R4 Enroll", semester: "2048-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });

    await gotoRunEnrollments(page, COURSE_SLUG, "R4 Enroll");
    await page.locator('select[name="course_user_id"]').selectOption({ label: "pam (pam@test.local)" });
    // The add action is a button named ~"Enroll" (spec 003, Enrollment control
    // contract) INSIDE the enrollment form — scoped to the form that holds the
    // participant <select name="course_user_id"> (schema-pinned; the per-row
    // Remove/Unenroll forms carry course_user_id as a hidden input, not a select).
    // A bare getByRole("button",{name:"Enroll"}) is a case-insensitive SUBSTRING
    // match that also resolves per-row "Unenroll" / "Enroll in this Run" buttons an
    // implementation may render → strict-mode violation on a correct build. The spec
    // mandates the label, not the absence of those extra controls, so scope, don't drop.
    const enrollForm = page.locator('form:has(select[name="course_user_id"])');
    await enrollForm.getByRole("button", { name: /enroll/i }).click();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toContainText("Enrolled pam in R4 Enroll.");

    await gotoRunOverview(page, COURSE_SLUG, "R4 Enroll");
    await expect(overviewRow(page, USERS.pam.email)).toBeVisible();

    await gotoRunEnrollments(page, COURSE_SLUG, "R4 Enroll");
    const pamRow = page.locator("tr").filter({ hasText: USERS.pam.email });
    await pamRow.getByRole("button", { name: "Remove from run" }).click();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).toContainText("Removed pam from R4 Enroll.");

    // Body-level, not a row locator: with zero participants left in the run,
    // the table itself may not render at all (an empty-state message instead
    // of an empty table is a reasonable choice this spec doesn't rule out) —
    // the same reasoning already applied to the Demo-exclusion check in
    // 16-multi-run-enrollment.spec.ts.
    await gotoRunOverview(page, COURSE_SLUG, "R4 Enroll");
    await expect(page.locator("body")).not.toContainText(USERS.pam.email);
  });

  // --- R2: each of a run's sub-pages links back to its overview ---

  test("the schedule, test-dates and enrollments pages link back to the run overview", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    const id = await runIdByTitle(page, COURSE_SLUG, CLOSED_RUN_TITLE);
    // The spec states this route; it does not mandate a trailing slash on it. Django's
    // APPEND_SLASH serves ".../overview/", go/fastapi/next may serve ".../overview" and
    // navigate identically. So match the destination with the slash OPTIONAL — an exact
    // string compare here is the D-url stack bias in a new shape (see below).
    const overviewRe = new RegExp(
      `^/courses/${COURSE_SLUG}/instructor/courseruns/${id}/overview/?(?:[?#]|$)`,
    );
    for (const sub of ["schedule", "testdates", "enrollments"]) {
      await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${id}/${sub}/`);
      // The spec mandates a "Back to course run" link to the run's overview. Match by
      // that load-bearing label, with an end-of-word boundary so the adjacent plural
      // "Back to course runs" (the back-to-LIST link) does NOT match. Do NOT use strict
      // mode: an implementation may legitimately render more than one affordance to the
      // same overview — e.g. a plain text link AND a "← Back to course run" styled
      // button — and both are correct. So require at least one such link to be visible,
      // and require EVERY matching link to point at the overview; a redundant pair is
      // tolerated, while a mislabelled or mis-targeted link is still caught. (A bare
      // substring, or a strict single-element match, false-failed correct builds: first
      // on the plural suffix, then on this decorative-prefix duplication.)
      const back = page.getByRole("link", { name: /back to course run\b/i });
      await expect(back.first()).toBeVisible();
      const hrefs = await back.evaluateAll((els) => els.map((e) => e.getAttribute("href")));
      expect(hrefs.length).toBeGreaterThan(0);
      // Match the destination, not its spelling: `expect(href).toBe(".../overview/")`
      // demanded the trailing slash and false-failed go/java builds whose link navigates
      // correctly (2026-07-26). Two other assertions on this very target — the menu entry
      // above and the View action below, the latter commented "trailing slash not
      // spec-mandated" — already treat the slash as optional; this one contradicted them.
      for (const href of hrefs) expect(href).toMatch(overviewRe);
    }
  });

  // --- R5 (NEW): the course-run list's View action opens the run's overview ---

  test("the course-run list's View action opens the run's overview", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    await createRun(page, COURSE_SLUG, {
      title: "R5 View Action", semester: "2049-WS", program: "BIF", level: "PRO-1",
      instructorUsername: "iris", status: "active",
    });

    await gotoRunsList(page, COURSE_SLUG, { status: "all", scope: "all" });
    await control(runRow(page, "R5 View Action"), "View").click();
    await expect(page).toHaveURL(/\/overview\/?(?:[?#]|$)/); // trailing slash not spec-mandated
    await expect(page.getByRole("heading", { name: "R5 View Action", exact: true })).toBeVisible();
  });

  // --- R6: a run is named by its title on its own pages, never a placeholder ---

  test("a run is named by its title on its own pages, even with unset identity attributes", async ({ page }) => {
    await loginAs(page, USERS.instructor);
    // No semester / program / level — its identity attributes are all unset.
    await createRun(page, COURSE_SLUG, { title: "Evening Cohort", status: "active" });
    const id = await runIdByTitle(page, COURSE_SLUG, "Evening Cohort");

    // The overview heading is the title, with no auto-composed placeholder label.
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${id}/overview/`);
    await expect(page.getByRole("heading", { name: "Evening Cohort", exact: true })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("unknown_unknown");

    // The test-dates and enrollments headings use the title too (as "… — <title>").
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${id}/testdates/`);
    await expect(page.getByRole("heading", { name: "Evening Cohort" })).toBeVisible();
    await page.goto(`/courses/${COURSE_SLUG}/instructor/courseruns/${id}/enrollments/`);
    await expect(page.getByRole("heading", { name: "Evening Cohort" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("unknown_unknown");
  });
});
