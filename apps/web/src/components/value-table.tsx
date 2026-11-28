import type { ValueView } from "@paperless/server/client";

import ReviewActions from "./review-actions.tsx";

const GAP_STYLES = {
	absent: "border-zinc-500/40 bg-zinc-500/10 text-zinc-200",
	unproven: "border-amber-500/40 bg-amber-500/10 text-amber-200",
	unanswered: "border-violet-500/40 bg-violet-500/10 text-violet-200",
} as const;

const STATUS = {
	pending: { label: "pending", style: "border-sky-500/40 bg-sky-500/10 text-sky-200" },
	approved: { label: "approved", style: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" },
	corrected: { label: "corrected", style: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" },
	carried_over: { label: "carried over", style: "border-zinc-500/40 bg-zinc-500/10 text-zinc-300" },
} as const;

function fieldLabel(field: string): string {
	return field.replaceAll("_", " ");
}

function reviewText(review: NonNullable<ValueView["review"]>): string {
	const verdict = review.verdict === "corrected" ? `corrected to ${review.correctedValue ?? ""}` : "approved";

	return `${verdict} by ${review.reviewer}${review.note === null ? "" : ` — "${review.note}"`}`;
}

function ValueCell({ value }: { value: ValueView }) {
	return (
		<div className="grid gap-1">
			{value.gap === null ? (
				<span className="font-mono">{value.value}</span>
			) : (
				<>
					<span className={`w-fit rounded border px-2 py-0.5 text-xs font-medium ${GAP_STYLES[value.gap.class]}`}>
						Gap · {value.gap.class}
					</span>
					<span className="text-muted-foreground text-xs">{value.gap.reason}</span>
				</>
			)}
			{value.ambiguous ? (
				<span className="w-fit rounded border border-amber-500/40 px-2 py-0.5 text-xs text-amber-200">
					ambiguous evidence · {value.locations.length} matches
				</span>
			) : null}
			{value.review === null ? null : <span className="text-muted-foreground text-xs">{reviewText(value.review)}</span>}
			{value.changed === false && value.status === "pending" ? (
				<span className="text-muted-foreground text-xs">Unchanged from the previous version (not reviewed there)</span>
			) : null}
			{value.changed === true && value.previous !== null ? (
				<span className="rounded border border-sky-500/30 bg-sky-500/5 px-2 py-1 text-xs text-sky-100">
					Changed. Previously{" "}
					<span className="font-mono">{value.previous.value ?? `gap (${value.previous.gap?.class ?? ""})`}</span>
					{value.previous.review === null ? ", not reviewed" : `, ${reviewText(value.previous.review)}`}
				</span>
			) : null}
		</div>
	);
}

// Pending values first, so what needs a decision is at the top (R28); field order otherwise.
function attention(value: ValueView): number {
	if (value.status !== "pending") {
		return 2;
	}

	return value.changed === true ? 0 : 1;
}

// One row per field: its status, the value or gap, the evidence beside it, and the review actions.
export default function ValueTable({ values }: { values: ValueView[] }) {
	const ordered = values.toSorted((a, b) => attention(a) - attention(b));

	return (
		<table className="w-full text-sm">
			<thead className="text-muted-foreground text-left text-xs">
				<tr>
					<th className="w-1/6 px-4 py-2 font-normal">Field</th>
					<th className="w-1/4 px-4 py-2 font-normal">Value</th>
					<th className="px-4 py-2 font-normal">Evidence</th>
					<th className="w-1/5 px-4 py-2 font-normal">Review</th>
				</tr>
			</thead>
			<tbody>
				{ordered.map((value) => (
					<tr key={value.id} className={`border-t align-top ${value.status === "carried_over" ? "opacity-70" : ""}`}>
						<th
							scope="row"
							aria-label={`${fieldLabel(value.field)}, ${STATUS[value.status].label}`}
							className="px-4 py-3 text-left font-normal"
						>
							<div className="grid gap-1">
								<span className="capitalize">{fieldLabel(value.field)}</span>
								<span className={`w-fit rounded border px-2 py-0.5 text-xs ${STATUS[value.status].style}`}>
									{STATUS[value.status].label}
								</span>
							</div>
						</th>
						<td className="px-4 py-3">
							<ValueCell value={value} />
						</td>
						<td className="px-4 py-3">
							{value.evidence === null ? (
								<span className="text-muted-foreground text-xs">No evidence</span>
							) : (
								<blockquote
									className={`border-l-2 pl-3 font-mono text-xs whitespace-pre-wrap ${value.gap === null ? "border-emerald-500/60" : "border-amber-500/60 line-through decoration-amber-500/60"}`}
								>
									{value.evidence}
								</blockquote>
							)}
						</td>
						<td className="px-4 py-3">
							<ReviewActions value={value} />
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
