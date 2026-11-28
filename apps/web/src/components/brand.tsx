// The mark: a page whose middle line is highlighted, as evidence is on the review screen.
export function BrandMark({ className = "size-5" }: { className?: string }) {
	return (
		<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
			<path d="M4.5 2.5h7.5l3.5 3.5v11.5h-11z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
			<path d="M12 2.5V6h3.5" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
			<path d="M7 8.5h6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.5" />
			<rect x="6.25" y="10.5" width="7.5" height="2.5" fill="var(--highlight)" />
			<path d="M7 15h4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.5" />
		</svg>
	);
}

export function Wordmark() {
	return (
		<span className="flex items-center gap-2 text-sm font-semibold tracking-tight">
			<BrandMark />
			Paperless
		</span>
	);
}
