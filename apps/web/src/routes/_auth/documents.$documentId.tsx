import { createFileRoute } from "@tanstack/react-router";

import DocumentDetail from "#/components/document-detail.tsx";

export const Route = createFileRoute("/_auth/documents/$documentId")({
	component: DocumentPage,
});

function DocumentPage() {
	const { documentId } = Route.useParams();

	return <DocumentDetail documentId={documentId} />;
}
