import type { PageSize, TextItem } from "#/parse.ts";

export type Box = { page: number; x: number; y: number; w: number; h: number };

// Where one match of a value's evidence sits: raw range plus one box per line.
export type EvidenceLocation = { start: number; end: number; boxes: Box[] };

type Line = { page: number; x0: number; x1: number; top: number; bottom: number };

// Maps a raw range onto the items it covers, then merges each line into one box, as
// fractions of the page (origin top-left) so the boxes survive any zoom.
export function locate(range: { start: number; end: number }, items: TextItem[], pages: PageSize[]): EvidenceLocation {
	const lines = new Map<string, Line>();

	for (const item of items) {
		const from = Math.max(range.start, item.start);
		const to = Math.min(range.end, item.end);

		if (from >= to) {
			continue;
		}

		const length = Math.max(item.end - item.start, 1);
		const x0 = item.x + (item.w * (from - item.start)) / length;
		const x1 = item.x + (item.w * (to - item.start)) / length;
		const key = `${item.page}:${Math.round(item.y)}`;
		const line = lines.get(key);

		if (line) {
			line.x0 = Math.min(line.x0, x0);
			line.x1 = Math.max(line.x1, x1);
			line.top = Math.max(line.top, item.y + item.h);
			line.bottom = Math.min(line.bottom, item.y);
		} else {
			lines.set(key, { page: item.page, x0, x1, top: item.y + item.h, bottom: item.y });
		}
	}

	const boxes = Array.from(lines.values(), (line) => {
		const size = pages[line.page] ?? { width: 1, height: 1 };

		return {
			page: line.page,
			x: line.x0 / size.width,
			y: (size.height - line.top) / size.height,
			w: (line.x1 - line.x0) / size.width,
			h: (line.top - line.bottom) / size.height,
		};
	});

	return { start: range.start, end: range.end, boxes };
}
