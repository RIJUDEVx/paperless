# Unchanged evidence, however it is quoted; text values as printed

Amends [ADR-0005](./0005-carry-over-by-evidence-and-value.md) (what counts as the same passage) and [ADR-0004](./0004-evidence-checks.md) (what is stored once the value check passes). The rest of both stands.

On the sample invoice a real model broke the brief's "exactly the changed values" in two ways, neither of which the scripted emulator could show:

- It quoted the vendor with its address line in version 1 and alone in version 2.
- It answered `Meridian Office Supplies LLC` for a line printed in capitals, on one version only.

## Decisions

1. **Evidence is unchanged** when the two quotes are the same, or when each quote stands verbatim in *both* versions' parsed text. Both comparisons use ADR-0004's normalisation. The values must still be equal, and location still never counts.
2. **A text value is stored with the letters its evidence prints.** The value check ignores case, so the model's capitals carry no information. Its own answer stays in `llm_value`, and the prompt asks for text exactly as printed.

## Why both directions

The revised invoice adds "supersedes the version issued on 2025-09-14". If the model quotes that sentence for the issue date, version 1's quote is still in version 2, but the new quote is not in version 1. The reviewer never saw that passage, so the value is pending.

## Considered options

- **Compare only the quotes (ADR-0005 as written):** rejected. It reopened an approved value in one run of three.
- **Old quote still in the new text:** rejected. It would carry the approval onto the new sentence above.
- **Compare values ignoring case:** rejected. Two spellings of one value would then be stored and shown, and a reviewer would see the model's, not the document's.

## Consequences

- With DeepSeek, 12 of 12 runs of the revised invoice left exactly two values to review.
- A model can still differ in ways this does not cover, such as giving a shorter name. Golden evals (docs/enhancements.md) would measure that.
