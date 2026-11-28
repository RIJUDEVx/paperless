import { DotmSquare3 } from "@paperless/ui/dot-matrix-loader";
import { Check } from "lucide-react";

import type { ExtractionStep } from "#/lib/live.ts";
import { STEPS } from "#/lib/steps.ts";

function Marker({ state }: { state: "done" | "current" | "next" }) {
	if (state === "done") {
		return <Check className="size-3.5 text-emerald-400" aria-hidden="true" />;
	}

	return (
		<span className={`size-1.5 ${state === "current" ? "bg-sky-400" : "bg-muted-foreground/40"}`} aria-hidden="true" />
	);
}

function stateOf(index: number, current: number): "done" | "current" | "next" {
	if (index === current) {
		return "current";
	}

	return index < current ? "done" : "next";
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
		<section className="bg-card grid gap-5 border p-5" aria-live="polite">
			<div className="flex items-center gap-4">
				<DotmSquare3 size={32} dotSize={4} ariaLabel={status === "queued" ? "Queued" : "Extracting"} />
				<div className="grid gap-0.5">
					<p className="font-medium">{status === "queued" ? "Queued for extraction" : "Extracting values"}</p>
					<p className="text-muted-foreground text-xs">
						You can leave this page; extraction continues in the background.
					</p>
				</div>
			</div>
			<ol className="grid gap-2 text-sm">
				{STEPS.map((each, index) => {
					const state = stateOf(index, current);

					return (
						<li
							key={each.step}
							aria-current={state === "current" ? "step" : undefined}
							className={`flex items-center gap-3 ${state === "next" ? "text-muted-foreground" : ""} ${state === "done" ? "text-muted-foreground" : ""}`}
						>
							<span className="grid size-4 place-items-center">
								<Marker state={state} />
							</span>
							{each.label}
						</li>
					);
				})}
			</ol>
		</section>
	);
}
