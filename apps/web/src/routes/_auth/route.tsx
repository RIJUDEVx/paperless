import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import ConnectionBanner from "#/components/connection-banner.tsx";
import { authClient } from "#/lib/auth-client.ts";

// Signed-in pages render in the browser only: they read the session through the
// /api proxy and hold the live stream open.
export const Route = createFileRoute("/_auth")({
	ssr: false,
	beforeLoad: async () => {
		const { data } = await authClient.getSession();

		if (data === null) {
			throw redirect({ to: "/login" });
		}

		return { session: data };
	},
	component: AuthLayout,
});

function AuthLayout() {
	return (
		<>
			<ConnectionBanner />
			<Outlet />
		</>
	);
}
