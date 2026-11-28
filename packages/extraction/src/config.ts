export type LlmConfig = {
	provider: "anthropic" | "emulator";
	model: string;
	apiKey: string;
	// The Messages API base, including `/v1`.
	baseURL: string;
	timeoutMs: number;
};

const DEFAULT_MODEL = "claude-sonnet-5-5";
const DEFAULT_TIMEOUT_MS = 90_000;

function present(value: string | undefined): value is string {
	return value !== undefined && value !== "";
}

// Real Anthropic when a key is present, the local emulator otherwise (D1, D9).
export function llmConfigFromEnv(env: Record<string, string | undefined>): LlmConfig {
	const timeoutMs = present(env.LLM_TIMEOUT_MS) ? Number(env.LLM_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
	const model = present(env.LLM_MODEL) ? env.LLM_MODEL : DEFAULT_MODEL;

	if (present(env.ANTHROPIC_API_KEY)) {
		return {
			provider: "anthropic",
			model,
			apiKey: env.ANTHROPIC_API_KEY,
			baseURL: env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com/v1",
			timeoutMs,
		};
	}

	const origin = (env.AI_BASE_URL ?? "http://localhost:4014").replace(/\/$/u, "");

	return { provider: "emulator", model, apiKey: "test", baseURL: `${origin}/v1`, timeoutMs };
}
