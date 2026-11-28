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
	// The one page a search engine may index: it describes the product and holds no data.
	head: () => ({
		meta: [
			{ title: "Sign in · Paperless" },
			{
				name: "description",
				content: "Sign in to review values extracted from your PDFs, each beside the passage it came from.",
			},
		],
	}),
	component: SignInForm,
});
