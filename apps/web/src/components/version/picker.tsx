import type { DocumentView } from "@paperless/server/client";
import { Button } from "@paperless/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@paperless/ui/components/dropdown-menu";
import { ChevronDown } from "lucide-react";

import StatusBadge from "#/components/status-badge.tsx";
import { absoluteTime, relativeTime } from "#/lib/time.ts";

// Which version is on screen, and, once there are several, the way to open another one.
export default function VersionPicker({
	versions,
	shown,
	onChange,
}: {
	versions: DocumentView["versions"];
	shown: number;
	onChange: (number: number) => void;
}) {
	if (versions.length < 2) {
		return <span>Version {shown}</span>;
	}

	const newest = Math.max(...versions.map((each) => each.number));

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={<Button variant="ghost" size="xs" className="text-foreground -mx-1.5 gap-1 text-sm" />}
				title="Open another version"
			>
				{`Version ${shown} of ${versions.length}`}
				<ChevronDown className="text-muted-foreground" />
			</DropdownMenuTrigger>
			<DropdownMenuContent className="min-w-64">
				<DropdownMenuRadioGroup
					value={shown}
					onValueChange={(next: number) => {
						onChange(next);
					}}
				>
					{versions.map((each) => (
						<DropdownMenuRadioItem key={each.id} value={each.number} closeOnClick>
							<span className="grid gap-0.5">
								<span>
									Version {each.number}
									{each.number === newest ? <span className="text-muted-foreground"> · current</span> : null}
								</span>
								<span className="text-muted-foreground flex gap-2 text-xs" title={absoluteTime(each.createdAt)}>
									<StatusBadge version={{ status: each.status, failureKind: null }} />
									uploaded {relativeTime(each.createdAt)}
								</span>
							</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
