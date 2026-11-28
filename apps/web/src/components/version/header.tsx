import type { DocumentView, VersionSummary } from "@paperless/server/client";
import { buttonVariants } from "@paperless/ui/components/button";
import { ChevronRight, FileText } from "lucide-react";
import type { ReactNode } from "react";

import ListLink from "#/components/list-link.tsx";
import StatusBadge from "#/components/status-badge.tsx";
import { typeLabel } from "#/lib/format.ts";
import { absoluteTime, relativeTime } from "#/lib/time.ts";

import VersionPicker from "./picker.tsx";

export default function DocumentHeader({
	document,
	version,
	time,
	ran,
	onVersion,
	action,
}: {
	document: DocumentView;
	version: Pick<VersionSummary, "id" | "number" | "status" | "failureKind">;
	time: { label: string; at: string };
	// What extracted it, when an attempt got as far as asking.
	ran: Pick<VersionSummary, "provider" | "model"> | null;
	onVersion: (number: number) => void;
	action?: ReactNode;
}) {
	return (
		<div className="grid gap-4 px-5">
			<nav aria-label="Breadcrumb" className="text-muted-foreground flex items-center gap-1 text-xs">
				<ListLink className="hover:text-foreground transition-colors">Documents</ListLink>
				<ChevronRight className="size-3" aria-hidden="true" />
				<span className="truncate">{typeLabel(document.type)}</span>
			</nav>
			<header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
				<div className="grid min-w-0 gap-1.5">
					<h1 className="text-xl font-semibold tracking-tight break-words">{document.title}</h1>
					<div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
						<StatusBadge version={version} />
						<span aria-hidden="true">·</span>
						<VersionPicker versions={document.versions} shown={version.number} onChange={onVersion} />
						<span aria-hidden="true">·</span>
						<span title={absoluteTime(time.at)}>
							{time.label} {relativeTime(time.at)}
						</span>
						{ran === null || ran.model === null ? null : (
							<>
								<span aria-hidden="true">·</span>
								<span>
									{ran.provider} {ran.model}
								</span>
							</>
						)}
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{/* Narrow screens have no room for the viewer beside the values. */}
					<a
						href={`/api/versions/${version.id}/pdf`}
						target="_blank"
						rel="noreferrer"
						className={buttonVariants({ variant: "ghost", className: "lg:hidden" })}
					>
						<FileText />
						Open PDF
					</a>
					{action}
				</div>
			</header>
		</div>
	);
}
