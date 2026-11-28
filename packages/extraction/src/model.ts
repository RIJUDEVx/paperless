import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

import type { LlmConfig } from "#/config.ts";

// OpenCode asks every client to name itself and to send an id per conversation; one
// extraction is one conversation.
function headersFor(config: LlmConfig): Record<string, string> {
	return config.provider === "opencode"
		? { "user-agent": "paperless/1.0", "x-opencode-session": crypto.randomUUID() }
		: {};
}

// The AI SDK model for a config: the same prompt, schema and checks whichever it is.
export function languageModel(config: LlmConfig): LanguageModel {
	const { apiKey, baseURL, model, provider } = config;
	const headers = headersFor(config);

	if (config.api === "messages") {
		// OpenCode takes its key as a bearer token on every API, Anthropic's included.
		const credentials = provider === "opencode" ? { authToken: apiKey } : { apiKey };

		return createAnthropic({ ...credentials, baseURL, headers })(model);
	}

	if (config.api === "responses") {
		return createOpenAI({ apiKey, baseURL, headers }).responses(model);
	}

	return createOpenAICompatible({ name: provider, apiKey, baseURL, headers, supportsStructuredOutputs: true })(model);
}

// `store: false`: OpenAI's Responses API otherwise keeps client documents on its side.
export const PROVIDER_OPTIONS = {
	anthropic: { structuredOutputMode: "outputFormat" },
	openai: { store: false },
};
