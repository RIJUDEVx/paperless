import type { ReviewProgress } from "@paperless/server/client";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { api, readError } from "#/lib/api.ts";
import { useLive } from "#/lib/live.ts";

import ExtractionProgress from "./extraction-progress.tsx";
import FailedPanel from "./failed-panel.tsx";
import NewVersionForm from "./new-version-form.tsx";
import StatusBadge from "./status-badge.tsx";
import ValueTable from "./value-table.tsx";

// What needs the reviewer, first: pending values, then gaps; reviewed work last.
function summaryText(progress: ReviewProgress, gaps: number): string {
	const parts = [
		progress.pending > 0 ? `${progress.pending} pending review` : "All values reviewed",
		gaps > 0 ? `${gaps} gap${gaps === 1 ? "" : "s"}` : null,
		progress.carriedOver > 0 ? `${progress.carriedOver} carried over` : null,
		progress.approved + progress.corrected > 0 ? `${progress.approved + progress.corrected} reviewed` : null,
	];

	return parts.filter((part) => part !== null).join(" · ");
}

async function fetchDocument(documentId: string) {
	const response = await api().documents[":id"].$get({ param: { id: documentId } });

	if (response.status !== 200) {
		throw new Error(await readError(response));
	}

	return await response.json();
}

// The live summary says when something changed; its `updatedAt` is part of the query
// key, so the full document (with values) is fetched again exactly then.
export default function DocumentDetail({ documentId }: { documentId: string }) {
	const { documents, steps } = useLive();
	const live = documents.get(documentId);

	const query = useQuery({
		queryKey: ["document", documentId, live?.updatedAt],
		queryFn: async () => await fetchDocument(documentId),
		placeholderData: (previous) => previous,
	});

	if (query.error) {
		return <p className="p-6 text-sm text-red-300">{query.error.message}</p>;
	}

	const document = query.data;

	if (document === undefined) {
		return <p className="text-muted-foreground p-6 text-sm">Loading…</p>;
	}

	const version = live?.currentVersion ?? document.currentVersion;
	const gaps = document.values.filter((value) => value.gap !== null).length;

	return (
		<main className="mx-auto grid w-full max-w-5xl content-start gap-4 px-4 py-6">
			<Link to="/" className="text-muted-foreground text-sm underline-offset-2 hover:underline">
				← Documents
			</Link>
			<header className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-lg font-medium">{document.title}</h1>
					<p className="text-muted-foreground text-sm">
						{document.type.replace("_", " ")} · version {version.number}
						{document.currentVersion.model === null
							? ""
							: ` · ${document.currentVersion.provider} ${document.currentVersion.model}`}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-3">
					<NewVersionForm
						documentId={document.id}
						busy={version.status === "queued" || version.status === "extracting"}
					/>
					<StatusBadge version={version} />
				</div>
			</header>

			{version.status === "queued" || version.status === "extracting" ? (
				<ExtractionProgress status={version.status} step={steps.get(version.id)} />
			) : null}

			{version.status === "failed" ? <FailedPanel version={version} /> : null}

			{version.status === "extracted" &&
			document.currentVersion.id === version.id &&
			document.currentVersion.status === "extracted" ? (
				<section className="bg-card rounded-lg border">
					<p className="border-b px-4 py-3 text-sm">{summaryText(document.progress, gaps)}</p>
					<ValueTable values={document.values} />
				</section>
			) : null}
		</main>
	);
}
