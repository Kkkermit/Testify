import { WELCOME_LIMITS, WELCOME_PLACEHOLDERS, type WelcomePlaceholder } from "@testify/shared";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Counter, Field, FIELD, fieldProblem, savesOnLeave, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { PlaceholderHelp } from "@/features/welcome/components/PlaceholderHelp";
import { insertToken } from "@/features/welcome/welcome.utils";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { cn } from "@/lib/cn";
import { markupWarning, sanitiseInput, textChanged } from "@/lib/sanitise";

export function MessageEditor({
	id,
	label,
	saveLabel,
	draft,
	saved,
	disabled,
	onDraft,
	onSave,
	max = WELCOME_LIMITS.maxMessage,
	tokens = WELCOME_PLACEHOLDERS,
	children,
}: {
	id: string;
	label: string;
	saveLabel: string;
	draft: string;
	saved: string;
	disabled: boolean;
	onDraft: (draft: string) => void;
	/** Return the write, and a refusal puts what was typed back over the rollback. */
	onSave: (message: string) => Promise<unknown> | undefined;
	max?: number;
	tokens?: readonly WelcomePlaceholder[];
	children?: ReactNode;
}): React.JSX.Element {
	const { t } = useTranslation();
	const textarea = useRef<HTMLTextAreaElement>(null);
	const dirty = textChanged(draft, saved);
	const box = useFocusAcross(dirty, { onTouch: false });
	const tooLong = draft.length > max;
	const warning = markupWarning(draft);

	function save(): void {
		if (!dirty || tooLong || draft.trim() === "") return;
		const message = sanitiseInput(draft);
		void onSave(message)?.catch(() => {
			onDraft(message);
		});
	}

	return (
		<Field label={label} htmlFor={id}>
			{/* The tokens, Save, Discard and Send me a test are part of the field, so moving to one of them is not leaving it. */}
			<div ref={box} className="contents" {...savesOnLeave(save)}>
				<textarea
					id={id}
					ref={textarea}
					rows={3}
					value={draft}
					disabled={disabled}
					{...fieldProblem(id, tooLong)}
					onChange={(event) => {
						onDraft(event.target.value);
					}}
					className={cn(FIELD, "resize-y font-mono")}
				/>
				{/* The counter is a status, not part of the field's name, so it sits after the control. */}
				<Counter used={draft.length} max={max} />

				<PlaceholderHelp
					disabled={disabled}
					tokens={tokens}
					onInsert={(token) => {
						onDraft(insertToken(draft, token, textarea.current?.selectionStart ?? null));
						textarea.current?.focus();
					}}
				/>

				{warning !== null && <Warning>{warning}</Warning>}
				{tooLong && <Warning id={`${id}-problem`}>{t("welcome.tooLong")}</Warning>}
				{dirty && !tooLong && (
					<div className="flex items-center gap-3">
						<Button onClick={save} disabled={draft.trim() === ""}>
							{saveLabel}
						</Button>
						<Button
							variant="ghost"
							onClick={() => {
								onDraft(saved);
							}}
						>
							{t("common.discard")}
						</Button>
					</div>
				)}
				{children}
			</div>
		</Field>
	);
}
