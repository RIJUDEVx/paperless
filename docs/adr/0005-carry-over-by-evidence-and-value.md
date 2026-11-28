# Carry-over: same evidence and same value, never location

_What counts as the same passage is amended by [ADR-0006](./0006-unchanged-evidence-and-values-as-printed.md)._

When a new version is extracted, each value is compared with the same field in the newest earlier version that was extracted. The earlier review carries over only when **both** of these hold:

- **The evidence is the same passage**, compared the way the verbatim check compares it (ADR-0004): NFKC, folded quotes and dashes, all whitespace removed.
- **The canonical value is equal**, and the gap kind too when the value is a gap.

Otherwise the value is **pending**, with the previous value and its review shown beside it. The comparison runs inside the fenced success transaction, so a new version's values and their carried reviews appear together or not at all.

## Why not location

The revised invoice adds a "(REVISED)" header and a two-line paragraph, so every line below moves down. Its due date and total change; its invoice number, issue date and vendor do not. Character offsets or page positions would mark all five as changed. Comparing the passage text marks exactly the two that changed, which is the brief's stated test.

## Why the value too

Equal evidence with a different value means the model read the same passage differently. The reviewer approved the earlier reading, not this one, so it must be looked at again. Equal values with different evidence (the model quoted another passage) are pending too: the reviewer approved a value backed by a passage, and the backing changed.

## Consequences

- Reviews are append-only rows. A carried-over review is a new row pointing at the review it copies (`carried_from_review_id`), so version 1's reviews stay exactly as they were.
- Only the current version is reviewable. Carry-over reads the earlier version's latest review as it stood when the next version was extracted; reviewing an old version later would change nothing anyone sees.
- A previous value that was never reviewed carries nothing over. Its successor is pending whether or not it changed, but `changed: false` still tells the reviewer it matches.
