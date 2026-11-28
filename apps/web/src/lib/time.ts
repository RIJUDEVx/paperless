const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const ABSOLUTE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
	["second", 60],
	["minute", 60],
	["hour", 24],
	["day", 7],
	["week", 4.35],
	["month", 12],
	["year", Number.POSITIVE_INFINITY],
];

// "3 minutes ago"; read once per render, which the live stream triggers often enough.
export function relativeTime(iso: string, now = Date.now()): string {
	let amount = (new Date(iso).getTime() - now) / 1000;

	if (Math.abs(amount) < 45) {
		return "just now";
	}

	for (const [unit, size] of STEPS) {
		if (Math.abs(amount) < size) {
			return RELATIVE.format(Math.round(amount), unit);
		}

		amount /= size;
	}

	return RELATIVE.format(Math.round(amount), "year");
}

export function absoluteTime(iso: string): string {
	return ABSOLUTE.format(new Date(iso));
}
