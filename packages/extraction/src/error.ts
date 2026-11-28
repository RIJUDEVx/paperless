export type FailureKind = "parse" | "llm_timeout" | "llm_error" | "invalid_output" | "internal";

// A failure the job ledger records as the version's failure kind. It carries whatever
// prompt and raw response existed, so a failed attempt stays debuggable (R17).
export class ExtractionError extends Error {
	readonly kind: FailureKind;
	readonly permanent: boolean;
	readonly prompt: string | undefined;
	readonly rawResponse: string | undefined;

	constructor(
		kind: FailureKind,
		message: string,
		options: { permanent?: boolean; prompt?: string; rawResponse?: string; cause?: unknown } = {},
	) {
		super(message, { cause: options.cause });
		this.name = "ExtractionError";
		this.kind = kind;
		this.permanent = options.permanent ?? false;
		this.prompt = options.prompt;
		this.rawResponse = options.rawResponse;
	}
}
