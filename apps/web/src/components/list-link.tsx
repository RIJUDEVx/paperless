import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { lastListSearch } from "#/lib/list-search.ts";

// A link to the document list that reopens it with the filter and sort the reviewer left
// it with. The view is read when clicked, since it can change after this link rendered.
export default function ListLink({
	className,
	children,
	label,
}: {
	className?: string;
	children: ReactNode;
	label?: string;
}) {
	const navigate = useNavigate();

	return (
		<Link
			to="/"
			search={lastListSearch()}
			aria-label={label}
			className={className}
			activeOptions={{ includeSearch: false }}
			onClick={(event) => {
				event.preventDefault();
				void navigate({ to: "/", search: lastListSearch() });
			}}
		>
			{children}
		</Link>
	);
}
