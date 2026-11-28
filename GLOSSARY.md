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

## Extraction

**Field**:
One key a document type expects, with its value type (string, date, money, number, percent).
_Avoid_: Attribute, property

**Value**:
What extraction produced for one field of one version: either data with its evidence, or a gap.
_Avoid_: Result, extraction, answer

**Evidence**:
The exact passage of the version's parsed text a value was read from.
_Avoid_: Quote, citation, snippet, source

**Gap**:
A value with no data and a stated reason: the field was not found, or its evidence failed the verbatim check.
_Avoid_: Missing value, null, blank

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
A review supplying the right value, with an optional note.
_Avoid_: Edit, override, fix

**Pending**:
A value with no review yet, or whose evidence changed since the previous version.
_Avoid_: Unreviewed, open, todo

**Carried over**:
A value whose evidence is unchanged from the previous version, keeping that version's review.
_Avoid_: Inherited, copied, migrated
