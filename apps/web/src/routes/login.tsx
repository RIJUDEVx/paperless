import { createFileRoute, redirect } from "@tanstack/react-router";

import SignInForm from "#/components/sign-in-form.tsx";
import { authClient } from "#/lib/auth-client.ts";

export const Route = createFileRoute("/login")({
	ssr: false,
	// A reviewer who is already signed in goes straight to their documents.
	beforeLoad: async () => {
		const { data } = await authClient.getSession();

		if (data !== null) {
			throw redirect({ to: "/" });
		}
	},
	component: SignInForm,
});
