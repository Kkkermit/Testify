import { X } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { FIELD, LABEL, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { idFromLookup } from "@/features/owner/usage/runs.utils";
import { cn } from "@/lib/cn";

/** No name and no action on the form: the id is never submitted anywhere, so it can never land in an address. */
export function PersonLookup({ onPick }: { onPick: (userId: string) => void }): React.JSX.Element {
	const { t } = useTranslation();
	const id = useId();
	const [text, setText] = useState("");
	const [wrong, setWrong] = useState(false);

	return (
		<form
			className="flex min-w-0 flex-col gap-1"
			onSubmit={(event) => {
				event.preventDefault();
				const userId = idFromLookup(text);
				setWrong(userId === null);
				if (userId === null) return;
				setText("");
				onPick(userId);
			}}
		>
			<label htmlFor={id} className={LABEL}>
				{t("owner.audit.person")}
			</label>
			<div className="flex gap-2">
				<input
					id={id}
					className={cn(FIELD, "min-w-0 flex-1 font-mono")}
					inputMode="numeric"
					autoComplete="off"
					placeholder={t("owner.audit.personPlaceholder")}
					value={text}
					onChange={(event) => {
						setText(event.target.value);
						setWrong(false);
					}}
				/>
				<Button type="submit" variant="secondary">
					{t("owner.audit.lookUp")}
				</Button>
			</div>
			{wrong && <Warning urgent>{t("owner.audit.notAnId")}</Warning>}
		</form>
	);
}

/** What a list is narrowed to, each with a button that widens it again. */
export function NarrowedBy({ by }: { by: { label: string; onClear: () => void }[] }): React.JSX.Element | null {
	const { t } = useTranslation();
	if (by.length === 0) return null;

	return (
		<ul className="flex flex-wrap gap-2" aria-label={t("owner.audit.narrowedBy")}>
			{by.map(({ label, onClear }) => (
				<li key={label} className="border-border rounded-chip flex items-center gap-1 border py-0.5 pr-1 pl-2 text-sm">
					<span className="min-w-0 font-mono wrap-anywhere">{label}</span>
					<Button
						variant="ghost"
						className="size-7 p-0"
						aria-label={t("owner.audit.clear", { what: label })}
						onClick={onClear}
					>
						<X size={14} aria-hidden="true" />
					</Button>
				</li>
			))}
		</ul>
	);
}
