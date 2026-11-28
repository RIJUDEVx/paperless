import { Button } from "@paperless/ui/components/button";
import { Label } from "@paperless/ui/components/label";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import * as v from "valibot";

import { readError } from "#/lib/api.ts";

const createdBody = v.object({ documentId: v.string() });

const DOCUMENT_TYPES = [
	{ value: "invoice", label: "Invoice" },
	{ value: "lease", label: "Lease" },
	{ value: "market_report", label: "Market report" },
] as const;

async function upload(form: FormData): Promise<string> {
	// Multipart: the typed client has no body schema for this route, so plain fetch.
	const response = await fetch("/api/documents", { method: "POST", body: form, credentials: "include" });

	if (!response.ok) {
		throw new Error(await readError(response));
	}

	return v.parse(createdBody, await response.json()).documentId;
}

// Type + one PDF (D6). The upload returns at once; extraction runs in the background
// and the document page shows its progress.
export default function UploadForm() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();

	const mutation = useMutation({
		mutationFn: upload,
		onSuccess: async (documentId) => {
			await queryClient.invalidateQueries({ queryKey: ["document"] });
			await navigate({ to: "/documents/$documentId", params: { documentId } });
		},
		onError: (error) => {
			toast.error(error.message);
		},
	});

	return (
		<section className="bg-card rounded-lg border p-4">
			<h2 className="mb-3 font-medium">Upload a document</h2>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					mutation.mutate(new FormData(event.currentTarget));
				}}
				className="flex flex-wrap items-end gap-4"
			>
				<div className="grid gap-1.5">
					<Label htmlFor="document-type">Document type</Label>
					<select
						id="document-type"
						name="type"
						required
						defaultValue=""
						className="bg-background h-9 rounded-md border px-3 text-sm"
					>
						<option value="" disabled>
							Choose…
						</option>
						{DOCUMENT_TYPES.map((type) => (
							<option key={type.value} value={type.value}>
								{type.label}
							</option>
						))}
					</select>
				</div>
				<div className="grid gap-1.5">
					<Label htmlFor="document-file">PDF</Label>
					<input
						id="document-file"
						name="file"
						type="file"
						accept="application/pdf,.pdf"
						required
						className="file:bg-background text-sm file:mr-3 file:rounded-md file:border file:px-3 file:py-1.5 file:text-sm"
					/>
				</div>
				<Button type="submit" disabled={mutation.isPending}>
					{mutation.isPending ? "Uploading…" : "Upload"}
				</Button>
			</form>
		</section>
	);
}
