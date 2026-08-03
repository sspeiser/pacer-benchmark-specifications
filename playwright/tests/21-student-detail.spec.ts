import { test, expect, type Page, type Locator } from "@playwright/test";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";
import { gotoRunOverview } from "../helpers/courseRuns";

// specs/009-v0.8.0-student-detail
//
// Clicking a student on the run overview opens a read-only detail page: the
// headline statistics, the course runs they are enrolled in, their finished and
// in-progress units, and their full test history (attended / % / passed).
//
// Every test is expected to FAIL against an implementation that has not built
// spec 009. NOT describe.serial: each logs in, navigates and asserts one thing.
//
// olive is the fixture student: two runs; unit 1 finished, unit 2 in progress;
// test 1 attended pass 85%, test 2 attended fail, test 3 a no-show, test 4
// registered with no result yet.

const TEST1 = "Java Grundlagen"; // attended pass, 85%
const TEST3 = "Programmierprojekt"; // a no-show
const TEST4 = "Fortgeschrittene Konzepte"; // registered, no result

/** Open olive's detail page by clicking her name on the closed run's overview. */
async function openOliveDetail(page: Page) {
  await loginAs(page, USERS.instructor);
  await gotoRunOverview(page, COURSE_SLUG, CLOSED_RUN_TITLE);
  const row = page.locator("table tbody tr").filter({ hasText: USERS.olive.email });
  await row.getByRole("link", { name: /olive/i }).first().click();
  await expect(page.getByRole("heading", { name: /olive/i })).toBeVisible();
}

/**
 * The element pairing a statistic's LABEL with its value.
 *
 * No `tr`, no `td`. The spec mandates a table for *Test history* and, since
 * 2026-08-02, *Unit progress* too (see `unitEntry` below for why) — but *Statistics*
 * stays free: a definition list, a stack of divs, a set of cards, and two full-access
 * reference builds (pacer-django, pacer-django-untyped, 2026-08-02) rendered it
 * without a single `<tr>` — "element(s) not found", against a page that showed every
 * required figure. What the spec DOES mandate (UI, "Labels and value adjacency,
 * Statistics only") is that a label and its value be identifiable together, and that
 * the label reads verbatim as listed in "Names the tests depend on". So: find the
 * label, climb to the nearest ancestor that actually carries a value, assert there.
 *
 * Known weak spot: for `<dt>Course runs</dt><dd>2</dd>` the nearest qualifying ancestor
 * is the whole `<dl>`, so the assertion could be satisfied by a different pair's value.
 * That is a false-PASS risk, never a false-fail — the harm is "asserts less than it
 * looks like", not "punishes a correct build", and of the two that is the one to accept
 * here (AGENTS.md, "the damage takes two forms, one of which is invisible").
 */
function statPair(page: Page, label: string) {
  // TWO SCOPING RULES, both bought with failed cells:
  //
  // 1. `main` only. The first attempt searched the whole page and `.first()` matched the
  //    NAVIGATION — the site has a "Course runs" nav link — whose parent is the nav bar
  //    and carries no figure. It false-failed 11 of 11 measured Haiku cells on 2026-08-02,
  //    on every stack, including builds otherwise at 119/120. A label that also exists in
  //    the chrome must be looked for inside the content region; `<main>` is named for
  //    exactly this in the spec's "Names the tests depend on".
  //
  // 2. The NEAREST ancestor that actually carries a digit, not necessarily the immediate
  //    parent. One hop up covers `<dt>Course runs</dt><dd>2</dd>` (parent = the whole
  //    `<dl>`) but broke on `<div><div>Test failures</div><div>1</div></div>`
  //    (pacer-next, 2026-08-03): label and value are each one level further down, under
  //    a shared grandparent, and one hop up lands on the label's own wrapper, which
  //    carries only the label — "element(s) not found" against a page showing every
  //    required figure, the same shape of damage as the unitEntry find below. Climbing
  //    the ancestor axis to the nearest one that contains a digit anywhere in its own
  //    text settles both shapes without assuming which one a build chose. XPath 1.0 has
  //    no digit-class test, hence the strip-the-digits-and-compare-lengths trick: if
  //    stripping made the string shorter, there was a digit in it.
  return page
    .locator("main")
    .getByText(new RegExp(`^\\s*${label}\\s*$`, "i"))
    .locator("xpath=ancestor::*[string-length(translate(., '0123456789', '')) < string-length(.)][1]")
    .first();
}

/** A test-history row, by the test's title. R6 mandates a table here, so `tr` is fair. */
function historyRow(page: Page, title: string) {
  return page.locator("tr").filter({ hasText: title });
}

/**
 * Retry-safe check for a `\b`-anchored pattern against a locator's RENDERED text.
 *
 * `toContainText` reads `element.textContent`, which has no notion of layout: two
 * block-level siblings with no whitespace in the source HTML (routine in compact JSX
 * output — `<dt>Course runs</dt><dd>2</dd>`) concatenate into one run, "runs2Units...",
 * with no non-word character between "s" and "2" for `\b` to anchor on. `innerText`
 * reads the RENDERED text instead, and a block-level element boundary becomes a real
 * line break even when the source has none — "runs\n2\nUnits". Found on pacer-next,
 * 2026-08-03: `statPair`'s `\b2\b` and `historyRow`'s `\byes\b`/`\bno\b` all false-failed
 * identically across every measured Haiku cell. Same root cause as the 2026-08-01
 * heading-vocabulary sweep ("0 and O are both word characters ... a React build did
 * not [keep whitespace]") — that sweep fixed file 15's word-boundary check; this file
 * did not exist yet, so it never got swept.
 *
 * Not a blanket replacement for `toContainText`: plain substring checks (no `\b`) are
 * unaffected by the missing gap, so they stay as they were.
 */
async function expectInnerTextToMatch(locator: Locator, pattern: RegExp) {
  await expect.poll(() => locator.innerText()).toMatch(pattern); // lint-ok: expect.poll IS the retry — it re-runs innerText() itself until the matcher passes or times out, same guarantee as a web-first matcher, just not one the static check recognises
}

/**
 * A unit row, located by the unit's TITLE — which R5 mandates ("each identified by
 * unit number and title"). The obvious `hasText: "Unit 1"` does not work: R5 fixes no
 * label format, so "Einheit 1", "1. Einführung …" and "Unit 1" all satisfy it and a
 * fixed string false-fails two of the three. Matching the number alone is worse — a
 * bare `\b1\b` matches any row carrying a 1 (a date, a count). The seeded title is
 * unique per unit, so it identifies the row without pinning a rendering.
 *
 * *Unit progress* used to be markup-free, paired the same way as `statPair` (find the
 * title, take its parent, look for the status there). That broke twice on real builds
 * on 2026-08-02, neither a suite bug: (1) a card layout that put the title and its
 * status badge in separate sibling `<div>`s under a shared row container — one parent
 * hop up from the title never reached the status, because the two never shared an
 * *immediate* parent to begin with; (2) a build that nested its own `<main>` inside
 * the layout's `<main class="app-main">`, so `page.locator("main")` itself resolved to
 * two elements and the whole scoped search went ambiguous. Both are real, if
 * different, ways an "adjacent, but not one specific shape" contract turns out to be
 * narrower in practice than it reads on paper. Rather than chase further shapes,
 * *Unit progress* was moved to a table (spec 009, UI section) — the same fix already
 * used for *Test history* — so a row's own cells settle both problems by construction:
 * unambiguous pairing, and no dependence on `<main>` resolving to exactly one element.
 */
const UNIT_TITLE = {
  1: "Einführung in die Java-Programmierung",
  2: "Arrays und Kontrollfluss",
} as const;

/** A unit-progress row, by the unit's title. R5 mandates a table here, so `tr` is fair
 *  — see the comment on UNIT_TITLE for why this replaced the earlier markup-free search. */
function unitEntry(page: Page, n: 1 | 2) {
  return page.locator("tr").filter({ hasText: UNIT_TITLE[n] });
}

test.describe("Instructor student detail page", () => {
  test("clicking a student's name on the run overview opens their detail page", async ({ page }) => {
    // R1, R2. The heading check is inside the helper.
    await openOliveDetail(page);
  });

  test("the detail page shows the student's headline statistics", async ({ page }) => {
    // R3. olive is enrolled in two runs and has failed one test.
    await openOliveDetail(page);
    await expectInnerTextToMatch(statPair(page, "Course runs"), /\b2\b/);
    await expect(statPair(page, "Test failures")).toContainText(/\d/);
  });

  test("the detail page lists the course runs the student is enrolled in", async ({ page }) => {
    // R4.
    await openOliveDetail(page);
    await expect(page.getByText(CLOSED_RUN_TITLE, { exact: false }).first()).toBeVisible();
    await expect(page.getByText(OPEN_RUN_TITLE, { exact: false }).first()).toBeVisible();
  });

  test("the detail page shows a finished unit and an in-progress unit, distinctly", async ({ page }) => {
    // R5. olive finished unit 1 and has unit 2 in progress.
    // R5 mandates "unit number and title", never a rendering — so match the number
    // tolerantly, the way the baseline suite has always done it (05-units.spec.ts:23).
    // `hasText: "Unit 1"` would false-fail a build labelling the row "Einheit 1" or
    // "1. Introduction", both of which satisfy the requirement.
    await openOliveDetail(page);
    await expect(unitEntry(page, 1)).toContainText(/finished/i);
    await expect(unitEntry(page, 2)).toContainText(/in progress/i);
  });

  test("an attended, graded sitting shows its percentage, pass/fail and attendance", async ({ page }) => {
    // R6. Test 1: attended, passed, 85%.
    await openOliveDetail(page);
    const row = historyRow(page, TEST1);
    await expect(row).toContainText("85");
    await expect(row).toContainText(/passed/i);
    await expectInnerTextToMatch(row, /\byes\b/i); // attended
  });

  test("a no-show sitting shows attended = no, not a pass or fail", async ({ page }) => {
    // R6. Test 3: registered, did not attend.
    await openOliveDetail(page);
    const row = historyRow(page, TEST3);
    await expectInnerTextToMatch(row, /\bno\b/i); // attended = No
    // Row-wide negation, deliberately kept. The same shape false-failed
    // 18-test-outcome-states, but only because oscar's absent sitting carries a STRAY
    // stored fail (passed=0) that a build may legitimately print as recorded. olive's
    // no-show is seeded attended=0, passed=NULL, points=NULL — there is no recorded
    // result to print, so no correct build has anything here to say "passed"/"failed"
    // about. R6 also has no mandated column captions for the history, so there is no
    // heading to resolve a state cell by; scoping would have to guess one. Re-examine
    // if spec 009 ever seeds an absent-with-result sitting.
    await expect(row).not.toContainText(/passed|failed/i); // lint-ok: reasoned above
  });

  test("a registration with no result shows as awaiting a result", async ({ page }) => {
    // R6. Test 4: registered, nothing recorded.
    await openOliveDetail(page);
    await expect(historyRow(page, TEST4)).toContainText(/awaiting/i);
  });

  test("the page has no control that changes the student's data", async ({ page }) => {
    // R2. Read-only: the content has no editable field or button (the nav's
    // logout/menu controls live outside the page's main content region).
    await openOliveDetail(page);
    const main = page.locator("main");
    await expect(main.locator("input, select, textarea")).toHaveCount(0);
    await expect(main.locator("button")).toHaveCount(0);
  });
});
