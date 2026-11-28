import { Button } from "@paperless/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { readError } from "#/lib/api.ts";

async function uploadVersion(documentId: string, form: FormData): Promise<void> {
	const response = await fetch(`/api/documents/${documentId}/versions`, {
		method: "POST",
		body: form,
		credentials: "include",
	});

	if (!response.ok) {
		throw new Error(await readError(response));
	}
}

// A revised PDF of the same document (R4). Disabled while a version is extracting: the
// server rejects it then too (D23).
export default function NewVersionForm({ documentId, busy }: { documentId: string; busy: boolean }) {
	const queryClient = useQueryClient();

	const mutation = useMutation({
		mutationFn: async (form: HTMLFormElement) => {
			await uploadVersion(documentId, new FormData(form));
		},
		onSuccess: async (_result, form) => {
			form.reset();
			await queryClient.invalidateQueries({ queryKey: ["document"] });
			toast.success("New version uploaded; extraction started.");
		},
		onError: (error) => {
			toast.error(error.message);
		},
	});

	return (
		<form
			className="flex flex-wrap items-center gap-2 text-sm"
			onSubmit={(event) => {
				event.preventDefault();
				mutation.mutate(event.currentTarget);
			}}
		>
			<label htmlFor="new-version-file" className="text-muted-foreground">
				New version
			</label>
			<input
				id="new-version-file"
				name="file"
				type="file"
				accept="application/pdf,.pdf"
				required
				disabled={busy}
				className="file:bg-background text-sm file:mr-2 file:rounded-md file:border file:px-2 file:py-1 file:text-xs"
			/>
			<Button type="submit" size="sm" variant="outline" disabled={busy || mutation.isPending}>
				Upload version
			</Button>
		</form>
	);
}
