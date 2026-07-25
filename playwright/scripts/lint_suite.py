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
]

def main():
    strict = "--strict" in sys.argv
    findings = []
    for f in sorted(TARGETS):
        for i, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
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
