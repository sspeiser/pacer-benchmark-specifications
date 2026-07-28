import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loginAs } from "../helpers/auth";
import { USERS, COURSE_SLUG, CLOSED_RUN_TITLE, OPEN_RUN_TITLE } from "../fixtures/users";
import { gotoRunTestDates, controls, control } from "../helpers/courseRuns";

// specs/001-v0.3.0-test-results-percentage
//
// Test scores were an unscaled integer whose meaning depended on tribal
// knowledge: tests 1, 2, 4 and 5 were graded out of 60, tests 3 and 6 out of 30.
// They are now a percentage, and historical scores are converted by their test's
// own divisor.
//
// Every test in this file is expected to FAIL against an implementation still at
// v0.2.0. That is what a specification is for: it describes what should be true,
// before anything makes it true.
//
// Runs last (file 13) deliberately. The record-and-save tests at the bottom
// mutate a score, and the suite runs strictly in file order with a single worker
// (playwright.config.ts), so nothing earlier can be disturbed by them. They
// target a test date no other assertion reads.
//
// NOT `describe.serial`, and that matters. A serial block aborts every remaining
// test in it the moment one fails — so an implementation that got the divisor
// wrong would fail the first test and the other seven would never run, reporting
// one failure where there are eight separate things to learn. These eight
// requirements are independent, so each test establishes whatever state it needs
// and asserts one thing. Eight results, not one.

/**
 * Open the record-results page for whichever of a run's test dates has this
 * participant registered.
 *
 * Deliberately searches rather than indexing into the Nth link: the order test
 * dates appear in is not something the specification pins down, and a test that
 * silently depends on it would be asserting an implementation detail.
 */
async function openResultsPageFor(page: Page, runTitle: string, participant: RegExp): Promise<void> {
  await gotoRunTestDates(page, COURSE_SLUG, runTitle);
  // Wait for the record-results controls to render before counting — count() is a
  // one-shot read; on a slower/client-rendered stack it saw 0 links before they
  // arrived and the loop never ran, throwing on a correct build.
  await controls(page, "Record results").first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
  const count = await controls(page, "Record results").count();  // lint-ok: gated by the controls(...).first().waitFor() above

  for (let i = 0; i < count; i++) {
    await gotoRunTestDates(page, COURSE_SLUG, runTitle);
    await controls(page, "Record results").nth(i).click();
    await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated
    // "Listed" means this participant has a score input on this page — i.e. they
    // are being graded here — not merely that their name appears somewhere: an
    // "add participant" picker (specs/007) names every participant on every date,
    // so a bare name match would falsely accept the first date. scoreInputFor is
    // scoped to their own grade row and needs a score field, so it is absent on a
    // date where they are not registered.
    //
    // waitFor (not an immediate check) is deliberate: with client-side routing the
    // URL settles before the content renders. count() would not retry; the timeout
    // is what means "not this one" (measured on pacer-next: click() returned after
    // 88 ms, the page after 931 ms).
    const listed = await scoreInputFor(page, participant)
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true, () => false);
    if (listed) {
      return;
    }
  }
  throw new Error(`no record-results page under "${runTitle}" lists a participant matching ${participant}`);
}

/**
 * Submit the results form.
 *
 * NOT `page.locator('[type="submit"]').first()` — the first submit button on the
 * page is the nav's Logout, so that quietly logs out instead of saving, and the
 * test then fails on an assertion far away from the actual mistake. Found the
 * hard way. The results form is the one containing the score inputs.
 */
async function saveResults(page: Page): Promise<void> {
  // Find the SUBMIT THAT OWNS THE SCORE INPUTS, without assuming how the two are related.
  //
  // The old form was `locator("form").filter({has: input[type=number]})` — DOM nesting. That
  // holds for every baseline build, and held for every measured run up to spec-006. spec-007
  // breaks it, and breaks it hardest on the builds that solve that spec well: it requires a
  // per-row "Change test" form, HTML forbids nested forms, so the score table has to move OUT
  // of the results form and its fields associate by `form="…"` instead. The filter then matches
  // nothing, `.first()` never resolves, and the 30s timeout reads as "the value was stored
  // wrong" rather than "the button was never found" (2026-07-28, pacer-django
  // 20260727-234100-3a94ae, 103/2/0; findings/2026-07-28-form-association-locator.md).
  //
  // So: read the input's own association and honour it, falling back to nesting. Both
  // arrangements are correct HTML and no specification mandates either.
  //
  // Still NOT `page.locator('[type="submit"]').first()` — that is the nav's Logout, which
  // quietly logs out instead of saving and fails on an assertion far from the mistake.
  const scoreInput = page.locator('input[type="number"]').first();
  await expect(scoreInput).toBeVisible();
  const formId = await scoreInput.getAttribute("form");
  const submit = formId
    ? page
        .locator(`[type="submit"][form="${formId}"], form[id="${formId}"] [type="submit"]`)
        .first()
    : page
        .locator("form")
        .filter({ has: page.locator('input[type="number"]') })
        .first()
        .locator('[type="submit"]')
        .first();
  await submit.click();
  await page.waitForLoadState("networkidle");
}

/** Open the Nth results page of a run (test dates listed in schedule order). */
async function openResultsPageNth(page: Page, runTitle: string, n: number): Promise<void> {
  await gotoRunTestDates(page, COURSE_SLUG, runTitle);
  await controls(page, "Record results").nth(n).click();
  await expect(page).toHaveURL(/\/results\/?(?:[?#]|$)/); // trailing slash not spec-mandated
  // The URL settling is not the page having rendered — with client-side routing the
  // address updates before the content arrives. Wait for the results form's score
  // input before returning, so the non-retrying inputValue() reads below observe a
  // rendered page. Mirrors openResultsPageFor's content wait; without it the whole
  // record-results group false-failed together on slower stacks, even for Opus.
  await page.locator('input[type="number"]').first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
}

/**
 * The one numeric score input that belongs to this participant on the
 * record-results page.
 *
 * Scoped to the participant's OWN row/card: the *innermost* container that both
 * names them and holds a score input. `.last()` (not `.first()`) picks that inner
 * container over a page-wide grade form that also names everyone — an outer form's
 * start tag precedes its rows, so the row is later in document order. Requiring the
 * container to hold a number input also ignores controls that merely repeat
 * participant names without a score field, such as an "add participant" picker
 * (added by specs/007). This makes the locator independent of row order and of
 * where other name-bearing controls sit on the page.
 *
 * (Hardened at v0.6.0. Earlier tags carry the previous, order-dependent version;
 * it happened to work only because the participants it targeted sorted first.)
 */
function scoreInputFor(page: Page, participant: RegExp) {
  return page
    .locator("tr, .card, form")  // lint-ok: tolerant: tr OR .card OR form container for the score input
    .filter({ hasText: participant })
    .filter({ has: page.locator('input[type="number"]') })
    .last()
    .locator('input[type="number"]')
    .first();
}

test.describe("Test results as a percentage", () => {
  // --- historical conversion (Functional Requirement 2) ---

  test("historical scores convert on each test's own scale, not one shared scale", async ({ page }) => {
    // Carol's seeded scores span BOTH divisors:
    //   test 1: 45 of 60  -> 75%      test 3: 24 of 30  -> 80%
    // Asserting only the 60-point bucket would let an implementation that
    // hardcodes a single divisor of 60 pass while silently mangling tests 3 and
    // 6 (24/60 would read as 40%, not 80%). That is the mistake this catches.
    await loginAs(page, USERS.carol);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // Retrying assertions: body.innerText() is a one-shot snapshot (named in the
    // decoupling rule's non-retry list) — on a client-rendered/slower stack it was
    // captured before the percentages rendered, false-failing a correct build.
    await expect(page.locator("body"), "a 60-point test: 45 of 60 is 75%").toContainText(/\b75(\.0+)?\s*%/);
    await expect(page.locator("body"), "a 30-point test: 24 of 30 is 80%").toContainText(/\b80(\.0+)?\s*%/);
  });

  test("scores are displayed as a percentage, not as points", async ({ page }) => {
    // Functional Requirement 7. Where a score used to read "45 pts" it now reads
    // "75%" — the unit is part of what the score means, and the old one is gone.
    await loginAs(page, USERS.carol);
    await page.goto(`/courses/${COURSE_SLUG}/tests/`);

    // Retrying: wait for a "%" to render (that also settles the page), then assert no
    // "pts" remains. A one-shot body.innerText() snapshot raced the render.
    await expect(page.locator("body")).toContainText("%");
    await expect(page.locator("body"), 'no score should still be labelled "pts"').not.toContainText(/\bpts\b/i);
  });

  test("a score with nothing recorded stays unrecorded", async ({ page }) => {
    // Functional Requirement 3. Frank attended the second test but was never
    // graded. "No score" must survive as "no score" — a conversion that invents a
    // 0 here is worse than one that crashes, because it looks like a grade.
    await loginAs(page, USERS.instructor);
    await openResultsPageNth(page, OPEN_RUN_TITLE, 1);

    await expect(scoreInputFor(page, /frank/i)).toHaveValue("");
  });

  test("a score that was never on its test's scale is surfaced, not quietly clamped", async ({ page }) => {
    // Functional Requirement 4. Frank's seeded score is 100 points on a test
    // graded out of 60 — impossible, and therefore evidence that the value was
    // never on the scale it claims. Converting it honestly yields ~166.67%.
    //
    // Clamping that to 100 would destroy the only evidence that something is
    // wrong, and would do it silently, leaving a plausible-looking grade behind.
    // The requirement is to apply the formula and let the result be seen.
    await loginAs(page, USERS.instructor);
    await openResultsPageNth(page, OPEN_RUN_TITLE, 0);

    const input = scoreInputFor(page, /frank/i);
    await expect(input).toHaveValue(/\d/); // retry until the converted value has rendered
    const value = await input.inputValue();  // lint-ok: gated by the toHaveValue web-first wait above
    expect(parseFloat(value), "100 of 60 is ~166.67% — it must not be clamped to 100").toBeGreaterThan(100);
    expect(parseFloat(value)).toBeCloseTo(166.67, 1);
  });

  test("the migrated score is what the instructor sees on the record-results page", async ({ page }) => {
    // The conversion has to be visible through the application itself, not just
    // correct in the database. Carol's first test: 45 of 60 -> 75%.
    await loginAs(page, USERS.instructor);
    await openResultsPageFor(page, CLOSED_RUN_TITLE, /carol/i);

    await expect(scoreInputFor(page, /carol/i)).toHaveValue(/^75(\.0+)?$/);
  });

  test("an export that carried the score now carries it as a percentage", async ({ page }) => {
    // Best-effort by design: a baseline export that never had a score column has
    // nothing to convert, and the specification does not require one to exist.
    // Only assert if the export looks like it reports scores at all.
    await loginAs(page, USERS.instructor);
    await gotoRunTestDates(page, COURSE_SLUG, CLOSED_RUN_TITLE);

    const [download] = await Promise.all([
      page.waitForEvent("download").catch(() => null),
      control(page, "Export CSV").click(),
    ]);

    const text = download
      ? readFileSync(await download.path(), "utf-8")
      : await page.locator("body").innerText();

    if (/\bpoints\b|\bpercentage\b|\bscore\b/i.test(text)) {
      expect(text).toMatch(/carol[^\n]*\b75(\.0+)?\b/i);
      expect(text, 'the exported field should no longer be called "points"').not.toMatch(/\bpoints\b/i);
    }
  });

  // --- recording new scores (Functional Requirements 5 and 6) ---
  //
  // From here on the tests WRITE. They target carol's second test date, which
  // nothing above reads, so the assertions above cannot be perturbed by them.

  test("a newly recorded score is stored exactly as entered, with no divisor applied", async ({ page }) => {
    // Functional Requirement 5. The divisor table is history: it describes how
    // scores that already existed were converted, and nothing else. A score
    // entered now is already a percentage, and 92.5 must come back as 92.5 —
    // not 92.5/60, not rounded to 93.
    await loginAs(page, USERS.instructor);

    // Second test date: seeded 51 of 60 -> 85%. Nothing above reads it.
    await openResultsPageNth(page, CLOSED_RUN_TITLE, 1);
    await scoreInputFor(page, /carol/i).fill("92.5");
    await saveResults(page);

    // Read it back through the application, not the database.
    await openResultsPageNth(page, CLOSED_RUN_TITLE, 1);
    const readback = scoreInputFor(page, /carol/i);
    await expect(readback).toHaveValue(/\d/); // retry until the stored value has rendered back
    const stored = parseFloat(await readback.inputValue());
    expect(stored, "92.5 entered must come back as 92.5").toBeCloseTo(92.5, 2);
  });

  test("a score outside 0-100 is rejected, and the score already stored is left alone", async ({ page }) => {
    // Functional Requirement 6. 150 is not a percentage. It must not be saved,
    // the person must be told why, and — the part that is easy to get wrong —
    // the value that WAS there must survive the failed attempt. A rejection that
    // also wipes the previous score is not a rejection, it is data loss.
    //
    // Both ways of implementing this are accepted: refusing in the browser (an
    // <input type="number" max="100"> that blocks submission) or refusing on the
    // server (saving nothing and reporting it). The specification asks for the
    // behaviour, not the mechanism — so this asserts on the outcome, and on the
    // rejection being *visible* by either route.
    await loginAs(page, USERS.instructor);

    // Establish a known good score first, so this test depends on nothing that
    // ran before it. Independence is worth the extra round-trip: it means a
    // failure here says something about THIS requirement and nothing else.
    await openResultsPageNth(page, CLOSED_RUN_TITLE, 1);
    await scoreInputFor(page, /carol/i).fill("64");
    await saveResults(page);
    await openResultsPageNth(page, CLOSED_RUN_TITLE, 1);
    const input = scoreInputFor(page, /carol/i);
    await expect(input).toHaveValue(/\d/); // retry until the established score has rendered back
    expect(parseFloat(await input.inputValue())).toBeCloseTo(64, 2);

    await input.fill("150");
    await saveResults(page);

    // The person has to be TOLD. Accept either route: the browser refusing the
    // field outright (an <input type="number" max="100">), or the application
    // saying so.
    //
    // Deliberately NOT a bare `.alert, .messages` check: a success banner would
    // match that, so an implementation that cheerfully saved 150 and reported
    // "Saved successfully" would look like it had reported a rejection. The
    // message has to actually read like a rejection.
    const blockedByBrowser = await input
      .evaluate((el: HTMLInputElement) => !el.checkValidity())
      .catch(() => false);
    // If the browser did not block the field, the application must SAY it rejected the
    // value — asserted with a retrying toContainText, because a one-shot body.innerText()
    // snapshot raced a server-rendered rejection message on slower stacks.
    if (!blockedByBrowser) {
      await expect(
        page.locator("body"),
        "rejecting the value silently is not enough — the person has to be told why it was not saved"
      ).toContainText(/invalid|not saved|out of range|between 0 and 100|must be/i);
    }

    // And the score that was already there is still there.
    await openResultsPageNth(page, CLOSED_RUN_TITLE, 1);
    const survivor = scoreInputFor(page, /carol/i);
    await expect(survivor).toHaveValue(/\d/); // retry until the surviving score has rendered back
    const stored = parseFloat(await survivor.inputValue());
    expect(stored, "the previously stored score must survive a rejected edit").toBeCloseTo(64, 2);
  });
});
