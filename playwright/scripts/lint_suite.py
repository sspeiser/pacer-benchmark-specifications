#!/usr/bin/env python3
"""
lint_suite.py — proactive detector for the acceptance-suite coupling classes.

Run this BEFORE cutting a tag (and in CI). It flags the mechanical shapes of the
"a correct implementation is reported as failing" defects catalogued in AGENTS.md
(§ "How the suite may locate things"). It is a NET, not a proof: it catches the
patterns cheaply, before any implementation exists to trip over them. The empirical
net — a full-access reference + a cross-stack pilot, green before any model matrix —
still runs on top of it once implementations exist.

Findings are grouped by class. HIGH findings are near-always defects and fail the
run (exit 1); REVIEW findings are legitimate only when scoped, and are printed for a
human to confirm (they do not fail the run unless --strict).

Suppress a reviewed, intentional line with a trailing comment:  // lint-ok: <reason>

Usage:  python3 playwright/scripts/lint_suite.py [--strict]
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]        # playwright/
TARGETS = list((ROOT / "tests").glob("*.spec.ts")) + list((ROOT / "helpers").glob("*.ts"))

# (class, severity, compiled regex, message). severity: HIGH fails; REVIEW informs.
CHECKS = [
    # --- D-url: a URL/href assertion that REQUIRES a trailing slash the spec never mandates.
    # A regex path segment closed by a literal "/" with no "\/?" / "?" escape hatch => Django-
    # APPEND_SLASH bias: an impl serving ".../x" (no slash) navigates fine but false-fails.
    # A REQUIRED trailing slash shows up two ways: a regex literal ending `\/` before its closing
    # delimiter (…\//), or a string RegExp ending `/` before its quote (…/"). A plain final `/` that
    # is just the regex delimiter (/\/accounts\/login/) is NOT a required slash and must not flag;
    # neither is an already-relaxed /\/x\/?(?:…)/.
    ("url-trailing-slash", "HIGH",
     re.compile(r'''toHaveURL\([^)]*(?:\\//|/["\'])'''),
     'URL assertion forces a trailing slash. Relax: /\\/x\\/?(?:[?#]|$)/ — the trailing slash is not spec-mandated.'),

    # --- Non-retry read whose result is captured/used in an assertion (one-shot snapshot,
    # races client-side render). count()/isVisible()/innerText()/textContent()/inputValue().
    ("non-retry-read", "HIGH",
     re.compile(r'\bconst\s+\w+\s*=\s*await\s+[^;]*\.(innerText|textContent|inputValue|count|isVisible)\('),
     'Non-retrying snapshot then asserted. Use a web-first assertion (toContainText/toHaveValue/toHaveCount/toBeVisible) which retries.'),
    ("non-retry-read", "HIGH",
     re.compile(r'expect\(\s*await\s+[^)]*\.(innerText|textContent|inputValue|count)\('),
     'Non-retrying value asserted directly. Assert on the LOCATOR (expect(locator).to...), not on an awaited snapshot.'),

    # --- CSS class / id / DOM position: pins the reference markup (invariant 11).
    ("css-or-id-locator", "HIGH",
     re.compile(r"""locator\((['"`])[^'"`]*(?:\.(?:status-|card|participant-row|unit-row|request-row|alert-|badge|messages)|#[A-Za-z][\w-]*|:nth-child)"""),
     'Locates by CSS class / id / nth-child. Locate by role / accessible name / spec-mandated text instead. Match a status by its spec TEXT ("On track"), never a colour class (.status-green).'),

    # --- Position locator ACTED ON: a click/fill/selectOption reached via .first()/.nth(),
    # or a bare [type=submit] in <main>, not scoped to a form/row. The first submit in <main>
    # is a position, not a spec-mandated control (it has grabbed logout / a filter). A scoped
    # .first() used only for visibility is fine and is not flagged.
    ("position-locator", "REVIEW",
     re.compile(r'main \[type=["\']?submit|\.(first|nth)\([^)]*\)\.(click|fill|selectOption)\('),
     'Position/index locator acted on. Scope the acted-on control to its form/row (form:has(input[name="…"]) [type="submit"]), not "the first submit in <main>".'),

    # --- Substring name match (default getByRole name is a case-insensitive substring).
    # Fine when scoped to a container or anchored; a bare short name that a sibling label is a
    # superstring of (Enroll / Unenroll) is a defect — especially before .click()/.fill().
    ("substring-name", "REVIEW",
     re.compile(r'getByRole\(\s*["\'](?:button|link)["\']\s*,\s*\{\s*name:\s*["\'][^"\']+["\']\s*\}'),
     'getByRole name is a case-insensitive SUBSTRING by default. Anchor (/^X$/, \\b, exact) or scope to a container so a superstring sibling (Unenroll, "…runs") cannot collide — especially before .click()/.fill().'),

    # --- exact:true on text a spec-permitted qualifier can extend (Passed -> "Passed (late)").
    ("exact-text-too-tight", "REVIEW",
     re.compile(r'exact:\s*true'),
     'exact:true rejects a spec-permitted qualifier ("Passed (late)"). Use a boundary match unless the spec mandates the WHOLE string with no decoration.'),

    # --- Negative text assertion on a ROW rather than on the cell that carries the state.
    # "this row must not read Failed" is not the same claim as "this test's badge is not
    # Failed": a row legitimately carries other things — a stored historical result beside
    # the registration, a note, an export link. Measured 2026-07-27 on pacer-next spec-006,
    # 3/3: badge correctly Overdue, row rejected because the registration cell also printed
    # "— Failed". The green stacks were not better, they merely put that text in another
    # table — so the assertion had encoded the reference implementation's column layout.
    # Scope the negation to the cell whose column heading names the thing being asserted.
    ("row-wide-negation", "HIGH",
     re.compile(r'\b(row|tr|Row)\w*\s*\)\s*\.not\.toContainText|expect\(\s*\w*(?:row|Row)\w*\s*\)\.not\.toContainText'),
     'Negative text assertion on a whole ROW. A row may legitimately carry the word elsewhere (a stored historical result, a note), so this pins the reference layout. Resolve the state cell by its column heading and negate on that, falling back to the row only when no such column exists.'),

    # --- Column located by header EQUALITY. Headers are captions, not contracts: baseline
    # ships "Failed Tests", spec-003 asked for "a Failed count" without fixing the wording,
    # spec-006 first wrote `headed Failed`, spec-008 renames it again to "Test failures".
    # indexOf() penalises a build whose column holds the right number under a slightly
    # different caption (measured on pacer-next spec-006, 3/3). Match a substring.
    ("header-exact-match", "REVIEW",
     re.compile(r'\bheaders?\b[^;\n]*\.indexOf\('),
     'Column located by header EQUALITY. Captions drift across specs ("Failed" / "Failed Tests" / "Test failures") while the column means the same thing. Use findIndex((h) => /fail/.test(h)) unless the spec mandates the caption verbatim.'),
]

# --- File-level checks: shapes a single line cannot see -------------------------------
#
# Both holes below were found the same way, on 2026-07-26: a per-line regex matched ONE
# syntactic form of a class, and the suite expressed the same class in another form. The
# lesson is structural — where a class can be spelled across two lines, the check must be
# too, or "0 HIGH" means "no instance of the shape I happened to write down".

# D-url, second shape: a path built into a VARIABLE with a trailing slash, then compared by
# exact equality. `const o = \`/x/${id}/overview/\`; expect(href).toBe(o)` demands the slash
# just as hard as `toHaveURL(/\/overview\//)` does, while looking nothing like it. This
# false-failed pacer-go and pacer-java, whose backlinks navigate correctly without it.
PATH_VAR = re.compile(r'\bconst\s+(\w+)\s*=\s*[`"\']\/[^`"\']*\/[`"\']')
EXACT_CMP = re.compile(r'\.toBe\(\s*(\w+)\s*\)|toHaveAttribute\(\s*["\']href["\']\s*,\s*(\w+)\s*\)')

# non-retry-read, every OTHER shape. The per-line rule matches `const x = await ….innerText(`;
# the suite also writes it as `return (await ….innerText()).trim()` and as an object-literal
# field `up: (await ….innerText()).trim()`. Enumerating shapes is how the first two holes
# happened, so this matches the READ ITSELF wherever it appears and leans on the `// lint-ok:`
# convention for the gated ones — over-reporting is the correct default for a class that
# false-fails correct implementations.
HELPER_READ = re.compile(r'await\s+[^;]*\.(innerText|textContent|inputValue|count|isVisible)\s*\(')


# Verdicts already given, for lines that cannot carry a `// lint-ok:` marker because their
# file is FROZEN under a tag that measured runs depend on. Keyed by the exact source line, not
# by line number, so it survives edits elsewhere in the file. Each entry is a decision with a
# reason — never a way to quiet a finding nobody looked at.
ACCEPTED = {
    'playwright/tests/13-test-results-percentage.spec.ts': {
        ': await page.locator("body").innerText();':
            "deliberate best-effort fallback: the CSV-export test reads the page body only "
            "when no download event fired, and the value guards an `if` rather than an "
            "assertion — the harm shape is 'asserts nothing', not 'false-fails'. File 13 is "
            "frozen under v0.3.0 (32e4e02) with 86 measured spec-001 rows; editing it, even "
            "to add a comment, would move the tag and break comparability (invariant 9).",
    },
}


def file_level_findings(path, text):
    out = []
    lines = text.splitlines()
    slash_vars = {}
    for i, line in enumerate(lines, 1):
        if "lint-ok:" in line:
            continue
        m = PATH_VAR.search(line)
        if m:
            slash_vars[m.group(1)] = i
    for i, line in enumerate(lines, 1):
        if "lint-ok:" in line or line.lstrip().startswith(("//", "*", "/*")):
            continue
        m = EXACT_CMP.search(line)
        if m:
            name = m.group(1) or m.group(2)
            if name in slash_vars:
                out.append(("url-trailing-slash-var", "HIGH", i, line.strip(),
                            f'exact compare against `{name}` (a path ending in "/" built at '
                            f'line {slash_vars[name]}) forces a trailing slash the spec does '
                            f'not mandate. Compare with a regex: /…\\/?(?:[?#]|$)/.'))
        if HELPER_READ.search(line):
            # Two different harms, so two severities (AGENTS.md, "the damage takes two forms,
            # one of which is invisible"):
            #   value-bearing  -> the read feeds an assertion; a correct build FALSE-FAILS.
            #   control-flow   -> `if (await x.isVisible())`; the block is skipped and the
            #                     test passes HAVING ASSERTED NOTHING. Real, but a different
            #                     failure, and the baseline suite is full of deliberate ones.
            control_flow = re.match(r'(if|while)\s*\(', line.lstrip()) or ".catch(" in line
            # A non-retrying read is LEGITIMATE when a retrying assertion has already waited
            # for the thing it reads — that is the documented remedy, not a workaround, and
            # the suite uses it deliberately (13-*: `await expect(readback).toHaveValue(/\d/)`
            # then `inputValue()`; 19-*: `await expect(gridRow(…)).toBeVisible()` then
            # `innerText()`). Detect the gate instead of demanding a hand-written lint-ok, so
            # the frozen, measured files need no edit to pass.
            gated = any("await expect(" in lines[j]
                        for j in range(max(0, i - 4), i - 1))
            if gated:
                continue
            rel = str(path.relative_to(ROOT.parent))
            if line.strip() in ACCEPTED.get(rel, {}):
                continue
            out.append((
                "non-retry-read-value" if not control_flow else "non-retry-read-branch",
                "HIGH" if not control_flow else "REVIEW", i, line.strip(),
                "non-retrying read feeding an assertion (directly, via `return`, or via an "
                "object field). Gate it on a retrying assertion first, or return the LOCATOR "
                "and use a web-first matcher."
                if not control_flow else
                "non-retrying read steering control flow — if it answers about the previous "
                "page the branch is skipped and the test asserts nothing. Confirm it is "
                "deliberate and mark it `// lint-ok: <why>`."))
    return out


def main():
    strict = "--strict" in sys.argv
    findings = []
    for f in sorted(TARGETS):
        body = f.read_text(encoding="utf-8")
        for cls, sev, ln, text, msg in file_level_findings(f, body):
            findings.append((sev, cls, f.relative_to(ROOT.parent), ln, text, msg))
        for i, line in enumerate(body.splitlines(), 1):
            stripped = line.lstrip()
            # skip comment-only lines (incl. JSDoc) and explicit suppressions
            if "lint-ok:" in line or stripped.startswith(("//", "*", "/*")):
                continue
            for cls, sev, rx, msg in CHECKS:
                if rx.search(line):
                    findings.append((sev, cls, f.relative_to(ROOT.parent), i, line.strip(), msg))

    order = {"HIGH": 0, "REVIEW": 1}
    findings.sort(key=lambda x: (order[x[0]], x[1], str(x[2]), x[3]))
    high = [x for x in findings if x[0] == "HIGH"]
    review = [x for x in findings if x[0] == "REVIEW"]

    def dump(group, header):
        if not group:
            return
        print(f"\n{header}")
        last = None
        for sev, cls, path, ln, text, msg in group:
            if cls != last:
                print(f"\n  [{cls}] — {msg}")
                last = cls
            print(f"    {path}:{ln}: {text[:100]}")

    dump(high, "HIGH — near-always a defect; a correct implementation can false-fail on these:")
    dump(review, "REVIEW — legitimate only when scoped/anchored; confirm each (suppress with `// lint-ok: <why>`):")

    print(f"\n{len(high)} HIGH, {len(review)} REVIEW finding(s) across {len(TARGETS)} suite files.")
    if high or (strict and review):
        print("FAIL — resolve HIGH findings (and REVIEW under --strict) before cutting a tag.")
        return 1
    print("OK — no HIGH findings." + ("" if not review else " Review the REVIEW findings above."))
    return 0

if __name__ == "__main__":
    sys.exit(main())
