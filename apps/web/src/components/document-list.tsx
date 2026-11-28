import type { DocumentSummary } from "@paperless/server/client";
import { Skeleton } from "@paperless/ui/components/skeleton";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
	ArrowDown,
	ArrowUp,
	Building2,
	ChartLine,
	ChevronRight,
	ChevronsUpDown,
	FileText,
	ReceiptText,
} from "lucide-react";
import type { ReactNode } from "react";

import { DEFAULT_SORT, nextSort, sortDocuments } from "#/lib/document-sort.ts";
import type { Sort, SortKey } from "#/lib/document-sort.ts";
import { plural, typeLabel } from "#/lib/format.ts";
import type { Filter, ListSearch } from "#/lib/list-search.ts";
import type { ExtractionStep } from "#/lib/live.ts";
import { useLive } from "#/lib/live.ts";
import { gapCount, reviewedCount } from "#/lib/progress.ts";
import { stepLabel } from "#/lib/steps.ts";
import { absoluteTime, relativeTime } from "#/lib/time.ts";

import ReviewMeter from "./review-meter.tsx";
import StatusBadge from "./status-badge.tsx";
import UploadForm from "./upload-form.tsx";

const FILTERS: { value: Filter; label: string; empty: string }[] = [
	{ value: "all", label: "All", empty: "No documents yet." },
	{ value: "review", label: "Needs review", empty: "Nothing is waiting for review." },
	{ value: "running", label: "In progress", empty: "No extraction is running." },
	{ value: "failed", label: "Failed", empty: "No extraction has failed." },
	{ value: "done", label: "Reviewed", empty: "No document is fully reviewed yet." },
];

function bucket(summary: DocumentSummary): Exclude<Filter, "all"> {
	const { status } = summary.currentVersion;

	if (status === "failed") {
		return "failed";
	}

	if (status === "queued" || status === "extracting") {
		return "running";
	}

	return summary.progress.pending > 0 ? "review" : "done";
}

const ICON_CLASS = "size-4";

const ICONS = new Map<string, ReactNode>([
	["invoice", <ReceiptText key="invoice" className={ICON_CLASS} />],
	["lease", <Building2 key="lease" className={ICON_CLASS} />],
	["market_report", <ChartLine key="market_report" className={ICON_CLASS} />],
]);

function TypeIcon({ type }: { type: string }) {
	return (
		<span className="bg-secondary text-muted-foreground grid size-8 shrink-0 place-items-center">
			{ICONS.get(type) ?? <FileText className={ICON_CLASS} />}
		</span>
	);
}

function ReviewCell({ summary, step }: { summary: DocumentSummary; step: ExtractionStep | undefined }) {
	const { status } = summary.currentVersion;

	if (status === "queued") {
		return <span className="text-muted-foreground">Waiting for a worker</span>;
	}

	if (status === "extracting") {
		return <span className="text-muted-foreground">{step === undefined ? "Starting" : `${stepLabel(step)}…`}</span>;
	}

	if (status === "failed") {
		return (
			<span className="text-muted-foreground">
				{summary.currentVersion.action === "resume" ? "Can be resumed" : "Needs a retry"}
			</span>
		);
	}

	const { progress } = summary;
	const gaps = gapCount(progress);

	return (
		<span className="grid gap-1.5">
			<span className="flex items-baseline gap-2 tabular-nums">
				<span className={progress.pending > 0 ? "text-foreground" : "text-muted-foreground"}>
					{progress.pending > 0 ? `${progress.pending} pending` : "reviewed"}
				</span>
				<span className="text-muted-foreground text-xs">
					{[`${reviewedCount(progress)}/${progress.total}`, gaps > 0 ? plural(gaps, "gap") : null]
						.filter((part) => part !== null)
						.join(" · ")}
				</span>
			</span>
			<ReviewMeter progress={progress} className="w-20 sm:w-32" />
		</span>
	);
}

// A column header that sorts the table; the arrow shows the direction, and its slot is
// always there so the label never moves.
function SortHeader({
	label,
	sortKey,
	sort,
	className,
	onSort,
}: {
	label: string;
	sortKey: SortKey;
	sort: Sort;
	className: string;
	onSort: () => void;
}) {
	const active = sort.key === sortKey;
	let ariaSort: "ascending" | "descending" | "none" = "none";

	if (active) {
		ariaSort = sort.direction === "asc" ? "ascending" : "descending";
	}

	let icon = <ChevronsUpDown className="size-3 opacity-0 transition-opacity group-hover/sort:opacity-60" />;

	if (active) {
		icon = sort.direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />;
	}

	return (
		<th aria-sort={ariaSort} className={`px-3 pb-2 font-normal ${className}`}>
			<button
				type="button"
				onClick={onSort}
				className={`group/sort -mx-1 inline-flex items-center gap-1 px-1 transition-colors ${active ? "text-foreground" : "hover:text-foreground"}`}
			>
				{label}
				<span className="grid size-3 place-items-center" aria-hidden="true">
					{icon}
				</span>
			</button>
		</th>
	);
}

function SkeletonRows() {
	return (
		<div className="divide-y border-y" aria-label="Loading documents">
			{[0, 1, 2].map((row) => (
				<div key={row} className="flex items-center gap-3 px-3 py-3.5">
					<Skeleton className="size-8" />
					<Skeleton className="h-4 w-64" />
					<Skeleton className="ml-auto h-4 w-24" />
				</div>
			))}
		</div>
	);
}

export default function DocumentList() {
	const { documents, steps, ready } = useLive();
	const search = useSearch({ from: "/_auth/" });
	const navigate = useNavigate({ from: "/" });
	const filter = search.filter ?? "all";
	const sort: Sort = { key: search.sort ?? DEFAULT_SORT.key, direction: search.dir ?? DEFAULT_SORT.direction };

	// Each view change replaces the URL, so Back leaves the list instead of undoing sorts.
	function setView(next: ListSearch): void {
		void navigate({ search: (current) => ({ ...current, ...next }), replace: true, resetScroll: false });
	}

	function header(key: SortKey, label: string, className = "") {
		return (
			<SortHeader
				label={label}
				sortKey={key}
				sort={sort}
				className={className}
				onSort={() => {
					const next = nextSort(sort, key);
					setView({ sort: next.key, dir: next.direction });
				}}
			/>
		);
	}

	const all = [...documents.values()];
	const counts = { all: all.length, review: 0, running: 0, failed: 0, done: 0 };

	for (const summary of all) {
		counts[bucket(summary)] += 1;
	}

	const visible = all.filter((summary) => filter === "all" || bucket(summary) === filter);

	const ordered = sortDocuments(visible, sort);

	const summary = [
		counts.review > 0 ? `${counts.review} waiting for review` : null,
		counts.running > 0 ? `${counts.running} extracting` : null,
		counts.failed > 0 ? `${counts.failed} failed` : null,
	].filter((part) => part !== null);

	let headline = "Loading…";

	if (ready) {
		headline = summary.length > 0 ? summary.join(" · ") : "Everything is reviewed.";
	}

	if (ready && all.length === 0) {
		return (
			<main className="mx-auto grid w-full max-w-3xl content-start gap-8 px-4 py-16 sm:px-6">
				<div className="grid gap-3">
					<h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
					<p className="text-muted-foreground max-w-prose text-sm leading-relaxed">
						Upload an invoice, a lease or a market report. Paperless reads it, extracts the fields that type of document
						carries, and keeps the exact sentence each value came from. You approve or correct every value; when a
						revised PDF arrives, only what changed comes back to you.
					</p>
				</div>
				<UploadForm prominent />
			</main>
		);
	}

	return (
		<main className="mx-auto grid w-full max-w-6xl content-start gap-6 px-4 py-8 sm:px-6">
			<div className="grid gap-1">
				<h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
				<p className="text-muted-foreground text-sm">{headline}</p>
			</div>

			<UploadForm />

			<div className="grid gap-3">
				<div role="tablist" aria-label="Filter documents" className="flex gap-1 overflow-x-auto border-b">
					{FILTERS.map((each) => (
						<button
							key={each.value}
							type="button"
							role="tab"
							aria-selected={filter === each.value}
							onClick={() => {
								setView({ filter: each.value });
							}}
							className="text-muted-foreground hover:text-foreground aria-selected:text-foreground aria-selected:after:bg-foreground relative flex shrink-0 items-center gap-1.5 px-2.5 pt-1 pb-2.5 text-sm transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-px"
						>
							{each.label}
							<span className="text-muted-foreground text-xs tabular-nums">{counts[each.value]}</span>
						</button>
					))}
				</div>

				{ready ? null : <SkeletonRows />}

				{ready && ordered.length === 0 ? (
					<p className="text-muted-foreground px-3 py-10 text-center text-sm">
						{FILTERS.find((each) => each.value === filter)?.empty}
					</p>
				) : null}

				{ready && ordered.length > 0 ? (
					<table className="w-full text-sm">
						<thead className="text-muted-foreground text-left text-xs">
							<tr>
								{header("title", "Document")}
								{header("status", "Extraction", "hidden sm:table-cell")}
								{header("review", "Review")}
								{header("version", "Version", "hidden md:table-cell")}
								{header("updated", "Updated", "hidden lg:table-cell")}
								<th className="w-8" aria-hidden="true" />
							</tr>
						</thead>
						<tbody>
							{ordered.map((each) => (
								<tr key={each.id} className="group hover:bg-card relative border-t transition-colors">
									<td className="px-3 py-3">
										<div className="flex min-w-0 items-center gap-3">
											<TypeIcon type={each.type} />
											<div className="grid min-w-0">
												<Link
													to="/documents/$documentId"
													params={{ documentId: each.id }}
													className="focus-visible:after:outline-ring truncate font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2"
												>
													{each.title}
												</Link>
												<span className="text-muted-foreground flex items-center gap-2 text-xs">
													{typeLabel(each.type)}
													<span className="sm:hidden">
														<StatusBadge version={each.currentVersion} />
													</span>
												</span>
											</div>
										</div>
									</td>
									<td className="hidden px-3 py-3 sm:table-cell">
										<StatusBadge version={each.currentVersion} />
									</td>
									<td className="px-3 py-3">
										<ReviewCell summary={each} step={steps.get(each.currentVersion.id)} />
									</td>
									<td className="text-muted-foreground hidden px-3 py-3 tabular-nums md:table-cell">
										v{each.currentVersion.number}
									</td>
									<td
										className="text-muted-foreground hidden px-3 py-3 lg:table-cell"
										title={absoluteTime(each.updatedAt)}
									>
										{relativeTime(each.updatedAt)}
									</td>
									<td className="pr-3">
										<ChevronRight className="text-muted-foreground size-4 opacity-0 transition-opacity group-hover:opacity-100" />
									</td>
								</tr>
							))}
						</tbody>
					</table>
				) : null}
			</div>
		</main>
	);
}
