import { type MemberDetail, warningProblem } from "@testify/shared";
import { Timer } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmField, RowActions, SettingRows, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { ReasonField, TimeoutLengthField, type TimeoutMinutes } from "@/features/members/components/SanctionFields";
import { clearConfirmed } from "@/features/members/memberDetail.utils";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { dateAndTime } from "@/lib/datetime";
import { problemText } from "@/lib/problemText";
import { sanitiseInput } from "@/lib/sanitise";

export function TimeoutCard({
	detail,
	busy,
	onTimeout,
	onLift,
}: {
	detail: MemberDetail;
	busy: boolean;
	onTimeout: (minutes: TimeoutMinutes, reason: string, confirm: string, done: () => void) => void;
	onLift: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [minutes, setMinutes] = useState<TimeoutMinutes>(60);
	const [reason, setReason] = useState("");
	const [typed, setTyped] = useState("");
	const box = useFocusAcross(open);

	const problem = problemText(warningProblem(reason), t);
	const ready = problem === null && clearConfirmed(typed, detail) && !busy;

	function close(): void {
		setOpen(false);
		setReason("");
		setTyped("");
		setMinutes(60);
	}

	return (
		<SettingRows
			ref={box}
			title={t("members.timeoutTitle")}
			description={
				detail.timedOutUntil === null ? (
					t("members.timeoutBody")
				) : (
					<>
						{t("members.timedOutUntil")}{" "}
						<time dateTime={detail.timedOutUntil}>{dateAndTime(detail.timedOutUntil)}</time>
					</>
				)
			}
		>
			{detail.timedOutUntil !== null ? (
				<RowActions>
					<Button variant="secondary" disabled={busy} onClick={onLift}>
						{t("members.liftTimeout")}
					</Button>
				</RowActions>
			) : !open ? (
				<RowActions>
					<Button
						variant="secondary"
						disabled={busy}
						onClick={() => {
							setOpen(true);
						}}
					>
						<Timer size={16} aria-hidden="true" /> {t("members.timeOut")}
					</Button>
				</RowActions>
			) : (
				<>
					<TimeoutLengthField id="timeout-length" value={minutes} onChange={setMinutes} />

					<ReasonField id="timeout-reason" value={reason} onChange={setReason} />

					<ConfirmField
						id="timeout-confirm"
						label={t("members.typeToConfirm", { name: detail.username })}
						hint={t("members.confirmHint")}
						value={typed}
						onChange={setTyped}
					/>

					<Warning>{t("members.timeoutWarning")}</Warning>

					<RowActions>
						<Button
							variant="destructive"
							disabled={!ready}
							onClick={() => {
								onTimeout(minutes, sanitiseInput(reason), typed, close);
							}}
						>
							{t("members.timeoutConfirm")}
						</Button>
						<Button variant="ghost" onClick={close}>
							{t("common.cancel")}
						</Button>
					</RowActions>
				</>
			)}
		</SettingRows>
	);
}
