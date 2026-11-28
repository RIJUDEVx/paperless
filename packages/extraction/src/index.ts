// The extraction module: parse a PDF once into the text evidence is checked against,
// then ask the LLM for the document type's fields and keep only values whose evidence
// passes the verbatim check and the value check (ADR-0004).
export { parsePdf } from "#/parse.ts";

export type { PageSize, ParsedPdf, TextItem } from "#/parse.ts";

export { checkAnswers, extractValues } from "#/extract.ts";

export type { ExtractInput, ExtractedValue, Extraction } from "#/extract.ts";

export { gapClass } from "#/gaps.ts";

export type { GapClass, GapKind } from "#/gaps.ts";

export type { Box, EvidenceLocation } from "#/locate.ts";

export { ExtractionError } from "#/error.ts";

export type { FailureKind } from "#/error.ts";

export { DOCUMENT_TYPES, FIELDS } from "#/fields.ts";

export { sameEvidence } from "#/normalize.ts";

export { canonicalize } from "#/value-check.ts";

export type { DocumentType, FieldSpec, FieldType } from "#/fields.ts";

export { llmConfig } from "#/config.ts";

export type { LlmConfig, LlmSettings } from "#/config.ts";

export { answerSchema, parseStoredResponse } from "#/schema.ts";
