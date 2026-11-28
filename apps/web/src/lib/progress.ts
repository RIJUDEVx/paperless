import type { ReviewProgress } from "@paperless/server/client";

export function gapCount(progress: ReviewProgress): number {
	return progress.gaps.absent + progress.gaps.unproven + progress.gaps.unanswered;
}

export function reviewedCount(progress: ReviewProgress): number {
	return progress.approved + progress.corrected + progress.carriedOver;
}
