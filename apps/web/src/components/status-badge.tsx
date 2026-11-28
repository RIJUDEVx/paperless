import type { VersionSummary } from "@paperless/server/client";

const STYLES = {
	queued: "border-sky-500/40 bg-sky-500/10 text-sky-200",
	extracting: "border-sky-500/40 bg-sky-500/10 text-sky-200",
	extracted: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
	failed: "border-red-500/40 bg-red-500/10 text-red-200",
} as const;

// The brief's four extraction statuses; an interrupted failure says so.
export default function StatusBadge({ version }: { version: Pick<VersionSummary, "status" | "failureKind"> }) {
	const label = version.status === "failed" && version.failureKind === "interrupted" ? "interrupted" : version.status;

	return (
		<span
			className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${STYLES[version.status]}`}
		>
			{label}
		</span>
	);
}
