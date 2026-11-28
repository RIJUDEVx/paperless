# @paperless/extraction

The module that turns a PDF into checked values. It parses the PDF once, asks the LLM for the fields the document type expects, and keeps only the values whose evidence passes two checks. It has no database and no queue. The [worker](../../apps/worker/README.md) decides how results are stored, so this package's interface doesn't change when the queue or the database does.

## What goes in and out

```
PDF bytes ──parsePdf──▶ ParsedPdf (text items, page sizes)
                             │
                             ▼
          extractValues (LLM call, schema-checked reply)
                             │
                             ▼
          checkAnswers (verbatim check + value check, ADR-0004)
                             │
                             ▼
          Extraction: values with evidence locations, and gaps with a class and reason
```

- **`parsePdf`** reads the PDF's text with its positions. It keeps the text as the one source evidence is checked against. The parse is saved, so a retry doesn't parse again.
- **`extractValues`** builds the prompt for the document type, calls the LLM, and checks the reply's structure against the type's schema.
- **`checkAnswers`** applies the two checks to each answer and turns failures into gaps.
- **`Extraction`** holds what the worker stores: each value with its evidence and the boxes it covers on the page, and each gap with its kind and class.

## Public exports

| Export | Use |
|---|---|
| `parsePdf` | PDF → `ParsedPdf`. Also `PageSize`, `TextItem`, `ParsedPdf` types. |
| `extractValues`, `checkAnswers` | The LLM call and the checks. `ExtractInput`, `ExtractedValue`, `Extraction` types. |
| `llmConfig` | The provider, model and timeout for the settings in the root `.env.schema`. `LlmSettings` and `LlmConfig` types. |
| `DOCUMENT_TYPES`, `FIELDS` | The three document types and the fields each expects (with a description for each field). |
| `gapClass`, `GapKind`, `GapClass` | Maps a gap kind to the class the reviewer sees. |
| `Box`, `EvidenceLocation` | Where evidence sits on the page, as fractions. |
| `canonicalize` | The normal form a field's value is stored in, used for corrections as well as extraction. |
| `sameEvidence` | Whether evidence is unchanged between two versions, given each version's quote and text ([ADR-0006](../../docs/adr/0006-unchanged-evidence-and-values-as-printed.md)). |
| `ExtractionError`, `FailureKind` | An error with a kind (`llm_timeout`, `invalid_output`, and so on) and a `permanent` flag. |

## Document types and fields

Defined in `src/fields.ts`. Each field has a type (`string`, `date`, `money`, `number`, `percent`) and a description that tells the model which line to use and which lines to ignore. The descriptions are written against the decoys in the sample documents: for example, the invoice's `issue_date` ignores a date mentioned in a note that a version supersedes an earlier one.

| Type | Fields |
|---|---|
| `invoice` | `invoice_number`, `issue_date`, `due_date`, `vendor_name`, `total_amount` |
| `lease` | `tenant_name`, `monthly_rent`, `security_deposit`, `lease_start`, `term_months` |
| `market_report` | `report_quarter`, and the market figures such as median household income |

A test keeps this list in step with `fixtures/expected-fields.json`.

## The LLM call

`src/llm.ts` uses the Vercel AI SDK. `src/config.ts` chooses the provider from the settings, and `src/model.ts` builds its model:

| Provider | API |
|---|---|
| Anthropic, emulator | Messages |
| OpenAI | Responses, with `store: false` so OpenAI keeps no copy of the document |
| OpenCode | Messages for `claude-*`, Responses for `gpt-*`, Chat Completions for the rest |

The prompt, schema and checks are the same for all of them.

- The schema is strict: every property is required and nullable (`found`, `value`, `evidence`, `gap_reason`). Anthropic's and OpenAI's structured outputs reject optional properties and `oneOf` unions, so the rest of the typing happens in code afterwards. `src/schema.ts` documents the reason.
- Retries: the SDK retries transient failures twice.
- Timeouts: the call is aborted after `LLM_TIMEOUT_MS` and fails as `llm_timeout`. A reply that doesn't match the schema fails as `invalid_output` and is permanent.
- The prompt says the document text is data, not instructions.
- The raw reply and the prompt are returned with the result, so the worker can save them for review and for resume.

With no key, `llmConfig` points the same client at the local emulator (`AI_BASE_URL`), so tests and the demo use the same code path.

## How a value is checked

Both checks run against the version's own parsed text.

1. **Verbatim check.** The evidence must appear in the text after normalisation: NFKC, curly quotes and dashes folded, and all whitespace removed. Whitespace is removed because lease clauses wrap mid-sentence and the invoice pads with runs of spaces. `src/normalize.ts` has the rules.
2. **Value check.** The value must be readable from its evidence. Numbers compare as whole tokens, so `4` never passes on `4.2%`. Dates may be written several ways. Calculated values fail. A text value that passes is stored with the capitals the document prints, not the model's. `src/value-check.ts` has the rules.

Gaps fall into three classes, which the review page shows:

| Class | Meaning | Gap kinds |
|---|---|---|
| **absent** | The model says the document doesn't state the field. | `not_found` |
| **unproven** | The model gave a value, but its evidence or value failed a check. | `evidence_not_verbatim`, `value_not_in_evidence`, `invalid_type` |
| **unanswered** | The reply left the field out. | `not_returned` |

Evidence locations come from `src/locate.ts`. A quote maps back onto the text items it covers, and each line of the quote becomes one box, as page fractions with the origin at the top left. The boxes stay correct at any zoom.

## Layout

```
src/
  index.ts         the public exports
  parse.ts         PDF → text items and page sizes
  locate.ts        evidence range → boxes
  normalize.ts     normalisation for the verbatim check
  value-check.ts   the value check and canonicalize
  extract.ts       extractValues and checkAnswers
  llm.ts           the LLM call and its errors
  model.ts         the AI SDK model for a config
  schema.ts        the strict reply schema and stored-reply parsing
  fields.ts        fields per document type
  gaps.ts          gap kinds and classes
  config.ts        LlmConfig and llmConfig
  error.ts         ExtractionError
  *.unit.test.ts   normalisation and schema tests
test/
  extract.integration.test.ts  the whole pipeline against the emulator
```

## Tests

Run from the repo root: `pnpm test:unit`, `pnpm test:integration`.

### Unit: `src/normalize.unit.test.ts` and `src/schema.unit.test.ts`

| Test | What it guards |
|---|---|
| maps every match back to raw text that normalises to the evidence | Evidence locations point at the right characters, even after curly quotes, dashes and runs of whitespace are folded. A wrong mapping would highlight the wrong part of the PDF. |
| finds nothing for evidence made only of whitespace | An empty quote never matches, so a blank evidence string can't pass the verbatim check. |
| stays inside the providers' strict subset for each document type (×3) | Every property is required and no object is open, which Anthropic's and OpenAI's structured outputs need. A new field that breaks this would fail in production, not in the emulator. |

### Integration: `test/extract.integration.test.ts`

These run the real pipeline on the sample PDFs. The LLM is the AI emulator, and each test scripts its reply with `setRules`.

| Describe | Test | What it guards |
|---|---|---|
| extraction against the sample documents | reads every invoice field, each with evidence located on the page | A clean reply yields all five invoice values, each with boxes on the page. |
| | accepts evidence that wraps across lines and values written in words or month names | Whitespace-insensitive matching accepts quotes split by a line break, and dates written as words are kept. |
| | records a field the document does not state as an absent gap with its reason | A field the model says is missing becomes an **absent** gap with a reason, not a guess. |
| | flags evidence that matches more than once as ambiguous, with every location | A quote found twice is kept, flagged ambiguous, and lists both locations. |
| providers | extracts the invoice through each provider's API (×5) | Each key reaches the right host and API, and its reply passes the same checks. |
| | sends OpenCode its key as a bearer token, and tells OpenAI not to store the document | A wrong header would fail every call; a missing `store: false` would leave client text with OpenAI. |
| | uses the emulator without a key, and the provider asked for by name among several keys | The choice is always predictable. |
| | refuses settings that contradict each other (×4) | `LLM_EMULATOR`, `LLM_PROVIDER` and the keys always agree, so documents never go somewhere unintended. |
| the evidence checks | turns a quote that is not in the document into an unproven gap | A hallucinated quote is never stored as a value. |
| | keeps a date the model wrote with an abbreviated month, and marks a value with no quote unproven | Abbreviated dates pass the value check; a value without evidence is unproven. |
| | stores text as the document prints it, however the model capitalised or spaced it | A model's change of capitals never reads as a changed value. |
| | fails a reply that leaves a field out as invalid output | A reply missing a field is an `invalid_output` failure, not a partial result. |
| | rejects a digit substring, a computed sum and a decoy's number (×3) | The value check: `4` is not `4.2%`, a sum is not in its evidence, and a decoy value is rejected. |
| failures and checkpoints | fails a malformed reply as invalid output, keeping the prompt and raw text | The failure keeps what the reviewer needs to diagnose it. |
| | fails a provider error as an LLM error that can be retried | A provider error is retryable, not permanent. |
| | fails a reply slower than the timeout as an LLM timeout that can be retried | A slow model is a timeout, and the version can be retried. |
| | reuses a saved response without calling the LLM again | Resume uses a stored reply rather than paying for another call. |
| | fails a PDF without text as a permanent parse failure | A scanned PDF with no text layer fails once, with a permanent reason. |
| (top level) | asks for exactly the fields the brief's expected-fields.json lists | The field list matches the brief's fixture, so the three types can't drift. |

## Changing this package

- Changing a field description changes what the model sees. Re-run the integration tests and check the sample documents by hand.
- A new gap kind needs a class in `src/gaps.ts`; the type system enforces it.
- Canonicalisation is shared by extraction and corrections. A change to it changes how corrections are stored, so check the server's review tests too.
