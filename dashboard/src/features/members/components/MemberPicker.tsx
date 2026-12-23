import { type MemberMatch } from "@testify/shared";
import { X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FieldGroup, MatchCount, Warning } from "@/components/form";
import { FIELD } from "@/components/form/fieldStyles";
import { Avatar, Button, DividedList } from "@/components/primitives";
import { useMemberSearch } from "@/features/warnings/useWarnings";
import { useDebounced } from "@/hooks/useDebounced";

export function MemberPicker({
	guildId,
	id,
	chosen,
	onChoose,
	disabled = false,
}: {
	guildId: string;
	id: string;
	chosen: MemberMatch | null;
	onChoose: (member: MemberMatch | null) => void;
	disabled?: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [query, setQuery] = useState("");
	const searched = useDebounced(query);
	const search = useMemberSearch(guildId, chosen === null ? searched : "");

	if (chosen !== null) {
		return (
			<FieldGroup label={t("warnings.findMember")} named={false}>
				<div className="flex items-center gap-3">
					<Avatar name={chosen.displayName} url={chosen.avatarUrl} size={32} seed={chosen.userId} />
					<p className="min-w-0 flex-1 truncate text-sm">
						<span className="font-medium">{chosen.displayName}</span>{" "}
						<span className="text-muted-foreground">@{chosen.username}</span>
					</p>
					<Button
						variant="ghost"
						disabled={disabled}
						onClick={() => {
							onChoose(null);
						}}
					>
						<X size={16} aria-hidden="true" /> {t("warnings.change")}
					</Button>
				</div>
			</FieldGroup>
		);
	}

	return (
		<Field label={t("warnings.findMember")} hint={t("warnings.findHint")} htmlFor={id}>
			<input
				id={id}
				className={FIELD}
				value={query}
				autoComplete="off"
				maxLength={32}
				disabled={disabled}
				onChange={(event) => {
					setQuery(event.target.value);
				}}
			/>
			<MatchCount query={searched} count={search.data?.length} />
			{searched.trim() !== "" &&
				(search.isPending ? (
					<p className="text-muted-foreground text-sm">{t("warnings.searching")}</p>
				) : search.isError ? (
					<Warning urgent>{t("warnings.searchFailed")}</Warning>
				) : search.data.length === 0 ? (
					<p className="text-muted-foreground text-sm">{t("warnings.noMatches")}</p>
				) : (
					<DividedList>
						{search.data.map((match) => (
							<li key={match.userId}>
								<button
									type="button"
									className="hover:bg-muted flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors duration-150"
									onClick={() => {
										setQuery("");
										onChoose(match);
									}}
								>
									<Avatar name={match.displayName} url={match.avatarUrl} size={24} seed={match.userId} />
									<span className="truncate font-medium">{match.displayName}</span>
									<span className="text-muted-foreground truncate">@{match.username}</span>
								</button>
							</li>
						))}
					</DividedList>
				))}
		</Field>
	);
}
