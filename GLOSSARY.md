# Paperless

Turning client PDFs into reviewed, trusted values: extraction proposes, a reviewer decides.

## Documents

**Document**:
A client's file tracked across all its versions, with one document type.
_Avoid_: File, upload

**Document type**:
The kind of document (`invoice`, `lease`, `market_report`); it decides which fields are extracted.
_Avoid_: Category, kind

**Version**:
One uploaded PDF of a document, numbered from 1 and immutable once uploaded.
_Avoid_: Revision, copy

**Parsed text**:
The text taken from one version's PDF; the only text evidence is checked against.
_Avoid_: Content, OCR output

**Extraction status**:
Where a version's extraction stands: `queued`, `extracting`, `extracted`, or `failed`.
_Avoid_: Job state, progress

**Extraction attempt**:
One run of extraction against one version, with the prompt and raw response that run produced. A version can have several; at most one produces its values.
_Avoid_: Job, run, task

**Interrupted**:
A failed extraction whose attempt died mid-run (a restart, a crash, a killed container) rather than failing on its own terms.
_Avoid_: Crashed, stalled, stuck

**Checkpoint**:
A finished stage of an extraction attempt whose output is kept so a later attempt can reuse it: the parsed text, or a complete LLM response.
_Avoid_: Snapshot, save point

**Retry**:
Starting a new extraction attempt for a version whose extraction failed. Not a new version.
_Avoid_: Re-run, re-extraction

**Resume**:
A retry of an interrupted version that reuses its checkpoints instead of starting over.
_Avoid_: Restart, continue

## Extraction

**Field**:
One key a document type expects, with its value type (string, date, money, number, percent).
_Avoid_: Attribute, property

**Value**:
What extraction produced for one field of one version: either data with its evidence, or a gap.
_Avoid_: Result, extraction, answer

**Field description**:
The wording that tells extraction which passage a field means, precise enough to pass over its decoys.
_Avoid_: Hint, instruction

**Decoy**:
A passage that resembles a field's value but is not it, such as last quarter's vacancy rate or a late charge beside the rent.
_Avoid_: Distractor, false match

**Evidence**:
The exact passage of the version's parsed text a value was read from.
_Avoid_: Quote, citation, snippet, source

**Verbatim check**:
The test that a value's evidence appears in its own version's parsed text, differing at most in whitespace and quote or dash style. Failing it turns the value into a gap.
_Avoid_: Validation, hallucination check

**Evidence location**:
Where a value's evidence sits on its version's pages; one piece of evidence can span several lines.
_Avoid_: Highlight, bounding box, position

**Gap**:
A value with no data and a stated reason: the field was not found, or its evidence failed the verbatim check.
_Avoid_: Missing value, null, blank

**Gap class**:
What a gap tells the reviewer: **absent** (extraction found no such field), **unproven** (extraction claimed a value but it failed the verbatim or value check), or **unanswered** (extraction skipped the field).
_Avoid_: Gap type, error type

**Re-extraction**:
Extracting a new version of a document that already has reviewed values.
_Avoid_: Re-run, refresh

## Review

**Reviewer**:
The person who checks each value against its evidence.
_Avoid_: User, annotator

**Review**:
A reviewer's verdict on one value: an approval or a correction.
_Avoid_: Check, validation

**Approval**:
A review accepting the value as extracted.
_Avoid_: Confirmation, sign-off

**Correction**:
A review supplying the right value, with an optional note. It sits beside the extracted value, which stays as extracted.
_Avoid_: Edit, override, fix

**Gap approval**:
An approval of a gap: the reviewer confirms the field really is absent from the document.
_Avoid_: Dismissal, ignore

**Pending**:
A value with no review yet, or whose evidence or value changed since the previous version.
_Avoid_: Unreviewed, open, todo

**Previous value**:
For a value that changed in a new version, the earlier version's value and its review, shown beside it.
_Avoid_: Old value, diff

**Review progress**:
The counts of a version's values that are pending, approved, corrected, and carried over.
_Avoid_: Progress (alone), stats

**Carried over**:
A value that, with its evidence, is unchanged from the previous version, keeping that version's review.
_Avoid_: Inherited, copied, migrated
