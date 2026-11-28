import type { DocumentSummary } from "@paperless/server/client";

export type SortKey = "title" | "status" | "review" | "version" | "updated";

export type Sort = { key: SortKey; direction: "asc" | "desc" };

export const DEFAULT_SORT: Sort = { key: "updated", direction: "desc" };

// The direction a column starts in: names A to Z, statuses attention first, and the
// most pending, newest version and latest update first.
const FIRST: Record<SortKey, Sort["direction"]> = {
	title: "asc",
	status: "asc",
	review: "desc",
	version: "desc",
	updated: "desc",
};

const STATUS_RANK = { failed: 0, extracting: 1, queued: 2, extracted: 3 } as const;

// Clicking the sorted column flips it; clicking another starts that one in its first direction.
export function nextSort(current: Sort, key: SortKey): Sort {
	if (current.key === key) {
		return { key, direction: current.direction === "asc" ? "desc" : "asc" };
	}

	return { key, direction: FIRST[key] };
}

const TEXT = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

// Only extracted versions have values; the rest sort below any pending work.
function pendingOf(summary: DocumentSummary): number {
	return summary.currentVersion.status === "extracted" ? summary.progress.pending : -1;
}

// Each column's ascending order.
const COMPARE: Record<SortKey, (a: DocumentSummary, b: DocumentSummary) => number> = {
	title: (a, b) => TEXT.compare(a.title, b.title),
	status: (a, b) => STATUS_RANK[a.currentVersion.status] - STATUS_RANK[b.currentVersion.status],
	review: (a, b) => pendingOf(a) - pendingOf(b),
	version: (a, b) => a.currentVersion.number - b.currentVersion.number,
	updated: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
};

export function sortDocuments(documents: DocumentSummary[], sort: Sort): DocumentSummary[] {
	const sign = sort.direction === "asc" ? 1 : -1;

	return documents.toSorted((a, b) => {
		const order = COMPARE[sort.key](a, b);

		// Ties fall back to the newest update, so the order is stable as statuses change.
		return sign * order || b.updatedAt.localeCompare(a.updatedAt);
	});
}
