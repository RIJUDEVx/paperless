import type { ValueView } from "@paperless/server/client";
import { GitCompareArrows, UserRoundCheck } from "lucide-react";
import { useCallback, useState } from "react";
import type { ReactNode } from "react";

import { byAttention } from "#/lib/attention.ts";
import { authClient } from "#/lib/auth-client.ts";
import { fieldLabel } from "#/lib/format.ts";
import { useReview } from "#/lib/review.ts";
import { relativeTime } from "#/lib/time.ts";

import ReviewActions, { ReviseButton } from "./review-actions.tsx";

const GAP_STYLES = {
	absent: "bg-zinc-500/15 text-zinc-200",
	unproven: "bg-amber-500/15 text-amber-200",
	unanswered: "bg-violet-500/15 text-violet-200",
} as const;

const STATUS = {
	pending: { label: "pending", style: "text-sky-200", dot: "bg-sky-400" },
	approved: { label: "approved", style: "text-emerald-200", dot: "bg-emerald-400" },
	corrected: { label: "corrected", style: "text-lime-200", dot: "bg-lime-300" },
	carried_over: { label: "carried over", style: "text-emerald-200", dot: "bg-emerald-400" },
} as const;

// A value nobody reviewed while its version was current; it no longer waits for anyone.
const NOT_REVIEWED = { label: "not reviewed", style: "text-muted-foreground", dot: "bg-zinc-500" } as const;

// The previous version's review in a few words; the current one already has its status.
function previousReview(review: ValueView["review"]): string {
	if (review === null) {
		return "not reviewed";
	}

	return review.verdict === "corrected" ? `corrected to ${review.correctedValue ?? ""}` : "approved";
}

// How the value differs from the previous version, under the evidence. Who reviewed it
// sits on the right of the card instead (ValueCells), where the buttons were.
function ValueMeta({ value }: { value: ValueView }) {
	const { previous } = value;
	const changed = value.changed === true && previous !== null;
	const unchanged = value.changed === false && value.status === "pending";

	if (!changed && !unchanged) {
		return null;
	}

	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
			{changed ? (
				<span className="inline-flex items-center gap-1.5 bg-sky-500/10 px-2 py-1 text-sky-100">
					<GitCompareArrows className="size-3.5 shrink-0 text-sky-300" aria-hidden="true" />
					<span>
						Changed from <span className="font-medium">{previous.value ?? `gap (${previous.gap?.class ?? ""})`}</span>
						<span className="text-sky-100/70"> · {previousReview(previous.review)}</span>
					</span>
				</span>
			) : null}
			{unchanged ? (
				<span className="text-muted-foreground">Unchanged from the previous version, not reviewed there</span>
			) : null}
		</div>
	);
}

// Who reviewed a value and when, in full, for the status label's tooltip.
function reviewedWhen(review: NonNullable<ValueView["review"]>): string {
	return review.carried ? "in the previous version" : relativeTime(review.createdAt);
}

function reviewSummary(value: ValueView): string | undefined {
	const { review } = value;

	if (review === null) {
		return undefined;
	}

	const when = reviewedWhen(review);

	return `${review.verdict === "corrected" ? "Corrected" : "Approved"} by ${review.reviewer}, ${when}`;
}

// Quotes come from PDF text, which keeps the page's line breaks; on a card they read as
// one sentence.
function oneLine(text: string): string {
	return text.replaceAll(/\s+/gu, " ").trim();
}

// The extracted value a correction replaced, unless the quote already shows it.
function replacedValue(value: ValueView): string | null {
	if (value.review?.verdict !== "corrected" || value.value === null) {
		return null;
	}

	const quote = oneLine(value.evidence ?? "").toLowerCase();

	return quote.includes(oneLine(value.value).toLowerCase()) ? null : value.value;
}

function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
	);
}

// The card is one grid: field and status on the first row; then the value beside the
// reviewer's line, and the quote beside the note, so each row on the right shares its
// line with the row on the left. Pending actions span both rows. On narrow screens the
// cells stack.
// Where the evidence sits when that is worth saying: a later page, or several matches.
function EvidenceNotes({ value }: { value: ValueView }) {
	const located = value.locations[0]?.boxes[0];
	const page = located !== undefined && located.page > 0 ? located.page + 1 : null;

	if (page === null && !value.ambiguous) {
		return null;
	}

	return (
		<p className="text-muted-foreground flex flex-wrap gap-x-3 text-xs sm:col-span-full">
			{page === null ? null : <span>Page {page}</span>}
			{value.ambiguous ? (
				<span className="text-amber-200">Ambiguous evidence · {value.locations.length} matches</span>
			) : null}
		</p>
	);
}

type RightSide =
	| { kind: "actions"; actions: ReactNode }
	| { kind: "review"; top: ReactNode; bottom: ReactNode }
	| { kind: "none" };

function ValueCells({ value, right }: { value: ValueView; right: RightSide }) {
	const shown = value.review?.verdict === "corrected" ? value.review.correctedValue : value.value;
	const quote = value.evidence === null ? null : oneLine(value.evidence);
	const replaced = replacedValue(value);

	return (
		<>
			{value.gap === null ? (
				<p className="min-w-0 text-base leading-6 font-semibold tracking-tight break-words sm:col-start-1 sm:row-start-2">
					{shown === null || shown === "" ? <span className="text-muted-foreground font-normal">Empty</span> : shown}
					{replaced === null ? null : (
						<span className="text-muted-foreground ml-2 text-[0.8125rem] font-normal tracking-normal">
							<span className="sr-only">extracted as </span>
							<span className="line-through decoration-current/60">{replaced}</span>
						</span>
					)}
				</p>
			) : (
				<p className="leading-6 sm:col-start-1 sm:row-start-2">
					<span className={`px-1.5 py-0.5 text-xs font-medium ${GAP_STYLES[value.gap.class]}`}>
						Gap · {value.gap.class}
					</span>
				</p>
			)}

			{value.gap === null && quote !== null ? (
				<blockquote
					title={quote}
					className="text-foreground/75 min-w-0 truncate text-[0.8125rem] leading-5 sm:col-start-1 sm:row-start-3"
				>
					“{quote}”
				</blockquote>
			) : null}
			{value.gap === null ? null : (
				<p className="text-muted-foreground min-w-0 text-[0.8125rem] leading-5 sm:col-start-1 sm:row-start-3">
					{value.gap.reason}
					{quote === null ? null : (
						<span className="line-through decoration-amber-500/60" title={quote}>
							{" "}
							“{quote}”
						</span>
					)}
				</p>
			)}

			{right.kind === "review" ? (
				<>
					<div className="flex min-w-0 items-center justify-end text-[0.8125rem] leading-6 sm:col-start-2 sm:row-start-2 sm:max-w-64">
						{right.top}
					</div>
					<div className="min-w-0 text-right text-[0.8125rem] leading-5 sm:col-start-2 sm:row-start-3 sm:max-w-64">
						{right.bottom}
					</div>
				</>
			) : null}
			{right.kind === "actions" ? (
				<div className="relative self-center sm:col-start-2 sm:row-span-2 sm:row-start-2">{right.actions}</div>
			) : null}

			<EvidenceNotes value={value} />

			<div className="empty:hidden sm:col-span-full">
				<ValueMeta value={value} />
			</div>
		</>
	);
}

// Each field with its status, value or gap, evidence and review actions. The order is
// fixed when the list opens, so a reviewed value does not jump away from the cursor.
// Keys: J/K or arrows move, A approves, C corrects, Escape cancels a correction.
export default function ValueList({
	values,
	selectedId,
	onSelect,
	readOnly = false,
}: {
	values: ValueView[];
	selectedId: string | null;
	onSelect: (valueId: string) => void;
	// An earlier version: its values and reviews can be read, not changed.
	readOnly?: boolean;
}) {
	const [order, setOrder] = useState(() => byAttention(values).map((each) => each.id));

	// A value the list has not seen yet (a new extraction) resets the order.
	const known = new Set(order);

	if (values.some((each) => !known.has(each.id))) {
		setOrder(byAttention(values).map((each) => each.id));
	}

	const [correctingId, setCorrectingId] = useState<string | null>(null);
	const me = authClient.useSession().data?.user.name;

	const position = new Map(order.map((id, index) => [id, index]));

	const ordered = values.toSorted(
		(a, b) => (position.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (position.get(b.id) ?? Number.MAX_SAFE_INTEGER),
	);

	const selected = ordered.find((each) => each.id === selectedId) ?? ordered[0];

	// After a review, move on to the next value still waiting, if there is one.
	const advance = useCallback(
		(reviewedId: string) => {
			setCorrectingId(null);
			const from = ordered.findIndex((each) => each.id === reviewedId);

			const next = [...ordered.slice(from + 1), ...ordered.slice(0, from)].find(
				(each) => each.status === "pending" && each.id !== reviewedId,
			);

			if (next !== undefined && reviewedId === selected?.id) {
				onSelect(next.id);
			}
		},
		[ordered, selected, onSelect],
	);

	const review = useReview(advance);
	const busyId = review.isPending ? review.variables.valueId : null;

	const canReview = !readOnly && busyId === null;

	const keyboard = useCallback(
		(element: HTMLElement | null) => {
			if (element === null) {
				return undefined;
			}

			function onKey(event: KeyboardEvent): void {
				if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target) || selected === undefined) {
					return;
				}

				const index = ordered.indexOf(selected);
				const key = event.key.toLowerCase();

				if (key === "j" || key === "arrowdown" || key === "k" || key === "arrowup") {
					const step = key === "j" || key === "arrowdown" ? 1 : -1;
					const next = ordered[Math.min(Math.max(index + step, 0), ordered.length - 1)];

					if (next !== undefined) {
						event.preventDefault();
						setCorrectingId(null);
						onSelect(next.id);
					}
				} else if (key === "a" && canReview && selected.status === "pending") {
					event.preventDefault();
					review.mutate({ valueId: selected.id, verdict: { verdict: "approve" } });
				} else if (key === "c" && canReview) {
					event.preventDefault();
					setCorrectingId(selected.id);
				} else if (key === "escape") {
					setCorrectingId(null);
				}
			}

			window.addEventListener("keydown", onKey);

			return () => {
				window.removeEventListener("keydown", onKey);
			};
		},
		[ordered, selected, onSelect, review, canReview],
	);

	// Keeps the selected value on screen as the keyboard moves through the list.
	const selectedKey = selected?.id;

	const reveal = useCallback(
		(element: HTMLElement | null) => {
			if (element !== null && selectedKey !== undefined) {
				element.scrollIntoView({ block: "nearest" });
			}
		},
		[selectedKey],
	);

	function actions(value: ValueView) {
		return (
			<ReviewActions
				value={value}
				busy={busyId === value.id}
				correcting={correctingId === value.id}
				onApprove={() => {
					onSelect(value.id);
					review.mutate({ valueId: value.id, verdict: { verdict: "approve" } });
				}}
				onStartCorrecting={() => {
					onSelect(value.id);
					setCorrectingId(value.id);
				}}
				onCorrect={(correction) => {
					// The same correction and note as the current review changes nothing; skip the request.
					const current = value.review?.verdict === "corrected" ? value.review.correctedValue : null;

					if (correction.value.trim() === current && (correction.note ?? null) === value.review?.note) {
						setCorrectingId(null);

						return;
					}

					review.mutate({ valueId: value.id, verdict: { verdict: "correct", ...correction } });
				}}
				onCancel={() => {
					setCorrectingId(null);
				}}
			/>
		);
	}

	function rightSide(value: ValueView): RightSide {
		if (correctingId === value.id) {
			return { kind: "none" };
		}

		if (value.status === "pending" && readOnly) {
			return { kind: "none" };
		}

		if (value.status === "pending") {
			return { kind: "actions", actions: actions(value) };
		}

		const verdict = value.review;

		if (verdict === null) {
			return { kind: "none" };
		}

		return {
			kind: "review",
			top: (
				<span className="text-foreground/85 inline-flex min-w-0 items-center gap-1.5">
					<UserRoundCheck className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
					<span className="truncate">{verdict.reviewer === me ? `${verdict.reviewer} (you)` : verdict.reviewer}</span>
				</span>
			),
			bottom: (
				<span className="text-muted-foreground block truncate" title={verdict.note ?? undefined}>
					{verdict.note === null ? reviewedWhen(verdict) : <span className="text-foreground/75">“{verdict.note}”</span>}
				</span>
			),
		};
	}

	if (ordered.length === 0) {
		return (
			<p className="text-muted-foreground px-5 py-10 text-center text-sm">This version has no fields to review.</p>
		);
	}

	return (
		<ol
			ref={keyboard}
			className="divide-border/60 border-border/60 grid divide-y border-b"
			aria-label="Extracted values"
		>
			{ordered.map((value) => {
				const isSelected = value.id === selected?.id;
				const status = readOnly && value.status === "pending" ? NOT_REVIEWED : STATUS[value.status];
				const correcting = correctingId === value.id;

				return (
					<li
						key={value.id}
						ref={isSelected ? reveal : undefined}
						aria-label={`${fieldLabel(value.field)}, ${status.label}`}
						aria-current={isSelected ? "true" : undefined}
						className={`group/value relative grid cursor-default scroll-my-24 gap-x-6 gap-y-1 px-5 py-3 transition-colors sm:grid-cols-[minmax(0,1fr)_auto] ${isSelected ? "bg-card ring-ring/35 ring-1 ring-inset" : "hover:bg-card/50"}`}
					>
						<div className="flex min-h-6 items-center justify-between gap-3 sm:col-span-full sm:row-start-1">
							<h3 className="min-w-0 text-xs font-medium">
								<button
									type="button"
									title="Show its evidence in the PDF"
									className="text-muted-foreground hover:text-foreground block truncate text-left transition-colors after:absolute after:inset-0 after:content-['']"
									onClick={() => {
										onSelect(value.id);
									}}
								>
									{fieldLabel(value.field)}
								</button>
							</h3>
							<div className="relative flex shrink-0 items-center gap-3">
								{readOnly || value.status === "pending" || correcting ? null : (
									<ReviseButton
										value={value}
										busy={busyId === value.id}
										visible={isSelected}
										onStart={() => {
											onSelect(value.id);
											setCorrectingId(value.id);
										}}
									/>
								)}
								<span
									title={reviewSummary(value)}
									className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.style}`}
								>
									<span className={`size-1.5 ${status.dot}`} aria-hidden="true" />
									{status.label}
								</span>
							</div>
						</div>
						<ValueCells value={value} right={rightSide(value)} />
						{correcting ? <div className="relative sm:col-span-full">{actions(value)}</div> : null}
					</li>
				);
			})}
		</ol>
	);
}
