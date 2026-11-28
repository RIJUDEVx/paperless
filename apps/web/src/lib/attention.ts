import type { ValueView } from "@paperless/server/client";

// Pending values first, so what needs a decision is at the top (R28): changed ones, then
// the rest, then reviewed work, field order otherwise.
function attention(value: ValueView): number {
	if (value.status !== "pending") {
		return 2;
	}

	return value.changed === true ? 0 : 1;
}

export function byAttention(values: ValueView[]): ValueView[] {
	return values.toSorted((a, b) => attention(a) - attention(b));
}

// The value a reviewer should look at first when the page opens.
export function firstByAttention(values: ValueView[]): ValueView | undefined {
	return byAttention(values)[0];
}
