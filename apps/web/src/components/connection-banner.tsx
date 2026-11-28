import { useLive } from "#/lib/live.ts";

// Shown while the live stream is down: statuses on screen may be stale until it
// reconnects, which the browser does on its own.
export default function ConnectionBanner() {
	const { connected } = useLive();

	if (connected) {
		return null;
	}

	return (
		<output className="block border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-center text-sm text-amber-200">
			Connection to the server lost. Reconnecting… statuses may be out of date.
		</output>
	);
}
