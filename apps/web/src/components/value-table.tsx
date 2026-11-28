import type { ValueView } from "@paperless/server/client";

const GAP_STYLES = {
	absent: "border-zinc-500/40 bg-zinc-500/10 text-zinc-200",
	unproven: "border-amber-500/40 bg-amber-500/10 text-amber-200",
	unanswered: "border-violet-500/40 bg-violet-500/10 text-violet-200",
} as const;

function fieldLabel(field: string): string {
	return field.replaceAll("_", " ");
}

function GapCell({ gap }: { gap: NonNullable<ValueView["gap"]> }) {
	return (
		<div className="grid gap-1">
			<span className={`w-fit rounded border px-2 py-0.5 text-xs font-medium ${GAP_STYLES[gap.class]}`}>
				Gap · {gap.class}
			</span>
			<span className="text-muted-foreground text-xs">{gap.reason}</span>
		</div>
	);
}

// One row per field: the value or its gap, with the evidence it was read from beside it.
export default function ValueTable({ values }: { values: ValueView[] }) {
	return (
		<table className="w-full text-sm">
			<thead className="text-muted-foreground text-left text-xs">
				<tr>
					<th className="w-1/5 px-4 py-2 font-normal">Field</th>
					<th className="w-1/4 px-4 py-2 font-normal">Value</th>
					<th className="px-4 py-2 font-normal">Evidence</th>
				</tr>
			</thead>
			<tbody>
				{values.map((value) => (
					<tr key={value.id} className="border-t align-top">
						<td className="px-4 py-3 capitalize">{fieldLabel(value.field)}</td>
						<td className="px-4 py-3">
							{value.gap === null ? (
								<div className="grid gap-1">
									<span className="font-mono">{value.value}</span>
									{value.ambiguous ? (
										<span className="w-fit rounded border border-amber-500/40 px-2 py-0.5 text-xs text-amber-200">
											ambiguous evidence · {value.locations.length} matches
										</span>
									) : null}
								</div>
							) : (
								<GapCell gap={value.gap} />
							)}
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
					</tr>
				))}
			</tbody>
		</table>
	);
}
