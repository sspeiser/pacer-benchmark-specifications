import type { Locator, Page } from "@playwright/test";

/**
 * Locating a control the way the specifications actually mandate it.
 *
 * A specification names a control ("Create test dates", "Record results", "Export CSV")
 * and says what it does. It does NOT say whether an implementation renders that control
 * as an `<a>` or a `<button>`, nor what URL sits behind it. Tests that pin the element
 * type (`getByRole("link", …)`) or the URL (`a[href*="create-test-dates"]`,
 * `toHaveURL(/create-test-dates/)`) therefore fail implementations that are
 * behaviourally correct but render the control differently — and pass only the one
 * implementation whose incidental markup the test was written against.
 *
 * That is not hypothetical: in the first-generation benchmark it silently turned a
 * grading artifact into what looked like a capability gap across several technology
 * stacks, and even an agent given full sight of the failing test could not "fix" it,
 * because there was nothing wrong with its implementation.
 *
 * So: match a control by its **specification-mandated accessible name**, and accept
 * either role. Anything the specification genuinely mandates (a name, a behaviour, a
 * required field) stays asserted; anything it does not (element type, URL, CSS class)
 * must not be.
 */
export function controls(scope: Page | Locator, name: string): Locator {
  return scope.getByRole("link", { name }).or(scope.getByRole("button", { name }));
}

/** The first match of {@link controls} — for a control the page renders once. */
export function control(scope: Page | Locator, name: string): Locator {
  return controls(scope, name).first();
}
