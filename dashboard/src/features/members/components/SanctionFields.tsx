import { MEMBER_TIMEOUT_MINUTES, WARN_LIMITS, WARNING_LIMITS } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { FIELD, Field, SELECT } from "@/components/form";
import { durationText } from "@/features/cases/cases.utils";
import { cn } from "@/lib/cn";

export type TimeoutMinutes = (typeof MEMBER_TIMEOUT_MINUTES)[number];

const DELETE_DAYS = Array.from({ length: WARN_LIMITS.maxDeleteDays + 1 }, (_, days) => days);

interface FieldProps<Value> {
	id: string;
	value: Value;
	onChange: (value: Value) => void;
}

export function ReasonField({ id, value, onChange }: FieldProps<string>): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Field label={t("members.sanctionReason")} htmlFor={id}>
			<input
				id={id}
				className={FIELD}
				value={value}
				maxLength={WARNING_LIMITS.maxReason}
				onChange={(event) => {
					onChange(event.target.value);
				}}
			/>
		</Field>
	);
}

export function TimeoutLengthField({ id, value, onChange }: FieldProps<TimeoutMinutes>): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Field label={t("members.timeoutLength")} htmlFor={id}>
			<select
				id={id}
				className={cn(SELECT, "max-w-64")}
				value={value}
				onChange={(event) => {
					const chosen = MEMBER_TIMEOUT_MINUTES.find((entry) => entry === Number(event.target.value));
					if (chosen !== undefined) onChange(chosen);
				}}
			>
				{MEMBER_TIMEOUT_MINUTES.map((entry) => (
					<option key={entry} value={entry}>
						{durationText(entry * 60_000)}
					</option>
				))}
			</select>
		</Field>
	);
}

export function DeleteDaysField({ id, value, onChange }: FieldProps<number>): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Field label={t("members.deleteDays")} hint={t("members.deleteDaysHint")} htmlFor={id}>
			<select
				id={id}
				className={cn(SELECT, "max-w-64")}
				value={value}
				onChange={(event) => {
					onChange(Number(event.target.value));
				}}
			>
				{DELETE_DAYS.map((days) => (
					<option key={days} value={days}>
						{days === 0 ? t("members.deleteNone") : t("members.deleteDaysOption", { count: days })}
					</option>
				))}
			</select>
		</Field>
	);
}
