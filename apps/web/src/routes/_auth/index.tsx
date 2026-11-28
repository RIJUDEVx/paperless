import { createFileRoute } from "@tanstack/react-router";

import DocumentList from "#/components/document-list.tsx";
import UploadForm from "#/components/upload-form.tsx";

export const Route = createFileRoute("/_auth/")({
	component: DocumentsPage,
});

function DocumentsPage() {
	return (
		<main className="mx-auto grid w-full max-w-5xl content-start gap-6 px-4 py-6">
			<UploadForm />
			<DocumentList />
		</main>
	);
}
