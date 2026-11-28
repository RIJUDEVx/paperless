import { DotmSquare3 } from "@paperless/ui/dot-matrix-loader";

export default function Loader() {
	return (
		<div className="flex h-full items-center justify-center py-16">
			<DotmSquare3 size={28} dotSize={4} ariaLabel="Loading" />
		</div>
	);
}
