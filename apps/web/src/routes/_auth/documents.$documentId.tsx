import { createFileRoute } from "@tanstack/react-router";
import * as v from "valibot";

import DocumentDetail from "#/components/document-detail.tsx";

// The selected value is in the URL, so its highlight survives a reload or a trip away.
export const Route = createFileRoute("/_auth/documents/$documentId")({
	validateSearch: v.object({ value: v.optional(v.string()) }),
	component: DocumentPage,
});

function DocumentPage() {
	const { documentId } = Route.useParams();
	const { value } = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<DocumentDetail
			documentId={documentId}
			selectedId={value ?? null}
			onSelect={(valueId) => {
				void navigate({ search: { value: valueId }, replace: true, resetScroll: false });
			}}
		/>
	);
}
