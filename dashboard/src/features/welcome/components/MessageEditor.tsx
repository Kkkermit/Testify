import { WELCOME_LIMITS, WELCOME_PLACEHOLDERS, type WelcomePlaceholder } from "@testify/shared";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Counter, Field, FIELD, fieldProblem, savesOnLeave, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { PlaceholderHelp } from "@/features/welcome/components/PlaceholderHelp";
import { insertToken } from "@/features/welcome/welcome.utils";
import { useAsksBeforeClosing } from "@/hooks/useAsksBeforeClosing";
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
	const box = useFocusAcross(dirty, { quietly: true });
	const tooLong = draft.length > max;
	const problem = tooLong ? t("welcome.tooLong") : markupWarning(draft);
	const savable = problem === null && draft.trim() !== "";
	useAsksBeforeClosing(dirty);

	function save(): void {
		if (!dirty || !savable) return;
		const message = sanitiseInput(draft);
		void onSave(message)?.catch(() => {
			onDraft(message);
		});
	}

	return (
		<Field label={label} htmlFor={id}>
			{/* The tokens, Save, Discard and Send me a test are part of the field, so moving to one of them is not leaving it. */}
			<div ref={box} className="contents" {...savesOnLeave(save)}>
				{/* Leaving saves the rest, so only what cannot be saved would be lost. */}
				<LeaveGuard when={dirty && problem !== null} />
				<textarea
					id={id}
					ref={textarea}
					rows={3}
					value={draft}
					disabled={disabled}
					{...fieldProblem(id, problem !== null)}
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

				{problem !== null && <Warning id={`${id}-problem`}>{problem}</Warning>}
				{dirty && !tooLong && (
					<div className="flex items-center gap-3">
						<Button onClick={save} disabled={!savable}>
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
