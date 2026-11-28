export type LlmProvider = "anthropic" | "openai" | "opencode" | "emulator";

// The wire format a model is asked through.
export type LlmApi = "messages" | "responses" | "chat";

type LlmRoute = {
	api: LlmApi;
	// The API base, including `/v1`.
	baseURL: string;
};

export type LlmConfig = LlmRoute & {
	provider: LlmProvider;
	model: string;
	apiKey: string;
	timeoutMs: number;
};

// The LLM settings the root `.env.schema` declares; varlock has already checked each one's
// type, so this module only checks that they agree.
export type LlmSettings = {
	LLM_EMULATOR?: boolean | undefined;
	LLM_PROVIDER?: Exclude<LlmProvider, "emulator"> | undefined;
	LLM_MODEL?: string | undefined;
	LLM_TIMEOUT_MS: number;
	AI_BASE_URL: string;
	ANTHROPIC_API_KEY?: string | undefined;
	ANTHROPIC_BASE_URL?: string | undefined;
	OPENAI_API_KEY?: string | undefined;
	OPENAI_BASE_URL?: string | undefined;
	OPENCODE_API_KEY?: string | undefined;
	OPENCODE_BASE_URL?: string | undefined;
};

// With no LLM_PROVIDER, the first of these whose key is present is used.
const HOSTED = [
	{
		provider: "anthropic",
		key: "ANTHROPIC_API_KEY",
		base: "ANTHROPIC_BASE_URL",
		defaultBase: "https://api.anthropic.com/v1",
		defaultModel: "claude-sonnet-5-5",
	},
	{
		provider: "openai",
		key: "OPENAI_API_KEY",
		base: "OPENAI_BASE_URL",
		defaultBase: "https://api.openai.com/v1",
		defaultModel: "gpt-6.2-sol",
	},
	{
		provider: "opencode",
		key: "OPENCODE_API_KEY",
		base: "OPENCODE_BASE_URL",
		defaultBase: "https://opencode.ai/inference",
		defaultModel: "deepseek-v4.1-flash",
	},
] as const;

// Empty counts as unset: compose passes every key, as an empty string by default, and
// varlock hands an empty override through as it is.
function given<Value extends string>(value: Value | undefined): Value | undefined {
	return value?.trim() === "" ? undefined : value;
}

// OpenCode serves each model family through that family's own API.
function opencodeRoute(base: string, model: string): LlmRoute {
	if (model.startsWith("claude-")) {
		return { api: "messages", baseURL: `${base}/anthropic/v1` };
	}

	return { api: model.startsWith("gpt-") ? "responses" : "chat", baseURL: `${base}/openai/v1` };
}

// The hosted provider to use, or null for the emulator. LLM_EMULATOR and the keys must
// agree: a setup that says both or neither stops here, so nobody believes they are testing
// a real model on scripted replies, or sends documents out by accident.
function chooseHosted(settings: LlmSettings) {
	const emulator = settings.LLM_EMULATOR;
	const asked = given(settings.LLM_PROVIDER);
	const withKey = HOSTED.filter(({ key }) => given(settings[key]) !== undefined);

	if (emulator === true) {
		const conflicts = [...withKey.map(({ key }) => key), ...(asked === undefined ? [] : ["LLM_PROVIDER"])];

		if (conflicts.length > 0) {
			throw new Error(
				`LLM_EMULATOR is true, but ${conflicts.join(", ")} is set. Unset it, or set LLM_EMULATOR=false to use the real LLM.`,
			);
		}

		return null;
	}

	if (asked !== undefined) {
		const named = withKey.find(({ provider }) => provider === asked);

		if (named === undefined) {
			throw new Error(`LLM_PROVIDER is "${asked}", but ${asked.toUpperCase()}_API_KEY is not set.`);
		}

		return named;
	}

	const [first] = withKey;

	if (first === undefined && emulator === false) {
		const keys = HOSTED.map(({ key }) => key).join(", ");

		throw new Error(`LLM_EMULATOR is false, but no key is set. Set one of ${keys}.`);
	}

	return first ?? null;
}

// What to ask, from the settings (ADR-0007). Throws, with what to change, when they
// contradict each other.
export function llmConfig(settings: LlmSettings): LlmConfig {
	const hosted = chooseHosted(settings);
	const timeoutMs = settings.LLM_TIMEOUT_MS;
	const apiKey = hosted === null ? undefined : given(settings[hosted.key]);

	if (hosted === null || apiKey === undefined) {
		const origin = settings.AI_BASE_URL.replace(/\/$/u, "");
		const model = given(settings.LLM_MODEL) ?? "claude-sonnet-5-5";

		return { provider: "emulator", api: "messages", model, apiKey: "test", baseURL: `${origin}/v1`, timeoutMs };
	}

	const { provider } = hosted;
	const model = given(settings.LLM_MODEL) ?? hosted.defaultModel;
	const base = (given(settings[hosted.base]) ?? hosted.defaultBase).replace(/\/$/u, "");

	const route =
		provider === "opencode"
			? opencodeRoute(base, model)
			: { api: provider === "openai" ? ("responses" as const) : ("messages" as const), baseURL: base };

	return { provider, ...route, model, apiKey, timeoutMs };
}
