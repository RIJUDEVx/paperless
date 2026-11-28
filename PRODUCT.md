# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Lomi Labs reviewers: people who check every LLM-extracted value from client PDFs (invoices, leases, market reports) against the exact passage it came from, before the value is trusted. Secondary audience: Lomi Labs engineers evaluating this take-home, who will click through the seeded documents and upload a revised invoice.

## Product Purpose

Turn client PDFs into trusted structured values. An LLM proposes each value with verbatim evidence; a reviewer approves it or corrects it; when a client sends a revised version, reviews whose evidence did not change carry over, so reviewed work is never thrown away.

Success: a reviewer understands what needs their attention within five seconds of opening a page, and after a revision re-reviews only the values that changed (for the sample revised invoice, exactly the two changed fields).

## Positioning

Every value is backed by a quote validated against that version's own text; anything the system cannot prove is shown as a gap with a reason, never a guess. Review work survives document revisions.

## Operating Context

Desktop browser review sessions. Documents arrive as one-page PDFs and are sometimes revised. Extraction runs in the background, so a document's status changes while the reviewer is looking at the list.

## Capabilities and Constraints

- **Document list**: each document's extraction status (`queued`, `extracting`, `extracted`, `failed`), current version, and review progress (pending, approved, corrected, carried over).
- **Document detail**: each value beside its source quote; highlighting the quote within the document text is welcome but optional.
- **Review actions**: approve a value as-is, or correct it with a value and an optional note.
- **Gaps**: always visible with their reason.
- **After a re-extraction**: carried-over values are distinguishable from newly pending ones, and a changed value shows its previous value and review beside it.
- **Failure**: a `failed` document is visible and retryable.
- Clarity matters more than polish.
- **Earlier versions**: each opens read-only, with its own values, reviews and PDF.
- **Decided**: a correction sits beside the value; the UI streams; a new version is rejected while the current one is extracting (reasons in the README).

## Evidence on Hand

The brief's fixtures only: four sample PDFs (an invoice, its revised version, a lease excerpt, a market report excerpt), the document manifest, and the expected fields per document type. No real client data, customers, metrics, or testimonials exist; never invent them.

## Product Principles

- **Attention first**: what needs a reviewer's decision is obvious at a glance; finished work recedes.
- **Evidence beside every value**: a value is never shown without the passage it came from, or the reason it has none.
- **Gaps are visible**: missing or unproven values are shown, never hidden or guessed.
- **Nothing reviewed is lost**: revisions build on earlier reviews instead of replacing them.
