import type { VersionSummary } from "@paperless/server/client";

const TONES = {
	queued: { dot: "bg-sky-400", text: "text-sky-200" },
	extracting: { dot: "bg-sky-400 motion-safe:animate-pulse", text: "text-sky-200" },
	extracted: { dot: "bg-emerald-400", text: "text-emerald-200" },
	failed: { dot: "bg-red-400", text: "text-red-200" },
} as const;

// The brief's four extraction statuses; an interrupted failure says so.
export default function StatusBadge({ version }: { version: Pick<VersionSummary, "status" | "failureKind"> }) {
	const label = version.status === "failed" && version.failureKind === "interrupted" ? "interrupted" : version.status;
	const tone = TONES[version.status];

	return (
		<span className={`inline-flex items-center gap-1.5 text-xs font-medium ${tone.text}`}>
			<span className={`size-1.5 shrink-0 ${tone.dot}`} aria-hidden="true" />
			{label}
		</span>
	);
}
