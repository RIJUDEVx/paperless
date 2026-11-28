import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Link, createRouter as createTanStackRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";

import Loader from "./components/loader";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

	return createTanStackRouter({
		routeTree,
		scrollRestoration: true,
		// One scroll position per page, not per history entry, so the list reopens where it
		// was however the reviewer comes back to it (Back, the breadcrumb, or the header).
		getScrollRestorationKey: (location) => location.pathname,
		defaultPreloadStaleTime: 0,
		context: { queryClient },
		defaultPendingComponent: () => <Loader />,
		defaultNotFoundComponent: () => (
			<main className="mx-auto grid min-h-[60svh] max-w-md content-center gap-3 px-6 text-center">
				<h1 className="text-lg font-semibold">Page not found</h1>
				<p className="text-muted-foreground text-sm">
					The link may be out of date, or the document was never uploaded.
				</p>
				<Link to="/" className="text-sm underline underline-offset-4">
					Back to documents
				</Link>
			</main>
		),
		Wrap: ({ children }: { children: ReactNode }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});
};

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
