import type { DocumentView, ReviewProgress, VersionSummary } from "@paperless/server/client";
import { buttonVariants } from "@paperless/ui/components/button";
import { Skeleton } from "@paperless/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, FileText } from "lucide-react";

import { api, readError } from "#/lib/api.ts";
import { firstByAttention } from "#/lib/attention.ts";
import { fieldLabel, plural, typeLabel } from "#/lib/format.ts";
import { useLive } from "#/lib/live.ts";
import { gapCount } from "#/lib/progress.ts";
import { absoluteTime, relativeTime } from "#/lib/time.ts";

import ExtractionProgress from "./extraction-progress.tsx";
import FailedPanel from "./failed-panel.tsx";
import ListLink from "./list-link.tsx";
import NewVersionButton from "./new-version-button.tsx";
import PdfViewer from "./pdf-viewer.tsx";
import ReviewMeter from "./review-meter.tsx";
import StatusBadge from "./status-badge.tsx";
import ValueList from "./value-list.tsx";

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

function DocumentHeader({
	document,
	version,
	busy,
}: {
	document: DocumentView;
	version: VersionSummary;
	busy: boolean;
}) {
	return (
		<div className="grid gap-4 px-5">
			<nav aria-label="Breadcrumb" className="text-muted-foreground flex items-center gap-1 text-xs">
				<ListLink className="hover:text-foreground transition-colors">Documents</ListLink>
				<ChevronRight className="size-3" aria-hidden="true" />
				<span className="truncate">{typeLabel(document.type)}</span>
			</nav>
			<header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
				<div className="grid min-w-0 gap-1.5">
					<h1 className="text-xl font-semibold tracking-tight break-words">{document.title}</h1>
					<p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
						<StatusBadge version={version} />
						<span aria-hidden="true">·</span>
						<span>
							Version {version.number}
							{document.versions.length > 1 ? ` of ${document.versions.length}` : ""}
						</span>
						<span aria-hidden="true">·</span>
						<span title={absoluteTime(version.updatedAt)}>updated {relativeTime(version.updatedAt)}</span>
						{document.currentVersion.model === null ? null : (
							<>
								<span aria-hidden="true">·</span>
								<span>
									{document.currentVersion.provider} {document.currentVersion.model}
								</span>
							</>
						)}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{/* Narrow screens have no room for the viewer beside the values. */}
					<a
						href={`/api/versions/${version.id}/pdf`}
						target="_blank"
						rel="noreferrer"
						className={buttonVariants({ variant: "ghost", className: "lg:hidden" })}
					>
						<FileText />
						Open PDF
					</a>
					<NewVersionButton documentId={document.id} busy={busy} />
				</div>
			</header>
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
	onSelect,
}: {
	documentId: string;
	selectedId: string | null;
	onSelect: (valueId: string) => void;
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

	const version = live?.currentVersion ?? document.currentVersion;
	const busy = version.status === "queued" || version.status === "extracting";

	const showValues =
		version.status === "extracted" &&
		document.currentVersion.id === version.id &&
		document.currentVersion.status === "extracted";

	const selected = showValues
		? (document.values.find((each) => each.id === selectedId) ?? firstByAttention(document.values) ?? null)
		: null;

	const highlight =
		selected === null
			? null
			: {
					key: selected.id,
					label: fieldLabel(selected.field).toLowerCase(),
					boxes: selected.locations.flatMap((location) => location.boxes),
				};

	return (
		<main className="grid min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
			<div className="grid min-w-0 content-start gap-6 pt-6 pb-16">
				<DocumentHeader document={document} version={version} busy={busy} />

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
						<ValueList
							key={version.id}
							values={document.values}
							selectedId={selected?.id ?? null}
							onSelect={onSelect}
						/>
					</section>
				) : null}
			</div>

			<aside className="border-l max-lg:hidden lg:sticky lg:top-12 lg:h-[calc(100svh-3rem)]">
				<PdfViewer versionId={version.id} title={document.title} highlight={highlight} />
			</aside>
		</main>
	);
}
