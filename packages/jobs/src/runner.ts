import { ExtractionError, extractValues, parsePdf } from "@paperless/extraction";
import type { LlmConfig } from "@paperless/extraction";

import type { Publisher } from "#/events.ts";
import type { Claim, Ledger } from "#/ledger.ts";

type Running = { claim: Claim; controller: AbortController };

export type RunnerOptions = {
	ledger: Ledger;
	publisher: Publisher;
	llm: LlmConfig;
	workerId: string;
	heartbeatMs?: number;
};

// Runs one attempt under the ledger: claim, heartbeat, parse (or reuse the parsed text),
// ask the LLM (or reuse a saved response), then a fenced succeed or fail.
export function createRunner(options: RunnerOptions) {
	const { ledger, publisher, llm, workerId } = options;
	const heartbeatMs = options.heartbeatMs ?? 15_000;
	const running = new Map<string, Running>();
	// Set on SIGTERM: no new claim starts, and a claim already in flight is interrupted.
	let stopping = false;

	async function status(claim: Claim, next: "extracting" | "extracted" | "failed"): Promise<void> {
		await publisher.publish({ kind: "status", documentId: claim.documentId, versionId: claim.versionId, status: next });
	}

	async function step(claim: Claim, next: "parsing" | "asking_llm" | "checking" | "saving"): Promise<void> {
		await publisher.publish({ kind: "step", documentId: claim.documentId, versionId: claim.versionId, step: next });
	}

	async function execute(claim: Claim, signal: AbortSignal): Promise<void> {
		const input = await ledger.loadInput(claim);
		let { parsed } = input;

		if (parsed === null) {
			await step(claim, "parsing");
			parsed = await parsePdf(input.bytes);
			await ledger.saveParsed(claim, parsed);
		}

		await step(claim, "asking_llm");

		const extraction = await extractValues({
			parsed,
			documentType: claim.documentType,
			llm,
			signal,
			reuseResponse: input.reusable?.rawResponse ?? null,
			onPrompt: async (prompt) => {
				await ledger.recordPrompt(claim, prompt);
			},
			onResponse: async (response) => {
				await ledger.recordResponse(claim, response);
				await step(claim, "checking");
			},
		});

		await step(claim, "saving");

		// A reused reply keeps the provider and model that gave it.
		const reused = extraction.reusedResponse ? input.reusable : null;

		if (
			await ledger.succeed(claim, {
				...extraction,
				provider: reused?.provider ?? extraction.provider,
				model: reused?.model ?? extraction.model,
				reusedFromAttemptId: reused?.attemptId ?? null,
			})
		) {
			await status(claim, "extracted");
		}
	}

	async function beatOnce(claim: Claim, controller: AbortController): Promise<void> {
		try {
			if (!(await ledger.heartbeat(claim))) {
				controller.abort();
			}
		} catch {
			// A missed heartbeat is retried next tick; the lease outlasts several of them.
		}
	}

	return {
		run: async (attemptId: string): Promise<void> => {
			if (stopping) {
				return;
			}

			const claim = await ledger.claim(attemptId, workerId);

			if (claim === null) {
				return;
			}

			// SIGTERM arrived while the claim was in flight: give it straight back.
			if (stopping) {
				if (await ledger.interrupt(claim)) {
					await status(claim, "failed");
				}

				return;
			}

			const controller = new AbortController();
			running.set(attemptId, { claim, controller });
			await status(claim, "extracting");

			const beat = setInterval(() => {
				void beatOnce(claim, controller);
			}, heartbeatMs);

			try {
				await execute(claim, controller.signal);
			} catch (error) {
				// Aborted means the attempt is no longer ours (interrupted or superseded).
				if (!controller.signal.aborted) {
					const failure = error instanceof ExtractionError ? error : new ExtractionError("internal", String(error));

					if (await ledger.fail(claim, failure)) {
						await status(claim, "failed");
					}
				}
			} finally {
				clearInterval(beat);
				running.delete(attemptId);
			}
		},

		// SIGTERM: give up every running attempt and say so before the process exits.
		interruptAll: async (): Promise<void> => {
			stopping = true;
			await Promise.all(
				Array.from(running.values(), async ({ claim, controller }) => {
					controller.abort();

					if (await ledger.interrupt(claim)) {
						await status(claim, "failed");
					}
				}),
			);
		},
	};
}

export type Runner = ReturnType<typeof createRunner>;
