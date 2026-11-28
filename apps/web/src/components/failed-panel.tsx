import type { VersionSummary } from "@paperless/server/client";
import { Button } from "@paperless/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlert, Play, RotateCw } from "lucide-react";
import { toast } from "sonner";

import { api, readError } from "#/lib/api.ts";

async function retry(versionId: string): Promise<void> {
	const response = await api().versions[":id"].retry.$post({ param: { id: versionId } });

	if (!response.ok) {
		throw new Error(await readError(response));
	}
}

// A failed version is a state, not a dead end (R12): its reason, and what can
// move it forward. An unreadable PDF can be retried too, but a new file is likelier to help.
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
		<section role="alert" className="grid gap-4 border border-red-500/30 bg-red-500/[0.06] p-5">
			<div className="flex gap-3">
				<CircleAlert className="mt-0.5 size-4 shrink-0 text-red-300" aria-hidden="true" />
				<div className="grid gap-1">
					<p className="font-medium">{interrupted ? "Extraction was interrupted" : "Extraction failed"}</p>
					<p className="text-muted-foreground text-sm">{version.failureReason}</p>
				</div>
			</div>
			<div className="flex flex-wrap items-center gap-4 pl-7">
				<Button
					type="button"
					disabled={mutation.isPending}
					onClick={() => {
						mutation.mutate(version.id);
					}}
				>
					{interrupted ? <Play /> : <RotateCw />}
					{interrupted ? "Resume" : "Retry"}
				</Button>
				{version.action === "upload_new" ? (
					<Link to="/" className="text-sm underline underline-offset-4">
						Upload a new document
					</Link>
				) : null}
			</div>
		</section>
	);
}
