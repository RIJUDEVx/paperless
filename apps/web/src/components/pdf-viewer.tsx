import type { ValueView } from "@paperless/server/client";
import { Button } from "@paperless/ui/components/button";
import { DotmSquare3 } from "@paperless/ui/dot-matrix-loader";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { useCallback, useState } from "react";

import { readError } from "#/lib/api.ts";

type Box = ValueView["locations"][number]["boxes"][number];

const ZOOMS = [1, 1.25, 1.5, 2] as const;
const GUTTER = 32;

async function loadPdf(versionId: string): Promise<{ document: PDFDocumentProxy; pages: PDFPageProxy[] }> {
	const response = await fetch(`/api/versions/${versionId}/pdf`, { credentials: "include" });

	if (!response.ok) {
		throw new Error(await readError(response));
	}

	// Loaded on first use: the viewer is the only code that needs pdf.js.
	const pdfjs = await import("pdfjs-dist");
	const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
	pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
	const document = await pdfjs.getDocument({ data: new Uint8Array(await response.arrayBuffer()) }).promise;

	const pages = await Promise.all(
		Array.from({ length: document.numPages }, async (_, index) => await document.getPage(index + 1)),
	);

	return { document, pages };
}

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function PdfPage({
	page,
	width,
	boxes,
	focusKey,
}: {
	page: PDFPageProxy;
	width: number;
	boxes: Box[];
	focusKey: string | null;
}) {
	const [pageWidth, pageHeight] = [page.view[2] - page.view[0], page.view[3] - page.view[1]];
	const height = (width * pageHeight) / pageWidth;

	// Draws the page at the screen's pixel density; a newer draw cancels the one in flight.
	const canvasRef = useCallback(
		(canvas: HTMLCanvasElement | null) => {
			if (canvas === null || width <= 0) {
				return undefined;
			}

			const ratio = window.devicePixelRatio || 1;
			const viewport = page.getViewport({ scale: (width / pageWidth) * ratio });
			canvas.width = Math.floor(viewport.width);
			canvas.height = Math.floor(viewport.height);
			const task = page.render({ canvas, viewport });
			// A cancelled draw (a resize or zoom started a newer one) is expected; anything else is not.
			void (async () => {
				try {
					await task.promise;
				} catch (error) {
					if (!(error instanceof Error && error.name === "RenderingCancelledException")) {
						throw error;
					}
				}
			})();

			return () => {
				task.cancel();
			};
		},
		[page, width, pageWidth],
	);

	// Brings the selected value's evidence into view once per selection.
	const focusRef = useCallback(
		(element: HTMLSpanElement | null) => {
			if (element !== null && focusKey !== null) {
				element.scrollIntoView({
					block: "center",
					inline: "nearest",
					behavior: prefersReducedMotion() ? "auto" : "smooth",
				});
			}
		},
		[focusKey],
	);

	return (
		<div
			className="relative bg-white shadow-[0_1px_2px_oklch(0_0_0/0.4),0_8px_24px_-8px_oklch(0_0_0/0.6)]"
			style={{ width, height }}
		>
			<canvas ref={canvasRef} className="absolute inset-0 size-full" aria-hidden="true" />
			{boxes.map((box, index) => (
				<span
					key={`${focusKey ?? ""}-${String(index)}`}
					ref={index === 0 ? focusRef : undefined}
					className="bg-highlight/60 motion-safe:animate-in motion-safe:fade-in absolute mix-blend-multiply motion-safe:duration-300"
					style={{
						left: `calc(${box.x * 100}% - 2px)`,
						top: `calc(${box.y * 100}% - 2px)`,
						width: `calc(${box.w * 100}% + 4px)`,
						height: `calc(${box.h * 100}% + 4px)`,
					}}
				/>
			))}
		</div>
	);
}

// The version's own PDF, with the selected value's evidence highlighted where it was found.
export default function PdfViewer({
	versionId,
	title,
	highlight,
}: {
	versionId: string;
	title: string;
	highlight: { key: string; label: string; boxes: Box[] } | null;
}) {
	const [width, setWidth] = useState(0);
	const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(1);

	const pdf = useQuery({
		queryKey: ["pdf", versionId],
		queryFn: async () => await loadPdf(versionId),
		staleTime: Number.POSITIVE_INFINITY,
	});

	const measure = useCallback((element: HTMLDivElement | null) => {
		if (element === null) {
			return undefined;
		}

		const observer = new ResizeObserver(([entry]) => {
			setWidth(Math.max(0, Math.floor((entry?.contentRect.width ?? 0) - GUTTER * 2)));
		});

		observer.observe(element);

		return () => {
			observer.disconnect();
		};
	}, []);

	const zoomIndex = ZOOMS.indexOf(zoom);
	const pages = pdf.data?.pages ?? [];

	return (
		<section aria-label={`PDF of ${title}`} className="bg-well flex h-full min-h-0 flex-col">
			<div className="bg-background/60 flex h-11 shrink-0 items-center gap-3 border-b px-4 text-xs">
				<span className="text-muted-foreground min-w-0 flex-1 truncate">
					{highlight === null ? (
						"Source PDF"
					) : (
						<>
							<span className="bg-highlight mr-2 inline-block size-2 align-middle" aria-hidden="true" />
							Evidence for <span className="text-foreground">{highlight.label}</span>
							{highlight.boxes.length === 0 ? " · not located on the page" : null}
						</>
					)}
				</span>
				<span className="text-muted-foreground tabular-nums">
					{pages.length > 0 ? `${pages.length} page${pages.length === 1 ? "" : "s"}` : null}
				</span>
				<div className="flex items-center">
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Zoom out"
						disabled={zoomIndex <= 0}
						onClick={() => {
							setZoom(ZOOMS[zoomIndex - 1] ?? 1);
						}}
					>
						<Minus />
					</Button>
					<button
						type="button"
						className="text-muted-foreground hover:text-foreground w-11 text-center tabular-nums"
						aria-label="Fit to width"
						title="Fit to width"
						onClick={() => {
							setZoom(1);
						}}
					>
						{Math.round(zoom * 100)}%
					</button>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Zoom in"
						disabled={zoomIndex >= ZOOMS.length - 1}
						onClick={() => {
							setZoom(ZOOMS[zoomIndex + 1] ?? 2);
						}}
					>
						<Plus />
					</Button>
				</div>
			</div>
			<div ref={measure} className="min-h-0 flex-1 overflow-auto">
				{pdf.isPending ? (
					<div className="grid h-full place-items-center">
						<DotmSquare3 size={28} dotSize={4} ariaLabel="Loading the PDF" />
					</div>
				) : null}
				{pdf.error ? (
					<p className="text-muted-foreground p-8 text-center text-sm">
						The PDF could not be shown: {pdf.error.message}
					</p>
				) : null}
				<div className="flex w-max min-w-full flex-col items-center gap-6" style={{ padding: GUTTER }}>
					{pages.map((page, index) => (
						<PdfPage
							key={page.pageNumber}
							page={page}
							width={width * zoom}
							boxes={highlight?.boxes.filter((box) => box.page === index) ?? []}
							focusKey={highlight?.key ?? null}
						/>
					))}
				</div>
			</div>
		</section>
	);
}
