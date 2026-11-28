import type { ValueView } from "@paperless/server/client";

import { fieldLabel } from "#/lib/format.ts";

// What the PDF viewer highlights for the selected value.
export function highlightOf(selected: ValueView | null) {
	return selected === null
		? null
		: {
				key: selected.id,
				label: fieldLabel(selected.field).toLowerCase(),
				boxes: selected.locations.flatMap((location) => location.boxes),
			};
}
