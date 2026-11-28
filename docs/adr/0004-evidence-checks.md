# Evidence checks: whitespace-free verbatim match, then the value must be in its evidence

_How a passing text value is stored is amended by [ADR-0006](./0006-unchanged-evidence-and-values-as-printed.md)._

A value is kept only if two checks pass against its own version's stored parsed text. Otherwise it is stored as a gap with a reason.

1. **Verbatim check.** Both the evidence and the parsed text are normalised: NFKC, non-breaking and thin spaces to a space, curly quotes to straight, en and em dashes to a hyphen, and then **all whitespace removed**. Lease clauses wrap mid-sentence, the invoice pads with runs of spaces, and pdf.js joins items with or without a space unpredictably. Collapsing whitespace would still miss these cases; removing it does not. The normalised text keeps a map back to raw offsets, so a match still locates on the page. No match gives the gap `evidence_not_verbatim`. More than one match keeps the value, flags it `ambiguous`, and stores every location (up to 5).
2. **Value check.** The value must be readable from its own evidence, which makes "never calculate" something we enforce rather than ask for.
   - **Money, numbers and percentages:** compare **numeric tokens**, not digit substrings. A substring test would let `4` pass on `4.2%` and `235` pass on `$2,350.00`. So `$1,985` matches `1985.00`, and `twenty-four (24)` passes on its 24.
   - **Dates:** may appear as ISO, `Month D, YYYY`, `D Month YYYY` or US `MM/DD/YYYY`.
   - **Strings:** must appear case-insensitively after normalisation.

   A failure gives the gap `value_not_in_evidence`.

These checks catch made-up quotes and computed values. They do not catch a real quote attached to the wrong field, for example last quarter's vacancy rate. Field descriptions guard against that, and so does the reviewer. A System One model to verify that a quote supports its value is listed in `docs/enhancements.md`.

## Considered options

- **Fuzzy matching with a similarity threshold:** rejected. It passes meaning-changing edits, and the brief asks for verbatim.
- **Asking the model for whole lines:** rejected. Wrapped clauses have no single line, and longer evidence drifts more between versions, which hurts carry-over.
