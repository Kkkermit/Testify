import { type CommandAvailability, type CommandSummary } from "@testify/shared";
import { ChevronRight, Lock, Shield } from "lucide-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge, Card, DividedList, Tooltip } from "@/components/primitives";
import { featureLook } from "@/config/features";
import { CommandSwitch } from "@/features/commands/components/CommandSwitch";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { cn } from "@/lib/cn";

/** Memoised, because each key pressed in the search draws the page, and the list is ninety of these. */
export const CommandCard = memo(function CommandCard({
	command,
	prefix,
	path,
	availability,
	onToggle,
}: {
	command: CommandSummary;
	prefix: string;
	/** The page that sets it up, for a command that has one. */
	path: string | null;
	availability?: CommandAvailability;
	onToggle?: (name: string) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const { icon: Icon, tint } = featureLook(command.category);

	const off = availability === "off-here" || availability === "off-everywhere";

	return (
		<Card padding="compact" className={cn("flex flex-col gap-3", off && "border-dashed")}>
			<div className="flex flex-wrap items-start gap-3">
				<span className={cn("rounded-card bg-muted mt-0.5 shrink-0 p-2", tint)} aria-hidden="true">
					<Icon size={18} />
				</span>

				<div className="min-w-0 grow basis-40">
					<div className="flex flex-wrap items-center gap-2">
						<code className="font-mono text-sm font-medium">/{command.name}</code>
						{command.aliases.map((alias) => (
							<Tooltip key={alias} label={t("commands.alsoAnswers", { alias: `${prefix}${alias}` })}>
								<code
									tabIndex={0}
									className="bg-muted text-muted-foreground rounded-chip px-2 py-0.5 font-mono text-xs"
								>
									{prefix}
									{alias}
								</code>
							</Tooltip>
						))}
						{command.ownerOnly && (
							<Badge tone="warning">
								<Lock size={11} aria-hidden="true" className="mr-1 inline" />
								{t("commands.owner")}
							</Badge>
						)}
						{command.nsfw && <Badge tone="warning">{t("commands.nsfw")}</Badge>}
					</div>

					<p lang="en" className="text-muted-foreground mt-1 text-sm">
						{command.description}
					</p>
				</div>

				<div className="ml-auto flex flex-wrap items-center justify-end gap-3 empty:hidden">
					{availability !== undefined && onToggle !== undefined && (
						<CommandSwitch name={command.name} availability={availability} onChange={() => onToggle(command.name)} />
					)}

					{path !== null && (
						<Link
							to={path}
							className="text-accent hover:bg-muted rounded-card group flex shrink-0 items-center gap-1 px-2 py-1 text-xs font-medium transition-colors duration-150"
						>
							{t("commands.configure")}
							<ChevronRight
								size={13}
								aria-hidden="true"
								className="transition-transform duration-200 ease-out group-hover:translate-x-0.5"
							/>
						</Link>
					)}
				</div>
			</div>

			{command.permissions.length > 0 && (
				<p className="text-muted-foreground flex items-center gap-2 text-xs">
					<Shield size={12} aria-hidden="true" className="shrink-0" />
					{t("commands.needs", {
						permissions: command.permissions.map((flag) => permissionLabel(flag, t)).join(t("common.listSeparator")),
					})}
				</p>
			)}

			{command.subcommands.length > 0 && (
				<DividedList>
					{command.subcommands.map((subcommand) => (
						<li key={subcommand.name} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3 py-2">
							<code className="font-mono text-xs">
								/{command.name} {subcommand.name}
							</code>
							<span lang="en" className="text-muted-foreground min-w-0 flex-1 text-xs">
								{subcommand.description}
							</span>
						</li>
					))}
				</DividedList>
			)}

			{command.options.length > 0 && (
				<ul className="flex flex-wrap gap-2">
					{command.options.map((option) => (
						<Tooltip key={option.name} label={`${option.description} (${option.type})`}>
							<li
								tabIndex={0}
								className={cn(
									"rounded-chip px-2 py-0.5 font-mono text-xs",
									option.required ? "bg-accent-wash text-accent" : "bg-muted text-muted-foreground",
								)}
							>
								{option.name}
								{option.required ? "" : "?"}
							</li>
						</Tooltip>
					))}
				</ul>
			)}
		</Card>
	);
});
