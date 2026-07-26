import { Page, Locator, expect } from "@playwright/test";

/**
 * Helpers for the instructor course-run pages, introduced starting with
 * specs/002.
 *
 * The course-run list is one table, showing every run of the course by default;
 * a status filter and a scope narrow it. A run's overview / test dates /
 * enrollments live under its id, reached from the list. These helpers navigate
 * by run *title* (the seeded runs' titles, or a title a test just created) and
 * never depend on row order.
 *
 * Rows are located by the run's (unique) title in whatever table the list
 * renders, NOT by a DOM id. The spec (003 §Pages) requires the list to be "one
 * table" but states no id; keying on one graded an implementation detail the
 * spec never named — a behaviourally-correct list that omitted it scored zero on
 * every run-list assertion (observed: pacer-django spec-002, 2026-07-17).
 */

// control()/controls() live in ./controls.ts so there is exactly one definition of
// "how the suite finds a control". Imported for local use here and re-exported so the
// run-page helpers and tests can keep importing them from this module.
import { control, controls } from "./controls";
export { control, controls };

export type RunOptions = {
  title: string;
  semester?: string;
  program?: "BIF" | "BWI";
  level?: "PRO-1" | "PRO-2";
  instructorUsername?: string;
  status?: "active" | "completed" | "demo";
  start?: string;
  end?: string;
};

export async function gotoRunsList(
  page: Page,
  slug: string,
  opts: { status?: string; scope?: string } = {},
): Promise<void> {
  const status = opts.status ?? "all";
  const scope = opts.scope ?? "all";
  await page.goto(
    `/courses/${slug}/instructor/courseruns/?status=${status}&scope=${scope}`,
  );
}

export function runRow(page: Page, title: string) {
  return page
    .locator("table tbody tr")
    .filter({ hasText: title })
    .first();
}

/**
 * A participant row on a run's overview (or enrollments) table, located by a
 * unique cell text — the participant's name or email — never by a table `id`
 * the spec does not mandate. Mirrors `runRow`: filtering `table tbody tr` by a
 * unique string isolates the row even if the page renders more than one table,
 * and yields count 0 (not an error) when the participant is absent.
 */
export function overviewRow(page: Page, text: string) {
  return page
    .locator("table tbody tr")
    .filter({ hasText: text })
    .first();
}

/**
 * The numeric id of the run with this title, read from its Edit link. Uses
 * Edit rather than View because Edit exists from specs/002 onward; View is
 * only added to the list in specs/003, once the overview it points to exists.
 */
export async function runIdByTitle(
  page: Page,
  slug: string,
  title: string,
): Promise<string> {
  await gotoRunsList(page, slug, { status: "all", scope: "all" });
  // "a way to edit" (spec 002, Functional Requirement 3) names no element —
  // matched by name, tolerant of role, like the other row actions.
  const href = await control(runRow(page, title), "Edit").getAttribute("href");
  const m = href?.match(/courseruns\/(\d+)\//);
  if (!m) throw new Error(`run "${title}" not found in the course-run list`);
  return m[1];
}

/**
 * The names of the links inside "the instructor section of the left-hand
 * course menu" (spec 003, Navigation) — located by the spec's own explicit,
 * ordered boundary, not by a sidebar CSS class or DOM nesting the spec never
 * states: the section begins at **Dashboard** (item 1, unchanged since
 * before this spec) and ends at **Participants** (item 5, also unchanged).
 *
 * Why not just check the whole page for a link named "Overview"? Every stack
 * also renders its own, unrelated, always-present course-wide navigation tab
 * to the course home page — labelled "Overview" (go), "Course" (django),
 * "Course overview" (dju, fastapi) — which has nothing to do with the
 * instructor menu entry this spec removes. A page-wide check only happened
 * to pass for the reference build because ITS course-wide tab happens to be
 * labelled "Course", not "Overview" — an incidental, unrelated naming choice,
 * not a signal that the instructor menu was done right. go's own instructor
 * section correctly has no such entry (see spec 003 R1); go failed the old,
 * page-wide assertion only because of the co-incidence of names on a
 * completely different tab (observed: pacer-go spec-003, 2026-07-21).
 */
export async function instructorMenuEntryNames(page: Page): Promise<string[]> {
  const links = page.getByRole("link");
  const count = await links.count();  // lint-ok: iterates links on a settled page to build the menu list, not a post-action read
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    names.push(((await links.nth(i).textContent()) ?? "").trim()); // lint-ok: same settled-page iteration as the count() above, not a post-action read
  }
  const start = names.indexOf("Dashboard");
  const end = names.indexOf("Participants");
  if (start === -1 || end === -1 || end < start) {
    throw new Error(
      `could not locate the instructor menu (Dashboard..Participants) among this page's links: ${JSON.stringify(names)}`,
    );
  }
  return names.slice(start, end + 1);
}

export async function gotoRunOverview(page: Page, slug: string, title: string): Promise<void> {
  const id = await runIdByTitle(page, slug, title);
  await page.goto(`/courses/${slug}/instructor/courseruns/${id}/overview/`);
  await expect(page).toHaveURL(/\/overview\/?(?:[?#]|$)/); // trailing slash not spec-mandated
}

export async function gotoRunTestDates(page: Page, slug: string, title: string): Promise<void> {
  const id = await runIdByTitle(page, slug, title);
  await page.goto(`/courses/${slug}/instructor/courseruns/${id}/testdates/`);
  await expect(page).toHaveURL(/\/testdates\/?(?:[?#]|$)/); // trailing slash not spec-mandated
}

export async function gotoRunEnrollments(page: Page, slug: string, title: string): Promise<void> {
  const id = await runIdByTitle(page, slug, title);
  await page.goto(`/courses/${slug}/instructor/courseruns/${id}/enrollments/`);
  await expect(page).toHaveURL(/\/enrollments\/?(?:[?#]|$)/); // trailing slash not spec-mandated
}

/** Create a run through the in-app create form. Assumes an instructor/staff session. */
export async function createRun(page: Page, slug: string, opts: RunOptions): Promise<void> {
  await page.goto(`/courses/${slug}/instructor/courseruns/new/`);
  await page.locator('input[name="title"]').fill(opts.title);
  await page.locator('input[name="semester"]').fill(opts.semester ?? "");
  if (opts.program) await page.locator('select[name="study_program"]').selectOption(opts.program);
  if (opts.level) await page.locator('select[name="course_level"]').selectOption(opts.level);
  if (opts.instructorUsername) {
    await page.locator('select[name="instructor"]').selectOption({ label: opts.instructorUsername });
  }
  await page.locator('select[name="status"]').selectOption(opts.status ?? "active");
  await page.locator('input[name="start_date"]').fill(opts.start ?? "2027-09-01");
  await page.locator('input[name="end_date"]').fill(opts.end ?? "2028-02-01");
  // Submit the run form itself, located by the form that holds the schema-pinned
  // semester field (spec 002, identity attributes) — NOT `main [type="submit"].first()`.
  // The first submit in <main> is a position, not a spec-mandated control: a build
  // that renders any other submit earlier in main (a filter, a secondary action) had
  // its run-create click land on the wrong button intermittently, so the run was never
  // created and every createRun-dependent test in this cohort failed together — observed
  // flaky even for full-access Opus (pacer-django-untyped/java spec-002). Scope to the
  // run form; `.first()` is then only a within-one-form tie-break.
  await page.locator('form:has(input[name="semester"]) [type="submit"]').first().click();
  await page.waitForLoadState("networkidle");
}
