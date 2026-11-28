import { createFileRoute } from "@tanstack/react-router";
import * as v from "valibot";

import DocumentDetail from "#/components/document-detail.tsx";

// The selected value is in the URL, so its highlight survives a reload or a trip away.
// So is an earlier version; without one, the page follows the current version.
export const Route = createFileRoute("/_auth/documents/$documentId")({
	validateSearch: v.object({
		value: v.optional(v.string()),
		version: v.fallback(v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))), undefined),
	}),
	component: DocumentPage,
});

function DocumentPage() {
	const { documentId } = Route.useParams();
	const { value, version } = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<DocumentDetail
			documentId={documentId}
			selectedId={value ?? null}
			versionNumber={version ?? null}
			onSelect={(valueId) => {
				void navigate({ search: (current) => ({ ...current, value: valueId }), replace: true, resetScroll: false });
			}}
			onVersion={(number) => {
				// Its own history entry, so Back returns to the version the reviewer came from.
				void navigate({ search: number === null ? {} : { version: number } });
			}}
		/>
	);
}
