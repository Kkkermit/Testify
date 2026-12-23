import { type MemberMatch, WARNING_LIMITS, warningProblem } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, Refusal, RowActions, SettingRows } from "@/components/form";
import { FIELD } from "@/components/form/fieldStyles";
import { Button } from "@/components/primitives";
import { MemberPicker } from "@/features/members/components/MemberPicker";
import { useAddWarning } from "@/features/warnings/useWarnings";
import { outcomeText } from "@/features/warnings/warnings.utils";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { problemText } from "@/lib/problemText";
import { sanitiseInput } from "@/lib/sanitise";

export function WarnMemberCard({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const [chosen, setChosen] = useState<MemberMatch | null>(null);
	const [reason, setReason] = useState("");
	const [result, setResult] = useState<string | null>(null);
	const box = useFocusAcross(chosen, { onTouch: false });

	const add = useAddWarning(guildId);
	const problem = problemText(warningProblem(reason), t);

	return (
		<SettingRows ref={box} title={t("warnings.warnTitle")} description={t("warnings.warnBody")}>
			<MemberPicker
				guildId={guildId}
				id="warn-find"
				chosen={chosen}
				onChoose={(member) => {
					setChosen(member);
					if (member !== null) setResult(null);
				}}
			/>

			<Field label={t("warnings.reason")} htmlFor="warn-reason-new">
				<input
					id="warn-reason-new"
					className={FIELD}
					value={reason}
					maxLength={WARNING_LIMITS.maxReason}
					placeholder={t("members.reasonPlaceholder")}
					onChange={(event) => {
						setReason(event.target.value);
					}}
				/>
			</Field>

			<Refusal error={add.error} />

			<RowActions>
				<Button
					disabled={chosen === null || problem !== null || add.isPending}
					onClick={() => {
						if (chosen === null) return;
						add.mutate(
							{ userId: chosen.userId, reason: sanitiseInput(reason) },
							{
								onSuccess: (added) => {
									setResult(`${chosen.displayName}: ${outcomeText(added.outcome, t)}`);
									setReason("");
									setChosen(null);
								},
							},
						);
					}}
				>
					{t("warnings.warnAction")}
				</Button>
				<p role="status" className="text-sm">
					{result}
				</p>
			</RowActions>
		</SettingRows>
	);
}
