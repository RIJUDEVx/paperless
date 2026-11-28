import { DotmSquare3 } from "@paperless/ui/dot-matrix-loader";

import type { ExtractionStep } from "#/lib/live.ts";
import { STEPS } from "#/lib/steps.ts";

function stepClass(index: number, current: number): string {
	if (index === current) {
		return "text-foreground";
	}

	return index < current ? "text-muted-foreground line-through" : "text-muted-foreground";
}

// The progress screen (D5): the extraction status and, while extracting, the live step.
export default function ExtractionProgress({
	status,
	step,
}: {
	status: "queued" | "extracting";
	step: ExtractionStep | undefined;
}) {
	const current = step === undefined ? -1 : STEPS.findIndex((each) => each.step === step);

	return (
		<section className="bg-card flex flex-col items-center gap-4 rounded-lg border px-4 py-10" aria-live="polite">
			<DotmSquare3 size={40} dotSize={5} ariaLabel={status === "queued" ? "Queued" : "Extracting"} />
			<p className="font-medium">{status === "queued" ? "Queued for extraction" : "Extracting values"}</p>
			<ol className="grid gap-1 text-sm">
				{STEPS.map((each, index) => (
					<li key={each.step} className={stepClass(index, current)}>
						{index === current ? "▸ " : "  "}
						{each.label}
					</li>
				))}
			</ol>
			<p className="text-muted-foreground text-xs">You can leave this page; extraction continues in the background.</p>
		</section>
	);
}
