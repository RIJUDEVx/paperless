import type { ValueView } from "@paperless/server/client";
import { Button } from "@paperless/ui/components/button";
import { Check, Loader2, PencilLine } from "lucide-react";
import type { KeyboardEvent } from "react";
import * as v from "valibot";

import { fieldLabel } from "#/lib/format.ts";

// The form opens on the reviewer's request, so the cursor goes where they will type.
function focusOnOpen(input: HTMLInputElement | null): void {
	input?.focus();
	input?.select();
}

const correctionForm = v.object({ value: v.string(), note: v.optional(v.string()) });

// A pending value: approve it as extracted, or correct it with a value and an optional note (R25).
// A correction sits beside the extracted value; approving a gap confirms it is absent.
export default function ReviewActions({
	value,
	busy,
	correcting,
	onApprove,
	onStartCorrecting,
	onCorrect,
	onCancel,
}: {
	value: ValueView;
	busy: boolean;
	correcting: boolean;
	onApprove: () => void;
	onStartCorrecting: () => void;
	onCorrect: (correction: { value: string; note?: string }) => void;
	onCancel: () => void;
}) {
	const field = fieldLabel(value.field).toLowerCase();

	function cancelOnEscape(event: KeyboardEvent<HTMLInputElement>): void {
		if (event.key === "Escape") {
			onCancel();
		}
	}

	if (correcting) {
		return (
			<form
				className="grid gap-3 pt-1"
				onSubmit={(event) => {
					event.preventDefault();
					const form = v.parse(correctionForm, Object.fromEntries(new FormData(event.currentTarget)));
					onCorrect({ value: form.value, note: form.note === "" ? undefined : form.note });
				}}
			>
				<div className="grid gap-3 sm:grid-cols-2">
					<label className="grid gap-1.5">
						<span className="text-muted-foreground text-xs">Correct value</span>
						<input
							name="value"
							required
							onKeyDown={cancelOnEscape}
							ref={focusOnOpen}
							aria-label={`Corrected ${field}`}
							defaultValue={value.review?.correctedValue ?? value.value ?? value.llmValue ?? ""}
							className="bg-background border-input focus-visible:border-ring h-9 border px-2.5 text-sm tabular-nums outline-none"
						/>
					</label>
					<label className="grid gap-1.5">
						<span className="text-muted-foreground text-xs">Note (optional)</span>
						<input
							name="note"
							onKeyDown={cancelOnEscape}
							aria-label="Note"
							placeholder="Why it changed"
							className="bg-background border-input focus-visible:border-ring placeholder:text-muted-foreground/70 h-9 border px-2.5 text-sm outline-none"
						/>
					</label>
				</div>
				<div className="flex gap-2">
					<Button type="submit" disabled={busy}>
						Save correction
					</Button>
					<Button type="button" variant="ghost" onClick={onCancel}>
						Cancel
					</Button>
				</div>
			</form>
		);
	}

	// Only a pending value is offered Approve: a reviewed one is changed through ReviseButton.
	return (
		<div className="flex shrink-0 gap-2">
			<Button
				type="button"
				disabled={busy}
				aria-busy={busy}
				aria-label={`Approve ${field}`}
				onClick={(event) => {
					event.stopPropagation();
					onApprove();
				}}
			>
				{busy ? <Loader2 className="motion-safe:animate-spin" /> : <Check />}
				{value.gap === null ? "Approve" : "Confirm gap"}
			</Button>
			<Button
				type="button"
				variant="outline"
				disabled={busy}
				aria-label={`Correct ${field}`}
				onClick={(event) => {
					event.stopPropagation();
					onStartCorrecting();
				}}
			>
				<PencilLine />
				Correct
			</Button>
		</div>
	);
}

// A reviewed value can still be corrected, but it waits quietly until the reviewer points
// at its card, selects it, or tabs to it.
export function ReviseButton({
	value,
	busy,
	visible,
	onStart,
}: {
	value: ValueView;
	busy: boolean;
	visible: boolean;
	onStart: () => void;
}) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="xs"
			disabled={busy}
			aria-label={`Correct ${fieldLabel(value.field).toLowerCase()}`}
			className={`text-muted-foreground transition-opacity focus-visible:opacity-100 ${visible ? "opacity-100" : "opacity-0 group-hover/value:opacity-100"}`}
			onClick={(event) => {
				event.stopPropagation();
				onStart();
			}}
		>
			<PencilLine />
			Correct
		</Button>
	);
}
