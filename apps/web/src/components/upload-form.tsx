import { Button } from "@paperless/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FileText, Upload, X } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";
import { toast } from "sonner";
import * as v from "valibot";

import { readError } from "#/lib/api.ts";
import { DOCUMENT_TYPES, guessType } from "#/lib/format.ts";
import type { DocumentType } from "#/lib/format.ts";

const createdBody = v.object({ documentId: v.string() });
const MAX_BYTES = 10 * 1024 * 1024;

async function upload(input: { file: File; type: DocumentType }): Promise<string> {
	const form = new FormData();
	form.set("type", input.type);
	form.set("file", input.file);
	// Multipart: the typed client has no body schema for this route, so plain fetch.
	const response = await fetch("/api/documents", { method: "POST", body: form, credentials: "include" });

	if (!response.ok) {
		throw new Error(await readError(response));
	}

	return v.parse(createdBody, await response.json()).documentId;
}

function fileSize(bytes: number): string {
	return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// The same checks the server makes, so a wrong file is caught before it is sent.
function problemWith(file: File): string | null {
	if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
		return `${file.name} is not a PDF. Choose a PDF file.`;
	}

	return file.size > MAX_BYTES ? `${file.name} is larger than 10 MB.` : null;
}

// Drop or choose one PDF, confirm its type, and upload (D6). The upload returns at once;
// extraction runs in the background and the document page shows its progress.
export default function UploadForm({ prominent = false }: { prominent?: boolean }) {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const inputId = useId();
	const input = useRef<HTMLInputElement>(null);
	const [file, setFile] = useState<File | null>(null);
	const [type, setType] = useState<DocumentType | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [dragging, setDragging] = useState(false);

	const mutation = useMutation({
		mutationFn: upload,
		onSuccess: async (documentId) => {
			await queryClient.invalidateQueries({ queryKey: ["document"] });
			await navigate({ to: "/documents/$documentId", params: { documentId } });
		},
		onError: (error) => {
			toast.error(error.message);
		},
	});

	// Only state setters inside, so one stable function serves the input and the drop zone.
	const choose = useCallback((chosen: File | undefined): void => {
		if (chosen === undefined) {
			return;
		}

		const found = problemWith(chosen);
		setProblem(found);

		if (found === null) {
			setFile(chosen);
			setType((current) => guessType(chosen.name) ?? current);
		}
	}, []);

	// Native listeners: the drop zone is a label, which React's a11y rules keep free of handlers.
	const dropTarget = useCallback(
		(element: HTMLLabelElement | null) => {
			if (element === null) {
				return undefined;
			}

			const over = (event: DragEvent): void => {
				event.preventDefault();
				setDragging(true);
			};

			const leave = (): void => {
				setDragging(false);
			};

			const drop = (event: DragEvent): void => {
				event.preventDefault();
				setDragging(false);
				choose(event.dataTransfer?.files[0]);
			};

			element.addEventListener("dragover", over);
			element.addEventListener("dragleave", leave);
			element.addEventListener("drop", drop);

			return () => {
				element.removeEventListener("dragover", over);
				element.removeEventListener("dragleave", leave);
				element.removeEventListener("drop", drop);
			};
		},
		[choose],
	);

	function clear(): void {
		setFile(null);
		setType(null);
		setProblem(null);

		if (input.current !== null) {
			input.current.value = "";
		}
	}

	return (
		<section aria-label="Upload a document">
			<input
				ref={input}
				id={inputId}
				type="file"
				accept="application/pdf,.pdf"
				aria-label="PDF"
				className="sr-only"
				tabIndex={-1}
				onChange={(event) => {
					choose(event.currentTarget.files?.[0]);
				}}
			/>
			{file === null ? (
				<label
					htmlFor={inputId}
					ref={dropTarget}
					className={`group flex cursor-pointer items-center gap-4 border border-dashed px-5 transition-colors ${prominent ? "flex-col justify-center py-14 text-center" : "py-4"} ${dragging ? "border-highlight bg-highlight/5" : "border-input hover:border-ring/60 hover:bg-card/60"}`}
				>
					<span
						className={`bg-secondary text-muted-foreground group-hover:text-foreground grid shrink-0 place-items-center transition-colors ${prominent ? "size-11" : "size-9"}`}
					>
						<Upload className="size-4" />
					</span>
					<span className="grid gap-0.5">
						<span className="text-sm">
							{dragging ? "Drop to add this PDF" : "Drop a PDF here, or "}
							{dragging ? null : <span className="underline underline-offset-4">choose a file</span>}
						</span>
						<span className="text-muted-foreground text-xs">Invoice, lease or market report · PDF up to 10 MB</span>
					</span>
					{/* The hidden input is out of the tab order; this button is the keyboard's way in. */}
					<Button
						type="button"
						variant="outline"
						className={prominent ? "" : "ml-auto"}
						onClick={() => {
							input.current?.click();
						}}
					>
						Choose PDF
					</Button>
				</label>
			) : (
				<form
					className="bg-card grid gap-4 border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
					onSubmit={(event) => {
						event.preventDefault();

						if (type !== null) {
							mutation.mutate({ file, type });
						}
					}}
				>
					<div className="grid gap-4">
						<div className="flex min-w-0 items-center gap-3">
							<span className="bg-secondary grid size-9 shrink-0 place-items-center">
								<FileText className="size-4" />
							</span>
							<span className="grid min-w-0">
								<span className="truncate text-sm font-medium">{file.name}</span>
								<span className="text-muted-foreground text-xs tabular-nums">{fileSize(file.size)}</span>
							</span>
							<Button type="button" variant="ghost" size="icon-sm" aria-label="Remove file" onClick={clear}>
								<X />
							</Button>
						</div>
						<fieldset className="grid gap-2">
							<legend className="text-muted-foreground mb-2 text-xs">Document type</legend>
							<div className="flex flex-wrap gap-px">
								{DOCUMENT_TYPES.map((each) => (
									<label
										key={each.value}
										className="has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-ring bg-secondary hover:bg-accent cursor-pointer px-3 py-1.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
									>
										<input
											type="radio"
											name="type"
											value={each.value}
											checked={type === each.value}
											onChange={() => {
												setType(each.value);
											}}
											className="sr-only"
										/>
										{each.label}
									</label>
								))}
							</div>
						</fieldset>
					</div>
					<Button type="submit" size="lg" className="px-4" disabled={type === null || mutation.isPending}>
						{mutation.isPending ? "Uploading…" : "Upload and extract"}
					</Button>
				</form>
			)}
			{problem === null ? null : (
				<p role="alert" className="mt-2 text-xs text-red-300">
					{problem}
				</p>
			)}
		</section>
	);
}
