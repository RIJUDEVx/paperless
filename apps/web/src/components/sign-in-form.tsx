import { Button } from "@paperless/ui/components/button";
import { Input } from "@paperless/ui/components/input";
import { Label } from "@paperless/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import * as v from "valibot";

import { authClient } from "#/lib/auth-client.ts";

import { Wordmark } from "./brand.tsx";

export default function SignInForm() {
	const navigate = useNavigate({
		from: "/",
	});

	const form = useForm({
		// The seeded demo reviewer (README); change both in production.
		defaultValues: {
			email: "reviewer@paperless.local",
			password: "paperless-review",
		},
		onSubmit: async ({ value }) => {
			await authClient.signIn.email(
				{
					email: value.email,
					password: value.password,
				},
				{
					onSuccess: () => {
						void navigate({
							to: "/",
						});
					},
					onError: (error) => {
						toast.error(error.error.message || error.error.statusText);
					},
				},
			);
		},
		validators: {
			onSubmit: v.object({
				email: v.pipe(v.string(), v.rfcEmail("Invalid email address")),
				password: v.pipe(v.string(), v.minLength(8, "Password must be at least 8 characters")),
			}),
		},
	});

	return (
		<main className="grid min-h-svh lg:grid-cols-2">
			<div className="flex flex-col px-6 py-8 sm:px-10">
				<Wordmark />
				<div className="mx-auto grid w-full max-w-sm flex-1 content-center gap-8 py-12">
					<div className="grid gap-2">
						<h1 className="text-2xl font-semibold tracking-tight">Sign in to review</h1>
						<p className="text-muted-foreground text-sm leading-relaxed">
							Check every extracted value against the sentence it came from.
						</p>
					</div>

					<p className="bg-card text-muted-foreground border px-3 py-2.5 text-xs leading-relaxed">
						Demo reviewer: <span className="text-foreground">reviewer@paperless.local</span> /{" "}
						<span className="text-foreground">paperless-review</span>. The form is filled in for you.
					</p>

					<form
						onSubmit={(e) => {
							e.preventDefault();
							e.stopPropagation();
							void form.handleSubmit();
						}}
						className="grid gap-5"
					>
						<form.Field name="email">
							{(field) => (
								<div className="grid gap-2">
									<Label htmlFor={field.name}>Email</Label>
									<Input
										id={field.name}
										name={field.name}
										type="email"
										autoComplete="username"
										className="h-9"
										value={field.state.value}
										onBlur={field.handleBlur}
										onChange={(e) => {
											field.handleChange(e.target.value);
										}}
									/>
									{field.state.meta.errors.map((error) => (
										<p key={error?.message} className="text-xs text-red-300">
											{error?.message}
										</p>
									))}
								</div>
							)}
						</form.Field>

						<form.Field name="password">
							{(field) => (
								<div className="grid gap-2">
									<Label htmlFor={field.name}>Password</Label>
									<Input
										id={field.name}
										name={field.name}
										type="password"
										autoComplete="current-password"
										className="h-9"
										value={field.state.value}
										onBlur={field.handleBlur}
										onChange={(e) => {
											field.handleChange(e.target.value);
										}}
									/>
									{field.state.meta.errors.map((error) => (
										<p key={error?.message} className="text-xs text-red-300">
											{error?.message}
										</p>
									))}
								</div>
							)}
						</form.Field>

						<form.Subscribe selector={(state) => ({ canSubmit: state.canSubmit, isSubmitting: state.isSubmitting })}>
							{({ canSubmit, isSubmitting }) => (
								<Button type="submit" size="lg" className="w-full" disabled={!canSubmit || isSubmitting}>
									{isSubmitting ? "Signing in…" : "Sign in"}
								</Button>
							)}
						</form.Subscribe>
					</form>
				</div>
			</div>
			<EvidencePreview />
		</main>
	);
}

// What the review screen does, drawn from the sample invoice rather than described.
function EvidencePreview() {
	return (
		<aside
			aria-hidden="true"
			className="bg-well relative hidden overflow-hidden border-l lg:grid lg:place-items-center"
		>
			<div className="grid w-full max-w-md gap-6 px-10">
				<div className="bg-white px-7 py-6 font-mono text-[0.6875rem] leading-5 text-zinc-800 shadow-[0_1px_2px_oklch(0_0_0/0.4),0_16px_40px_-12px_oklch(0_0_0/0.7)]">
					<p className="font-semibold">MERIDIAN OFFICE SUPPLIES LLC</p>
					<p className="text-zinc-500">482 Commerce Way, Suite 210</p>
					<p className="mt-3">INVOICE</p>
					<p className="mt-3">
						<span className="bg-highlight/70 -mx-1 px-1">Invoice Number: INV-2025-0847</span>
					</p>
					<p>Issue Date: 2025-09-14</p>
					<p>
						<span className="bg-highlight/70 -mx-1 px-1">Due Date: 2025-10-14</span>
					</p>
					<p className="mt-3 text-zinc-500">Total Due: $5,230.29</p>
				</div>
				<div className="bg-card grid gap-px border text-sm">
					<PreviewRow field="Invoice number" value="INV-2025-0847" status="approved" />
					<PreviewRow field="Due date" value="2025-10-14" status="pending" />
				</div>
				<p className="text-muted-foreground text-center text-sm leading-relaxed text-balance">
					Every value is kept only with a quote found in its own document. What can&apos;t be proven is shown as a gap,
					never guessed.
				</p>
			</div>
		</aside>
	);
}

function PreviewRow({ field, value, status }: { field: string; value: string; status: "approved" | "pending" }) {
	return (
		<div className="flex items-baseline justify-between gap-4 px-4 py-3">
			<span className="grid gap-0.5">
				<span className="text-muted-foreground text-xs">{field}</span>
				<span className="font-medium">{value}</span>
			</span>
			<span
				className={`inline-flex items-center gap-1.5 text-xs font-medium ${status === "approved" ? "text-emerald-200" : "text-sky-200"}`}
			>
				<span className={`size-1.5 ${status === "approved" ? "bg-emerald-400" : "bg-sky-400"}`} />
				{status}
			</span>
		</div>
	);
}
