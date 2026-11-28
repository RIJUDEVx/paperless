import type { DocumentView } from "@paperless/server/client";
import { Button } from "@paperless/ui/components/button";
import { Skeleton } from "@paperless/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";

import PdfViewer from "#/components/pdf-viewer.tsx";
import ReviewMeter from "#/components/review-meter.tsx";
import ValueList from "#/components/value-list.tsx";
import { api, readError } from "#/lib/api.ts";
import { highlightOf } from "#/lib/highlight.ts";

import DocumentHeader from "./header.tsx";
import ReviewLayout from "./layout.tsx";

async function fetchVersion(versionId: string) {
	const response = await api().versions[":id"].$get({ param: { id: versionId } });

	if (response.status !== 200) {
		throw new Error(await readError(response));
	}

	return await response.json();
}

// An earlier version as it was: its own values, reviews and PDF. Read-only, because only
// the current version is reviewed; a failed one shows why and offers nothing.
export default function EarlierVersion({
	document,
	entry,
	selectedId,
	onSelect,
	onVersion,
}: {
	document: DocumentView;
	entry: DocumentView["versions"][number];
	selectedId: string | null;
	onSelect: (valueId: string) => void;
	onVersion: (number: number) => void;
}) {
	const query = useQuery({
		queryKey: ["document", document.id, "version", entry.id],
		queryFn: async () => await fetchVersion(entry.id),
	});

	const version = query.data;
	const values = version?.values ?? [];
	const selected = values.find((each) => each.id === selectedId) ?? values[0] ?? null;
	const ran = version?.attempts.findLast((attempt) => attempt.model !== null);

	return (
		<ReviewLayout viewer={<PdfViewer versionId={entry.id} title={document.title} highlight={highlightOf(selected)} />}>
			<DocumentHeader
				document={document}
				version={{
					id: entry.id,
					number: entry.number,
					status: entry.status,
					failureKind: version?.failureKind ?? null,
				}}
				time={{ label: "uploaded", at: entry.createdAt }}
				ran={ran ?? null}
				onVersion={onVersion}
			/>

			<output className="mx-5 flex flex-wrap items-center justify-between gap-3 border border-sky-500/30 bg-sky-500/[0.06] px-4 py-3 text-sm">
				<span className="flex items-center gap-2.5">
					<History className="size-4 shrink-0 text-sky-300" aria-hidden="true" />
					Version {entry.number} is an earlier version. It is read-only.
				</span>
				<Button
					type="button"
					variant="outline"
					onClick={() => {
						onVersion(document.currentVersion.number);
					}}
				>
					Open the current version
				</Button>
			</output>

			{query.isPending ? <Skeleton className="mx-5 h-40" /> : null}
			{query.error ? (
				<p role="alert" className="text-muted-foreground px-5 text-sm">
					This version could not be opened: {query.error.message}
				</p>
			) : null}
			{version?.status === "failed" ? (
				<p className="text-muted-foreground px-5 text-sm">Extraction failed: {version.failureReason}</p>
			) : null}
			{version?.status === "extracted" ? (
				<section aria-label={`Values of version ${entry.number}`} className="grid gap-2">
					<div className="grid gap-3 border-y px-5 py-4">
						<p className="text-sm font-medium">
							{version.progress.total - version.progress.pending} of {version.progress.total} values reviewed
						</p>
						<ReviewMeter progress={version.progress} />
					</div>
					<ValueList key={entry.id} values={values} selectedId={selected?.id ?? null} onSelect={onSelect} readOnly />
				</section>
			) : null}
		</ReviewLayout>
	);
}
