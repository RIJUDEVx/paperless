import { Button } from "@paperless/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FilePlus2 } from "lucide-react";
import { useId, useRef } from "react";
import { toast } from "sonner";

import { readError } from "#/lib/api.ts";

async function uploadVersion(documentId: string, file: File): Promise<void> {
	const form = new FormData();
	form.set("file", file);

	const response = await fetch(`/api/documents/${documentId}/versions`, {
		method: "POST",
		body: form,
		credentials: "include",
	});

	if (!response.ok) {
		throw new Error(await readError(response));
	}
}

// A revised PDF of the same document (R4), uploaded as soon as it is chosen. Disabled
// while a version is extracting: the server rejects it then too (D23).
export default function NewVersionButton({ documentId, busy }: { documentId: string; busy: boolean }) {
	const queryClient = useQueryClient();
	const inputId = useId();
	const input = useRef<HTMLInputElement>(null);

	const mutation = useMutation({
		mutationFn: async (file: File) => {
			await uploadVersion(documentId, file);
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ["document"] });
			toast.success("New version uploaded. Extraction has started.");
		},
		onError: (error) => {
			toast.error(error.message);
		},
		onSettled: () => {
			if (input.current !== null) {
				input.current.value = "";
			}
		},
	});

	return (
		<>
			<input
				ref={input}
				id={inputId}
				type="file"
				accept="application/pdf,.pdf"
				aria-label="New version"
				className="sr-only"
				tabIndex={-1}
				disabled={busy || mutation.isPending}
				onChange={(event) => {
					const file = event.currentTarget.files?.[0];

					if (file !== undefined) {
						mutation.mutate(file);
					}
				}}
			/>
			<Button
				type="button"
				variant="outline"
				disabled={busy || mutation.isPending}
				title={busy ? "Wait for the current version to finish extracting" : "Upload a revised PDF of this document"}
				onClick={() => {
					input.current?.click();
				}}
			>
				<FilePlus2 />
				{mutation.isPending ? "Uploading…" : "Upload new version"}
			</Button>
		</>
	);
}
