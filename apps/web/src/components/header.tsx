import { Link } from "@tanstack/react-router";

import UserMenu from "./user-menu";

export default function Header() {
	return (
		<header className="border-b">
			<div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-2">
				<Link to="/" className="font-medium tracking-tight">
					Paperless
				</Link>
				<UserMenu />
			</div>
		</header>
	);
}
