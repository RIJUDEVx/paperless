import type { ReviewProgress } from "@paperless/server/client";

// Reviewed work as a share of all values, in the status colours: approved, corrected,
// carried over; the empty track is what is still pending.
export default function ReviewMeter({ progress, className = "" }: { progress: ReviewProgress; className?: string }) {
	const total = Math.max(progress.total, 1);

	const segments = [
		{ key: "approved", count: progress.approved, tone: "bg-emerald-400" },
		{ key: "corrected", count: progress.corrected, tone: "bg-lime-300" },
		{ key: "carried", count: progress.carriedOver, tone: "bg-emerald-400/45" },
	];

	return (
		<div className={`bg-muted flex h-1 overflow-hidden ${className}`} aria-hidden="true">
			{segments.map((segment) => (
				<span
					key={segment.key}
					className={`${segment.tone} transition-[width] duration-300 ease-out`}
					style={{ width: `${(segment.count / total) * 100}%` }}
				/>
			))}
		</div>
	);
}
