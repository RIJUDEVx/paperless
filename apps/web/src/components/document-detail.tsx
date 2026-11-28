import type { DocumentView, ReviewProgress } from "@paperless/server/client";
import { Skeleton } from "@paperless/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { api, readError } from "#/lib/api.ts";
import { firstByAttention } from "#/lib/attention.ts";
import { plural } from "#/lib/format.ts";
import { highlightOf } from "#/lib/highlight.ts";
import { useLive } from "#/lib/live.ts";
import { gapCount } from "#/lib/progress.ts";

import ExtractionProgress from "./extraction-progress.tsx";
import FailedPanel from "./failed-panel.tsx";
import NewVersionButton from "./new-version-button.tsx";
import PdfViewer from "./pdf-viewer.tsx";
import ReviewMeter from "./review-meter.tsx";
import ValueList from "./value-list.tsx";
import EarlierVersion from "./version/earlier.tsx";
import DocumentHeader from "./version/header.tsx";
import ReviewLayout from "./version/layout.tsx";

async function fetchDocument(documentId: string): Promise<DocumentView> {
	const response = await api().documents[":id"].$get({ param: { id: documentId } });

	if (response.status !== 200) {
		throw new Error(await readError(response));
	}

	return await response.json();
}

function Kbd({ children }: { children: string }) {
	return (
		<kbd className="bg-secondary text-foreground/80 min-w-5 px-1 text-center font-sans text-[0.6875rem] leading-5">
			{children}
		</kbd>
	);
}

// What needs the reviewer, first: pending values, then gaps; reviewed work last.
function ProgressSummary({ progress }: { progress: ReviewProgress }) {
	const gaps = gapCount(progress);
	const reviewed = progress.approved + progress.corrected;

	const details = [
		gaps > 0 ? plural(gaps, "gap") : null,
		progress.carriedOver > 0 ? `${progress.carriedOver} carried over` : null,
		// "All values reviewed" already says it once nothing is pending.
		reviewed > 0 && progress.pending > 0 ? `${reviewed} reviewed` : null,
	].filter((part) => part !== null);

	return (
		<div className="grid gap-3 border-y px-5 py-4">
			<div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
				<p className="text-sm">
					<span className="font-medium">
						{progress.pending > 0 ? `${progress.pending} pending review` : "All values reviewed"}
					</span>
					{details.length > 0 ? <span className="text-muted-foreground"> · {details.join(" · ")}</span> : null}
				</p>
				<p className="text-muted-foreground hidden items-center gap-1.5 text-xs lg:flex" aria-hidden="true">
					<Kbd>J</Kbd>
					<Kbd>K</Kbd> move
					<span className="ml-2" />
					<Kbd>A</Kbd> approve
					<span className="ml-2" />
					<Kbd>C</Kbd> correct
				</p>
			</div>
			<ReviewMeter progress={progress} />
		</div>
	);
}

function DetailSkeleton() {
	return (
		<main className="grid gap-6 px-6 py-8 lg:grid-cols-2">
			<div className="grid content-start gap-4">
				<Skeleton className="h-4 w-40" />
				<Skeleton className="h-7 w-80" />
				<Skeleton className="h-4 w-56" />
				<Skeleton className="mt-6 h-24 w-full" />
				<Skeleton className="h-24 w-full" />
			</div>
			<Skeleton className="hidden h-[70svh] lg:block" />
		</main>
	);
}

// The live summary says when something changed; its `updatedAt` is part of the query
// key, so the full document (with values) is fetched again exactly then.
export default function DocumentDetail({
	documentId,
	selectedId,
	versionNumber,
	onSelect,
	onVersion,
}: {
	documentId: string;
	selectedId: string | null;
	// The version asked for in the URL; null means the current one.
	versionNumber: number | null;
	onSelect: (valueId: string) => void;
	onVersion: (number: number | null) => void;
}) {
	const { documents, steps } = useLive();
	const live = documents.get(documentId);

	const query = useQuery({
		queryKey: ["document", documentId, live?.updatedAt],
		queryFn: async () => await fetchDocument(documentId),
		placeholderData: (previous) => previous,
	});

	if (query.error) {
		return (
			<main className="mx-auto grid max-w-md content-start gap-3 px-6 py-20 text-center">
				<h1 className="text-lg font-semibold">This document could not be opened</h1>
				<p className="text-muted-foreground text-sm">{query.error.message}</p>
				<Link to="/" className="text-sm underline underline-offset-4">
					Back to documents
				</Link>
			</main>
		);
	}

	const document = query.data;

	if (document === undefined) {
		return <DetailSkeleton />;
	}

	const earlier = document.versions.find(
		(each) => each.number === versionNumber && each.id !== document.currentVersion.id,
	);

	// The current version needs no number in the URL, so it stays current after an upload.
	function openVersion(number: number): void {
		onVersion(number === document?.currentVersion.number ? null : number);
	}

	if (earlier !== undefined) {
		return (
			<EarlierVersion
				document={document}
				entry={earlier}
				selectedId={selectedId}
				onSelect={onSelect}
				onVersion={openVersion}
			/>
		);
	}

	const version = live?.currentVersion ?? document.currentVersion;
	const busy = version.status === "queued" || version.status === "extracting";

	const showValues =
		version.status === "extracted" &&
		document.currentVersion.id === version.id &&
		document.currentVersion.status === "extracted";

	const selected = showValues
		? (document.values.find((each) => each.id === selectedId) ?? firstByAttention(document.values) ?? null)
		: null;

	return (
		<ReviewLayout
			viewer={<PdfViewer versionId={version.id} title={document.title} highlight={highlightOf(selected)} />}
		>
			<DocumentHeader
				document={document}
				version={version}
				time={{ label: "updated", at: version.updatedAt }}
				ran={document.currentVersion}
				onVersion={openVersion}
				action={<NewVersionButton documentId={document.id} busy={busy} />}
			/>

			{busy ? (
				<div className="px-5">
					<ExtractionProgress
						status={version.status === "queued" ? "queued" : "extracting"}
						step={steps.get(version.id)}
					/>
				</div>
			) : null}

			{version.status === "failed" ? (
				<div className="px-5">
					<FailedPanel version={version} />
				</div>
			) : null}

			{showValues ? (
				<section aria-label="Review" className="grid gap-2">
					<ProgressSummary progress={document.progress} />
					<ValueList key={version.id} values={document.values} selectedId={selected?.id ?? null} onSelect={onSelect} />
				</section>
			) : null}
		</ReviewLayout>
	);
}
