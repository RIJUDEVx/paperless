export const DOCUMENT_TYPES = [
	{ value: "invoice", label: "Invoice" },
	{ value: "lease", label: "Lease" },
	{ value: "market_report", label: "Market report" },
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number]["value"];

export function typeLabel(type: string): string {
	return DOCUMENT_TYPES.find((each) => each.value === type)?.label ?? type.replaceAll("_", " ");
}

// A first guess at the type from the file name, which the reviewer confirms before upload.
export function guessType(fileName: string): DocumentType | null {
	const name = fileName.toLowerCase();

	if (name.includes("invoice")) {
		return "invoice";
	}

	if (name.includes("lease")) {
		return "lease";
	}

	return name.includes("report") || name.includes("market") ? "market_report" : null;
}

export function fieldLabel(field: string): string {
	const words = field.replaceAll("_", " ");

	return words.charAt(0).toUpperCase() + words.slice(1);
}

export function plural(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? "" : "s"}`;
}
