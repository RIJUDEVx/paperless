import type { ExtractionStep } from "#/lib/live.ts";

export const STEPS: { step: ExtractionStep; label: string }[] = [
	{ step: "parsing", label: "Reading the PDF" },
	{ step: "asking_llm", label: "Asking the LLM" },
	{ step: "checking", label: "Checking evidence" },
	{ step: "saving", label: "Saving values" },
];

export function stepLabel(step: ExtractionStep): string {
	return STEPS.find((each) => each.step === step)?.label ?? step;
}
