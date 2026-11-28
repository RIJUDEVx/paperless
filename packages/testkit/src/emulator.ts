import { GenericContainer, Wait } from "testcontainers";
import type { StartedTestContainer } from "testcontainers";
import * as v from "valibot";

import { repoRoot } from "#/paths.ts";

type ReplyEvent = { type: "object"; value: object } | { type: "text"; text: string };

// One rule in the emulator's runtime config; see https://emulate.dev/docs/ai.
export type EmulatorRule = {
	id: string;
	match: { textContains?: string; stream?: boolean };
	reply?: ReplyEvent[];
	error?: { status: number; message: string };
	times?: number;
};

const callsBody = v.array(v.looseObject({ seq: v.number(), path: v.string(), model: v.string() }));
const rulesBody = v.looseObject({ rules: v.array(v.unknown()) });

export interface Emulator {
	// Origin without `/v1`, e.g. `http://localhost:55001`.
	origin: string;
	container: StartedTestContainer;
	// Every call the emulator has answered, oldest first.
	calls: () => Promise<{ seq: number; path: string; model: string }[]>;
	// Replaces the rules (and optional timing) until `reset`.
	setRules: (rules: EmulatorRule[], timing?: { ttftMs?: number }) => Promise<void>;
	// Restores the checked-in fixture rules and clears recorded calls.
	reset: () => Promise<void>;
	stop: () => Promise<void>;
}

const IMAGE = "paperless-ai:test";

// The image compose builds from `docker/ai.Dockerfile`, seeded from `emulate.config.yaml`.
export async function startEmulator(): Promise<Emulator> {
	await GenericContainer.fromDockerfile(repoRoot, "docker/ai.Dockerfile").build(IMAGE, { deleteOnExit: false });

	const container = await new GenericContainer(IMAGE)
		.withExposedPorts(4014)
		.withWaitStrategy(Wait.forHttp("/_ai/rules", 4014))
		.start();

	const origin = `http://${container.getHost()}:${container.getMappedPort(4014)}`;

	async function request(path: string, init?: RequestInit): Promise<Response> {
		const response = await fetch(`${origin}${path}`, init);

		if (!response.ok) {
			throw new Error(`emulator ${path}: ${response.status} ${await response.text()}`);
		}

		return response;
	}

	return {
		origin,
		container,
		calls: async () => {
			const response = await request("/_ai/calls");

			return v.parse(callsBody, await response.json());
		},
		setRules: async (rules, timing) => {
			const response = await request("/_ai/rules");
			const current = v.parse(rulesBody, await response.json());
			await request("/_ai/rules", {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ ...current, rules, timing: { ttftMs: 0, chunkDelayMs: 0, ...timing } }),
			});
		},
		reset: async () => {
			await request("/_ai/reset", { method: "POST" });
		},
		stop: async () => {
			await container.stop();
		},
	};
}
