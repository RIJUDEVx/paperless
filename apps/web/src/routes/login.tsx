import { createFileRoute } from "@tanstack/react-router";

import SignInForm from "#/components/sign-in-form.tsx";

export const Route = createFileRoute("/login")({
	ssr: false,
	component: SignInForm,
});
