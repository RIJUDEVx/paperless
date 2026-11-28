import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as v from "valibot";

import { readError } from "#/lib/api.ts";

export type Verdict = { verdict: "approve" } | { verdict: "correct"; value: string; note?: string };

const stored = v.object({ recorded: v.boolean(), verdict: v.picklist(["approved", "corrected"]) });

async function submit(valueId: string, verdict: Verdict): Promise<v.InferOutput<typeof stored>> {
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

	return v.parse(stored, await response.json());
}

// One review mutation for the whole list, so the keyboard and the buttons share it.
export function useReview(onDone: (valueId: string) => void) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: async (input: { valueId: string; verdict: Verdict }) => await submit(input.valueId, input.verdict),
		onSuccess: async (result, input) => {
			onDone(input.valueId);

			// The server keeps a "correction" to the extracted value as an approval, and drops
			// a review that repeats the latest one; say so, since the reviewer asked otherwise.
			if (input.verdict.verdict === "correct" && result.verdict === "approved") {
				toast.info("That is the extracted value, so it was recorded as an approval.");
			} else if (!result.recorded) {
				toast.info("No change: that is already this value's review.");
			}

			await queryClient.invalidateQueries({ queryKey: ["document"] });
		},
		onError: (error) => {
			toast.error(error.message);
		},
	});
}
