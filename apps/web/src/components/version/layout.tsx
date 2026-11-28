import type { ReactNode } from "react";

// The review screen's two columns: the values, and the version's PDF beside them.
export default function ReviewLayout({ children, viewer }: { children: ReactNode; viewer: ReactNode }) {
	return (
		<main className="grid min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
			<div className="grid min-w-0 content-start gap-6 pt-6 pb-16">{children}</div>
			<aside className="border-l max-lg:hidden lg:sticky lg:top-12 lg:h-[calc(100svh-3rem)]">{viewer}</aside>
		</main>
	);
}
