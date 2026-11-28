import type { VersionSummary } from "@paperless/server/client";
import { Button } from "@paperless/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { api, readError } from "#/lib/api.ts";

async function retry(versionId: string): Promise<void> {
	const response = await api().versions[":id"].retry.$post({ param: { id: versionId } });

	if (!response.ok) {
		throw new Error(await readError(response));
	}
}

// A failed version is a state, not a dead end (R12): its reason, and the one action
// that can move it forward.
export default function FailedPanel({ version }: { version: VersionSummary }) {
	const queryClient = useQueryClient();

	const mutation = useMutation({
		mutationFn: retry,
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ["document"] });
		},
		onError: (error) => {
			toast.error(error.message);
		},
	});

	const interrupted = version.action === "resume";

	return (
		<section className="grid gap-3 rounded-lg border border-red-500/40 bg-red-500/5 p-4">
			<p className="font-medium">{interrupted ? "Extraction was interrupted" : "Extraction failed"}</p>
			<p className="text-muted-foreground text-sm">{version.failureReason}</p>
			<div>
				{version.action === "upload_new" ? (
					<Link to="/" className="text-sm underline underline-offset-2">
						Upload a new document
					</Link>
				) : (
					<Button
						type="button"
						disabled={mutation.isPending}
						onClick={() => {
							mutation.mutate(version.id);
						}}
					>
						{interrupted ? "Resume ▶" : "Retry"}
					</Button>
				)}
			</div>
		</section>
	);
}
