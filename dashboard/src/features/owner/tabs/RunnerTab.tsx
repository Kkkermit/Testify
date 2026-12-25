import { type CommandOptionSummary } from "@testify/shared";
import { Play, Terminal } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { FIELD, Field, Refusal, SELECT } from "@/components/form";
import { Button, Card, CARD_HEADING, EmptyState, Skeleton } from "@/components/primitives";
import { RunOutputs } from "@/features/owner/components/RunOutputs";
import { buildArgs, canRun, controlFor, needsSubcommand, optionsShown } from "@/features/owner/runner.utils";
import { useRunCommand, useRunnable } from "@/features/owner/useRunner";
import { cn } from "@/lib/cn";

export function RunnerTab(): React.JSX.Element {
	const { t } = useTranslation();
	const catalogue = useRunnable();
	const run = useRunCommand();

	const [name, setName] = useState("");
	const [subcommand, setSubcommand] = useState<string | null>(null);
	const [guildId, setGuildId] = useState("");
	const [values, setValues] = useState<Record<string, string>>({});

	if (catalogue.isPending) return <Skeleton className="h-64 w-full" />;
	if (catalogue.isLoadingError)
		return <ErrorState as="h2" error={catalogue.error} onRetry={() => void catalogue.refetch()} />;

	const commands = catalogue.data.commands;
	const command = commands.find((candidate) => candidate.name === name);
	const options = optionsShown(command, subcommand);
	const server = command?.guildOnly === true ? guildId : null;

	function choose(next: string): void {
		setName(next);
		setSubcommand(null);
		setValues({});
		run.reset();
	}

	return (
		<div className="flex flex-col gap-4">
			<Card className="flex flex-col gap-4">
				<div>
					<h2 className={CARD_HEADING}>{t("owner.runCommand")}</h2>
					<p className="text-muted-foreground text-sm">{t("owner.runnerBody")}</p>
				</div>

				<div className="grid gap-4 sm:grid-cols-2">
					<Field htmlFor="runner-command" label={t("owner.command")}>
						<select
							id="runner-command"
							value={name}
							onChange={(event) => {
								choose(event.target.value);
							}}
							className={SELECT}
						>
							<option value="">{t("owner.pickOne")}</option>
							{commands.map((candidate) => (
								<option key={candidate.name} value={candidate.name}>
									/{candidate.name}
								</option>
							))}
						</select>
					</Field>

					{needsSubcommand(command) && (
						<Field htmlFor="runner-subcommand" label={t("owner.part")}>
							<select
								id="runner-subcommand"
								value={subcommand ?? ""}
								onChange={(event) => {
									setSubcommand(event.target.value === "" ? null : event.target.value);
									setValues({});
								}}
								className={SELECT}
							>
								<option value="">{t("owner.pickOne")}</option>
								{(command?.subcommands ?? []).map((part) => (
									<option key={part.name} value={part.name}>
										{part.name}
									</option>
								))}
							</select>
						</Field>
					)}
				</div>

				{command !== undefined && <p className="text-muted-foreground text-sm">{command.description}</p>}

				{server !== null && (
					<Field htmlFor="runner-guild" label={t("owner.serverId")}>
						<input
							id="runner-guild"
							value={server}
							inputMode="numeric"
							autoComplete="off"
							placeholder="900000000000000000"
							onChange={(event) => {
								setGuildId(event.target.value.trim());
							}}
							className={cn(FIELD, "font-mono")}
						/>
					</Field>
				)}

				{options.length > 0 && (
					<div className="grid gap-4 sm:grid-cols-2">
						{options.map((option) => (
							<OptionField
								key={option.name}
								option={option}
								value={values[option.name] ?? ""}
								onChange={(next) => {
									setValues((current) => ({ ...current, [option.name]: next }));
								}}
							/>
						))}
					</div>
				)}

				<div>
					<Button
						disabled={!canRun(command, subcommand, values) || server === "" || run.isPending}
						onClick={() => {
							run.mutate({
								name,
								subcommand,
								guildId: server,
								args: buildArgs(options, values),
							});
						}}
					>
						<Play size={15} aria-hidden="true" />
						{t("owner.runIt")}
					</Button>
				</div>

				<Refusal error={run.error} fallback="common.couldNotRun" />
			</Card>

			<div aria-live="polite">
				{run.data === undefined ? (
					<Card>
						<EmptyState
							icon={<Terminal size={20} aria-hidden="true" />}
							title={t("owner.nothingRun")}
							body={t("owner.nothingRunBody")}
						/>
					</Card>
				) : (
					<RunOutputs result={run.data} />
				)}
			</div>
		</div>
	);
}

function OptionField({
	option,
	value,
	onChange,
}: {
	option: CommandOptionSummary;
	value: string;
	onChange: (next: string) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const id = `runner-arg-${option.name}`;
	const label = option.required ? option.name : t("owner.optionalOption", { name: option.name });
	const kind = controlFor(option);

	return (
		<Field htmlFor={id} label={label} hint={option.description}>
			{kind === "choice" && (
				<select
					id={id}
					value={value}
					onChange={(event) => {
						onChange(event.target.value);
					}}
					className={SELECT}
				>
					<option value="">{t("owner.pickOne")}</option>
					{option.choices.map((choice) => (
						<option key={String(choice.value)} value={String(choice.value)}>
							{choice.name}
						</option>
					))}
				</select>
			)}

			{kind === "boolean" && (
				<select
					id={id}
					value={value}
					onChange={(event) => {
						onChange(event.target.value);
					}}
					className={SELECT}
				>
					<option value="">{t("owner.notSet")}</option>
					<option value="true">{t("common.yes")}</option>
					<option value="false">{t("owner.no")}</option>
				</select>
			)}

			{kind === "number" && (
				<input
					id={id}
					type="number"
					value={value}
					{...(option.min === null ? {} : { min: option.min })}
					{...(option.max === null ? {} : { max: option.max })}
					onChange={(event) => {
						onChange(event.target.value);
					}}
					className={FIELD}
				/>
			)}

			{(kind === "text" || kind === "id") && (
				<input
					id={id}
					value={value}
					autoComplete="off"
					{...(kind === "id" ? { inputMode: "numeric" as const, placeholder: t("owner.idPlaceholder") } : {})}
					onChange={(event) => {
						onChange(event.target.value);
					}}
					className={cn(FIELD, kind === "id" && "font-mono")}
				/>
			)}
		</Field>
	);
}
