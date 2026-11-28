import * as v from "valibot";

// The document list's view (filter and sort) lives in the URL, so a reload, a shared
// link, or the way back from a document opens the list as the reviewer left it.

export const FILTER_VALUES = ["all", "review", "running", "failed", "done"] as const;

export type Filter = (typeof FILTER_VALUES)[number];

export const listSearch = v.object({
	filter: v.optional(v.fallback(v.picklist(FILTER_VALUES), "all")),
	sort: v.optional(v.fallback(v.picklist(["title", "status", "review", "version", "updated"]), "updated")),
	dir: v.optional(v.fallback(v.picklist(["asc", "desc"]), "desc")),
});

export type ListSearch = v.InferOutput<typeof listSearch>;

// The list's last view in this tab, for links back to it from a document page, whose own
// URL does not carry it. Written when the list route loads, so a direct link counts too.
let last: ListSearch = {};

export function rememberListSearch(search: ListSearch): void {
	last = search;
}

export function lastListSearch(): ListSearch {
	return last;
}
