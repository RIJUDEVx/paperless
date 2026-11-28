import type { DocumentSummary } from "@paperless/server/client";
import { Link } from "@tanstack/react-router";

import { useLive } from "#/lib/live.ts";
import { stepLabel } from "#/lib/steps.ts";

import StatusBadge from "./status-badge.tsx";

// Failed first, then work in progress, then work waiting for a reviewer, then done.
function rank(summary: DocumentSummary): number {
	const { status } = summary.currentVersion;

	if (status === "failed") {
		return 0;
	}

	if (status === "queued" || status === "extracting") {
		return 1;
	}

	return summary.progress.pending > 0 ? 2 : 3;
}

function progressText(summary: DocumentSummary): string {
	if (summary.currentVersion.status !== "extracted") {
		return "—";
	}

	const { pending, carriedOver, approved, corrected } = summary.progress;
	const gaps = summary.progress.gaps.absent + summary.progress.gaps.unproven + summary.progress.gaps.unanswered;
	const reviewed = approved + corrected + carriedOver;

	return [
		pending > 0 ? `${pending} pending` : "reviewed",
		gaps > 0 ? `${gaps} gap${gaps === 1 ? "" : "s"}` : null,
		reviewed > 0 && pending > 0 ? `${reviewed} reviewed` : null,
	]
		.filter((part) => part !== null)
		.join(" · ");
}

export default function DocumentList() {
	const { documents, steps, ready } = useLive();

	const ordered = [...documents.values()].toSorted(
		(a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt),
	);

	return (
		<section className="bg-card rounded-lg border">
			<h2 className="border-b px-4 py-3 font-medium">Documents</h2>
			{ordered.length === 0 ? (
				<p className="text-muted-foreground px-4 py-6 text-sm">{ready ? "No documents yet." : "Loading…"}</p>
			) : (
				<table className="w-full text-sm">
					<thead className="text-muted-foreground text-left text-xs">
						<tr>
							<th className="px-4 py-2 font-normal">Document</th>
							<th className="px-4 py-2 font-normal">Type</th>
							<th className="px-4 py-2 font-normal">Version</th>
							<th className="px-4 py-2 font-normal">Extraction status</th>
							<th className="px-4 py-2 font-normal">Review progress</th>
						</tr>
					</thead>
					<tbody>
						{ordered.map((summary) => {
							const step = steps.get(summary.currentVersion.id);

							return (
								<tr key={summary.id} className="border-t">
									<td className="px-4 py-2">
										<Link
											to="/documents/$documentId"
											params={{ documentId: summary.id }}
											className="underline-offset-2 hover:underline"
										>
											{summary.title}
										</Link>
									</td>
									<td className="text-muted-foreground px-4 py-2">{summary.type.replace("_", " ")}</td>
									<td className="px-4 py-2">v{summary.currentVersion.number}</td>
									<td className="px-4 py-2">
										<span className="flex items-center gap-2">
											<StatusBadge version={summary.currentVersion} />
											{step === undefined || summary.currentVersion.status !== "extracting" ? null : (
												<span className="text-muted-foreground text-xs">{stepLabel(step)}</span>
											)}
										</span>
									</td>
									<td className="text-muted-foreground px-4 py-2">{progressText(summary)}</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			)}
		</section>
	);
}
