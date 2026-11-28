import type { ValueView } from "@paperless/server/client";
import { Button } from "@paperless/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import * as v from "valibot";

import { readError } from "#/lib/api.ts";

type Verdict = { verdict: "approve" } | { verdict: "correct"; value: string; note?: string };

const correctionForm = v.object({ value: v.string(), note: v.optional(v.string()) });

async function submit(valueId: string, verdict: Verdict): Promise<void> {
	// The review route parses its body itself, so the typed client has no schema for it.
	const response = await fetch(`/api/values/${valueId}/review`, {
		method: "POST",
		credentials: "include",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(verdict),
	});

	if (!response.ok) {
		throw new Error(await readError(response));
	}
}

// Approve the value as extracted, or correct it with a value and an optional note (R25).
// A correction sits beside the extracted value; approving a gap confirms it is absent.
export default function ReviewActions({ value }: { value: ValueView }) {
	const queryClient = useQueryClient();
	const [correcting, setCorrecting] = useState(false);

	const mutation = useMutation({
		mutationFn: async (verdict: Verdict) => {
			await submit(value.id, verdict);
		},
		onSuccess: async () => {
			setCorrecting(false);
			await queryClient.invalidateQueries({ queryKey: ["document"] });
		},
		onError: (error) => {
			toast.error(error.message);
		},
	});

	if (correcting) {
		return (
			<form
				className="grid gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					const form = v.parse(correctionForm, Object.fromEntries(new FormData(event.currentTarget)));
					mutation.mutate({ verdict: "correct", value: form.value, note: form.note });
				}}
			>
				<input
					name="value"
					required
					aria-label={`Corrected ${value.field.replaceAll("_", " ")}`}
					defaultValue={value.review?.correctedValue ?? value.value ?? value.llmValue ?? ""}
					className="bg-background h-8 rounded-md border px-2 text-sm"
				/>
				<input
					name="note"
					aria-label="Note"
					placeholder="Note (optional)"
					className="bg-background h-8 rounded-md border px-2 text-sm"
				/>
				<div className="flex gap-2">
					<Button type="submit" size="sm" disabled={mutation.isPending}>
						Save correction
					</Button>
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={() => {
							setCorrecting(false);
						}}
					>
						Cancel
					</Button>
				</div>
			</form>
		);
	}

	return (
		<div className="flex gap-2">
			<Button
				type="button"
				size="sm"
				variant={value.status === "pending" ? "default" : "outline"}
				disabled={mutation.isPending}
				aria-label={`Approve ${value.field.replaceAll("_", " ")}`}
				onClick={() => {
					mutation.mutate({ verdict: "approve" });
				}}
			>
				{value.gap === null ? "Approve" : "Confirm gap"}
			</Button>
			<Button
				type="button"
				size="sm"
				variant="outline"
				aria-label={`Correct ${value.field.replaceAll("_", " ")}`}
				onClick={() => {
					setCorrecting(true);
				}}
			>
				Correct
			</Button>
		</div>
	);
}
