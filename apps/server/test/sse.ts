import * as v from "valibot";

// The parts of a hub message the tests look at.
const message = v.variant("type", [
	v.looseObject({ type: v.literal("snapshot"), documents: v.array(v.unknown()) }),
	v.looseObject({
		type: v.literal("document"),
		document: v.looseObject({ id: v.string(), currentVersion: v.looseObject({ status: v.string() }) }),
	}),
	v.looseObject({ type: v.literal("step"), documentId: v.string(), step: v.string() }),
]);

export type StreamMessage = v.InferOutput<typeof message>;

// Parses an SSE body into messages, one per `data:` line.
export async function* streamMessages(
	reader: ReadableStreamDefaultReader<Uint8Array> | undefined,
): AsyncGenerator<StreamMessage> {
	if (reader === undefined) {
		return;
	}

	const decoder = new TextDecoder();
	let buffer = "";

	for (;;) {
		const chunk = await reader.read();

		if (chunk.done) {
			return;
		}

		buffer += decoder.decode(chunk.value, { stream: true });
		const frames = buffer.split("\n\n");
		buffer = frames.pop() ?? "";

		for (const frame of frames) {
			const data = frame.split("\n").find((line) => line.startsWith("data:"));

			if (data !== undefined) {
				yield v.parse(message, JSON.parse(data.slice(5)));
			}
		}
	}
}

export async function nextMatching(
	messages: AsyncGenerator<StreamMessage>,
	predicate: (each: StreamMessage) => boolean,
): Promise<StreamMessage | undefined> {
	for await (const each of messages) {
		if (predicate(each)) {
			return each;
		}
	}

	return undefined;
}

export function documentReached(documentId: string, status: string) {
	return (each: StreamMessage) =>
		each.type === "document" && each.document.id === documentId && each.document.currentVersion.status === status;
}
