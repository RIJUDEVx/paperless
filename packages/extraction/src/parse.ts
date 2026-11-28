import { getDocumentProxy } from "unpdf";

import { ExtractionError } from "#/error.ts";

// One run of text on a page: its raw character range in the parsed text and its box in
// PDF points (origin bottom-left, as pdf.js reports it).
export type TextItem = {
	page: number;
	start: number;
	end: number;
	x: number;
	y: number;
	w: number;
	h: number;
};

export type PageSize = { width: number; height: number };

export type ParsedPdf = {
	text: string;
	items: TextItem[];
	pageSizes: PageSize[];
};

type RawItem = { str: string; x: number; y: number; w: number; h: number };

// Items closer than this fraction of their height share a line.
const SAME_LINE_TOLERANCE = 0.5;

// A horizontal gap wider than this fraction of the font size becomes a space.
const WORD_GAP_FACTOR = 0.25;
const PAGE_SEPARATOR = "\n\f\n";

function groupLines(items: RawItem[]): RawItem[][] {
	const sorted = items.toSorted((a, b) => b.y - a.y || a.x - b.x);
	const lines: RawItem[][] = [];

	for (const item of sorted) {
		const line = lines.at(-1);
		const anchor = line?.[0];

		if (line && anchor && Math.abs(anchor.y - item.y) <= Math.max(anchor.h, item.h, 1) * SAME_LINE_TOLERANCE) {
			line.push(item);
		} else {
			lines.push([item]);
		}
	}

	return lines.map((line) => line.toSorted((a, b) => a.x - b.x));
}

// Parses a PDF into the text evidence is checked against, keeping each item's character
// range so a match can be located on the page. The text is built here once and stored;
// nothing downstream re-parses.
export async function parsePdf(bytes: Uint8Array): Promise<ParsedPdf> {
	let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;

	try {
		pdf = await getDocumentProxy(new Uint8Array(bytes));
	} catch (error) {
		throw new ExtractionError("parse", `The PDF could not be read: ${String(error)}`, { permanent: true });
	}

	let text = "";
	const items: TextItem[] = [];
	const pageSizes: PageSize[] = [];

	// A PDF can open and still fail on a broken page or stream; that is a parse failure
	// too (permanent: the reviewer needs a readable file), never an internal error.
	try {
		for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
			const page = await pdf.getPage(pageNumber);
			const viewport = page.getViewport({ scale: 1 });
			pageSizes.push({ width: viewport.width, height: viewport.height });

			const content = await page.getTextContent();

			const raw: RawItem[] = [];

			for (const item of content.items) {
				if (!("str" in item) || item.str.length === 0) {
					continue;
				}

				// pdf.js's text matrix [a, b, c, d, e, f]: d is the vertical scale, e and f the origin.
				const matrix: unknown[] = item.transform;
				const scaleY = Number(matrix[3] ?? 0);
				raw.push({
					str: item.str,
					x: Number(matrix[4] ?? 0),
					y: Number(matrix[5] ?? 0),
					w: item.width,
					h: item.height > 0 ? item.height : Math.abs(scaleY),
				});
			}

			if (pageNumber > 1) {
				text += PAGE_SEPARATOR;
			}

			const lines = groupLines(raw);

			for (const [lineIndex, line] of lines.entries()) {
				if (lineIndex > 0) {
					text += "\n";
				}

				let previous: RawItem | undefined;

				for (const item of line) {
					if (previous) {
						const gap = item.x - (previous.x + previous.w);
						const touchingSpace = /\s$/u.test(previous.str) || /^\s/u.test(item.str);

						if (gap > Math.max(item.h, 1) * WORD_GAP_FACTOR && !touchingSpace) {
							text += " ";
						}
					}

					const start = text.length;
					text += item.str;
					items.push({ page: pageNumber - 1, start, end: text.length, x: item.x, y: item.y, w: item.w, h: item.h });
					previous = item;
				}
			}
		}
	} catch (error) {
		throw new ExtractionError("parse", `The PDF could not be read: ${String(error)}`, { permanent: true });
	}

	if (text.trim().length === 0) {
		throw new ExtractionError("parse", "The PDF has no text layer (a scanned image?).", { permanent: true });
	}

	return { text, items, pageSizes };
}
