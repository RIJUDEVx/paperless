# Carry-over: same evidence and same value, never location

When a new version is extracted, each value is compared with the same field in the newest earlier version that was extracted. The earlier review carries over only when **both** of these hold:

- **The evidence is unchanged**, compared the way the verbatim check compares it (ADR-0004): NFKC, folded quotes and dashes, all whitespace removed. Either both versions quote the same passage, or each version's quote stands verbatim in *both* versions' parsed text.
- **The canonical value is equal**, and the gap kind too when the value is a gap.

Otherwise the value is **pending**, with the previous value and its review shown beside it. The comparison runs inside the fenced success transaction, so a new version's values and their carried reviews appear together or not at all.

## Why not location

The revised invoice adds a "(REVISED)" header and a two-line paragraph, so every line below moves down. Its due date and total change; its invoice number, issue date and vendor do not. Character offsets or page positions would mark all five as changed. Comparing the passage text marks exactly the two that changed, which is the brief's stated test.

## Why a different quote can still be unchanged evidence

A model does not always quote the same amount of text. On the sample invoice a real model quoted the vendor with its address line in version 1 and alone in version 2. The PDF had not changed there, yet comparing only the two quotes sent an approved value back to the reviewer, in one run of three. When both quotes stand in both texts, the document kept everything either quote relied on.

Checking both directions matters. The revised invoice adds "supersedes the version issued on 2025-09-14". If the model quotes that sentence for the issue date, version 1's quote is still in version 2, but the new quote is not in version 1, so the value is pending.

## Why text is stored as printed

The value check ignores case, so a model may answer "Meridian Office Supplies LLC" for a line printed in capitals, on one version only. Text values are therefore stored with the letters their evidence prints; the model's own answer stays in `llm_value`.

## Why the value too

Equal evidence with a different value means the model read the same passage differently. The reviewer approved the earlier reading, not this one, so it must be looked at again. Equal values whose quotes are not both in both versions are pending too: the reviewer approved a value backed by a passage, and the backing changed.

## Consequences

- Reviews are append-only rows. A carried-over review is a new row pointing at the review it copies (`carried_from_review_id`), so version 1's reviews stay exactly as they were.
- Only the current version is reviewable. Carry-over reads the earlier version's latest review as it stood when the next version was extracted; reviewing an old version later would change nothing anyone sees.
- A previous value that was never reviewed carries nothing over. Its successor is pending whether or not it changed, but `changed: false` still tells the reviewer it matches.
