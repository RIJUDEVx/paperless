import { WifiOff } from "lucide-react";

import { useLive } from "#/lib/live.ts";

// Shown while the live stream is down: statuses on screen may be stale until it
// reconnects, which the browser does on its own. It floats over the page, so losing
// and regaining the connection never moves what the reviewer is reading.
export default function ConnectionBanner() {
	const { connected } = useLive();

	if (connected) {
		return null;
	}

	return (
		<output className="bg-popover motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 border border-amber-500/40 px-4 py-2.5 text-sm text-amber-100 shadow-[0_8px_24px_-6px_oklch(0_0_0/0.6)] motion-safe:duration-200">
			<WifiOff className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
			<span>
				Connection to the server lost. Reconnecting…{" "}
				<span className="text-amber-100/70">Statuses may be out of date.</span>
			</span>
		</output>
	);
}
