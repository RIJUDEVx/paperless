import { useLive } from "#/lib/live.ts";

import { Wordmark } from "./brand.tsx";
import ListLink from "./list-link.tsx";
import UserMenu from "./user-menu.tsx";

// Whether what is on screen is live: statuses update as the worker reports them.
function LiveIndicator() {
	const { connected, ready } = useLive();
	const live = connected && ready;

	return (
		<span
			className="text-muted-foreground hidden items-center gap-2 text-xs sm:flex"
			title={live ? "Statuses update as they change" : undefined}
		>
			<span className={`size-1.5 ${live ? "bg-emerald-400" : "bg-amber-400"}`} aria-hidden="true" />
			{live ? "Live" : "Connecting"}
		</span>
	);
}

export default function Header() {
	return (
		<header className="bg-background/95 sticky top-0 z-20 border-b backdrop-blur-sm">
			<div className="flex h-12 items-center gap-6 px-4 sm:px-6">
				<ListLink label="Paperless, all documents" className="shrink-0">
					<Wordmark />
				</ListLink>
				<nav aria-label="Main" className="flex h-full items-center">
					<ListLink className="text-muted-foreground hover:text-foreground data-[status=active]:text-foreground relative flex h-full items-center text-sm transition-colors data-[status=active]:after:absolute data-[status=active]:after:inset-x-0 data-[status=active]:after:-bottom-px data-[status=active]:after:h-px data-[status=active]:after:bg-current">
						Documents
					</ListLink>
				</nav>
				<div className="ml-auto flex items-center gap-4">
					<LiveIndicator />
					<UserMenu />
				</div>
			</div>
		</header>
	);
}
