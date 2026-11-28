import type { DocumentSummary, HubMessage } from "@paperless/server/client";
import { useSyncExternalStore } from "react";
import * as v from "valibot";

// The one live stream per tab (ADR-0001). It opens when the first component subscribes
// and closes when the last one leaves; EventSource reconnects on its own, and each
// reconnect starts with a full snapshot, so nothing missed stays missed.

export type ExtractionStep = Extract<HubMessage, { type: "step" }>["step"];

export type LiveState = {
	documents: ReadonlyMap<string, DocumentSummary>;
	// The live step of each running version, by version id.
	steps: ReadonlyMap<string, ExtractionStep>;
	// False while the stream is down: the screen may be stale until it reconnects.
	connected: boolean;
	// True once the first snapshot arrived.
	ready: boolean;
};

const EMPTY: LiveState = { documents: new Map(), steps: new Map(), connected: true, ready: false };

// The server writes only HubMessage JSON; this checks the discriminant before trusting it.
const hubMessage = v.custom<HubMessage>((input) =>
	v.is(v.looseObject({ type: v.picklist(["snapshot", "document", "step"]) }), input),
);

let state = EMPTY;
let source: EventSource | null = null;
let reopenTimer: ReturnType<typeof setTimeout> | undefined;
const REOPEN_MS = 2000;
const listeners = new Set<() => void>();

function update(next: Partial<LiveState>): void {
	state = { ...state, ...next };

	for (const listener of listeners) {
		listener();
	}
}

function receive(message: HubMessage): void {
	if (message.type === "snapshot") {
		// A reconnect may follow changes the stream missed: keep only steps of versions that
		// are still extracting, or a finished row would show a stale step forever.
		const running = new Set<string>();

		for (const each of message.documents) {
			if (each.currentVersion.status === "extracting") {
				running.add(each.currentVersion.id);
			}
		}

		const steps = new Map([...state.steps].filter(([versionId]) => running.has(versionId)));
		update({ documents: new Map(message.documents.map((each) => [each.id, each])), steps, ready: true });

		return;
	}

	if (message.type === "document") {
		const documents = new Map(state.documents);
		documents.set(message.document.id, message.document);
		const steps = new Map(state.steps);

		if (message.document.currentVersion.status !== "extracting") {
			steps.delete(message.document.currentVersion.id);
		}

		update({ documents, steps });

		return;
	}

	const steps = new Map(state.steps);
	steps.set(message.versionId, message.step);
	update({ steps });
}

function open(): void {
	source = new EventSource("/api/events");
	source.addEventListener("open", () => {
		update({ connected: true });
	});
	source.addEventListener("error", () => {
		update({ connected: false });

		// EventSource retries a dropped connection itself, but gives up for good after a
		// non-200 answer (the proxy's 503 while the server restarts). Reopen it then.
		if (source?.readyState === EventSource.CLOSED) {
			source.close();
			source = null;
			reopenTimer = setTimeout(() => {
				reopenTimer = undefined;

				if (listeners.size > 0 && source === null) {
					open();
				}
			}, REOPEN_MS);
		}
	});

	for (const type of ["snapshot", "document", "step"] as const) {
		source.addEventListener(type, (event: MessageEvent<string>) => {
			const message = v.safeParse(hubMessage, JSON.parse(event.data));

			if (message.success) {
				receive(message.output);
			}
		});
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);

	if (source === null) {
		open();
	}

	return () => {
		listeners.delete(listener);

		if (listeners.size === 0) {
			clearTimeout(reopenTimer);
			reopenTimer = undefined;
			source?.close();
			source = null;
			state = EMPTY;
		}
	};
}

export function useLive(): LiveState {
	return useSyncExternalStore(
		subscribe,
		() => state,
		() => EMPTY,
	);
}
