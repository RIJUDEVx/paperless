import { Button } from "@paperless/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@paperless/ui/components/dropdown-menu";
import { Skeleton } from "@paperless/ui/components/skeleton";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, LogOut } from "lucide-react";

import { authClient } from "#/lib/auth-client.ts";

function initials(name: string): string {
	return name
		.split(/\s+/u)
		.slice(0, 2)
		.map((word) => word.charAt(0).toUpperCase())
		.join("");
}

export default function UserMenu() {
	const navigate = useNavigate();
	const { data: session, isPending } = authClient.useSession();

	if (isPending) {
		return <Skeleton className="h-8 w-32" />;
	}

	if (!session) {
		return null;
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger render={<Button variant="ghost" className="gap-2 pr-1.5 pl-1" />}>
				<span className="bg-secondary text-secondary-foreground grid size-6 place-items-center text-xs font-semibold">
					{initials(session.user.name)}
				</span>
				<span className="hidden text-sm font-normal sm:inline">{session.user.name}</span>
				<ChevronDown className="text-muted-foreground" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-56">
				<DropdownMenuGroup>
					<DropdownMenuLabel className="grid gap-0.5 py-2">
						<span className="text-foreground text-sm font-medium">{session.user.name}</span>
						<span className="text-muted-foreground text-xs font-normal">{session.user.email}</span>
					</DropdownMenuLabel>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuItem
						onClick={() => {
							void authClient.signOut({
								fetchOptions: {
									onSuccess: () => {
										void navigate({ to: "/login" });
									},
								},
							});
						}}
					>
						<LogOut />
						Sign out
					</DropdownMenuItem>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
