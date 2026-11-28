import { createFileRoute } from "@tanstack/react-router";

import DocumentList from "#/components/document-list.tsx";
import { listSearch, rememberListSearch } from "#/lib/list-search.ts";

export const Route = createFileRoute("/_auth/")({
	validateSearch: listSearch,
	beforeLoad: ({ search }) => {
		rememberListSearch(search);
	},
	head: () => ({
		meta: [{ title: "Documents · Paperless" }],
	}),
	component: DocumentList,
});
