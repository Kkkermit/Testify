/** A bordered dot, never the name's colour, which could be invisible on this background. */
export function RoleSwatch({ name, colour }: { name: string; colour: string | null }): React.JSX.Element {
	return (
		<span className="flex min-w-0 items-center gap-2">
			<span
				aria-hidden="true"
				className="border-input forced-color-adjust-none size-2.5 shrink-0 rounded-full border"
				style={colour === null ? undefined : { backgroundColor: colour }}
			/>
			<span className="min-w-0 wrap-break-word">{name}</span>
		</span>
	);
}
