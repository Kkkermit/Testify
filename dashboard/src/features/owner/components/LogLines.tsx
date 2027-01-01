import { type LogGroup, type LogLine } from "@testify/shared";
import { Bug, ChevronRight, CircleX, Dot, Info, type LucideIcon, OctagonX, TriangleAlert } from "lucide-react";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { type ErrorBlock, headline, prettyJson, readContext, splitTag } from "@/features/owner/logs.utils";
import { cn } from "@/lib/cn";
import { numericDateTime } from "@/lib/datetime";

/** Each level has a shape as well as a colour, and one that needs attention an edge down its whole line. */
const LEVELS: Record<string, { tone: string; edge?: string; Icon: LucideIcon }> = {
	fatal: { tone: "text-destructive-text", edge: "border-l-destructive-text", Icon: OctagonX },
	error: { tone: "text-destructive-text", edge: "border-l-destructive-text", Icon: CircleX },
	warn: { tone: "text-warning", edge: "border-l-warning", Icon: TriangleAlert },
	info: { tone: "text-hue-blue", Icon: Info },
	debug: { tone: "text-muted-foreground", Icon: Bug },
};
const PLAIN = { tone: "text-muted-foreground", Icon: Dot };

const PRE = "bg-muted rounded-field px-3 py-2 break-words whitespace-pre-wrap";
const LABEL = "text-muted-foreground font-sans text-xs font-medium";

export const LOG_SUMMARY = "hover:bg-muted/60 rounded-field cursor-pointer list-none marker:content-none";

type Context = ReturnType<typeof readContext>;

/** What a line inside an open group repeats from the row above it, and so leaves out. */
export interface SaidAbove {
	sentence: boolean;
	errors: boolean;
}

export function LogList({ children, label }: { children: ReactNode; label?: string }): React.JSX.Element {
	return (
		<ol aria-label={label} className="divide-border divide-y font-mono text-xs">
			{children}
		</ol>
	);
}

export function LogItem({ level, children }: { level: string; children: ReactNode }): React.JSX.Element {
	return <li className={cn("border-l-2 pl-2", LEVELS[level]?.edge ?? "border-l-transparent")}>{children}</li>;
}

export function LogLines({ lines }: { lines: LogLine[] }): React.JSX.Element {
	return (
		<LogList>
			{lines.map((line) => (
				<LogItem key={line.seq} level={line.level}>
					<SingleLine line={line} />
				</LogItem>
			))}
		</LogList>
	);
}

/** One line, which opens when it has a stack or a field too long to show in the list. */
export function SingleLine({ line, above }: { line: LogLine; above?: SaidAbove }): React.JSX.Element {
	const context = readContext(line.context);
	if (context.errors.length === 0 && Object.keys(context.folded).length === 0) {
		return <LogRow line={line} context={context} above={above} />;
	}

	return (
		<details>
			<summary className={LOG_SUMMARY}>
				<LogRow line={line} context={context} above={above} opens />
			</summary>
			<Detail context={context} />
		</details>
	);
}

export function LogRow({
	line,
	context,
	opens = false,
	group,
	above,
}: {
	line: LogLine;
	context: Context;
	opens?: boolean;
	/** The lines this one stands for, when it was said more than once. */
	group?: LogGroup;
	above?: SaidAbove | undefined;
}): React.JSX.Element {
	const { t } = useTranslation();
	const { tone, Icon } = LEVELS[line.level] ?? PLAIN;
	const { tag, said } = splitTag(line.message);

	return (
		<span className="flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:gap-3">
			{/* The date and the level share a line on a phone, so the message gets the whole width under them. */}
			<span className="flex shrink-0 items-center gap-3">
				<span className="text-muted-foreground flex items-center gap-1 whitespace-nowrap tabular-nums">
					<ChevronRight
						size={12}
						aria-hidden="true"
						className={cn(
							"transition-transform duration-150 [details[open]>summary_&]:rotate-90",
							!opens && "invisible",
						)}
					/>
					{numericDateTime(line.at)}
				</span>
				<span className={cn("flex items-center gap-1 font-bold uppercase sm:min-w-16", tone)}>
					{above === undefined && (
						<>
							<Icon size={13} aria-hidden="true" />
							{line.level}
						</>
					)}
				</span>
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-1 break-words max-sm:pl-4">
				{above?.sentence !== true && (
					<span>
						{tag !== null && <b className={line.level === "info" ? "text-accent" : tone}>{tag} </b>}
						{said}
					</span>
				)}
				{above?.errors !== true &&
					context.errors.map((error) => (
						<span key={error.key} className="text-destructive-text">
							{headline(error)}
						</span>
					))}
				{group !== undefined && (
					<span className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 font-sans">
						<b className="bg-muted text-foreground rounded-chip px-1.5 font-medium">
							{t("owner.logsTimes", { count: group.count })}
						</b>
						<span>
							{t("owner.logsSeen", { first: numericDateTime(group.firstAt), last: numericDateTime(line.at) })}
						</span>
					</span>
				)}
				{context.fields.length > 0 && (
					<span
						className={cn(
							"flex flex-wrap gap-x-4 gap-y-1",
							// Open, the same fields head the list right under it.
							group !== undefined && "[details[open]>summary_&]:hidden",
						)}
					>
						{group !== undefined && <span className="text-muted-foreground font-sans">{t("owner.logsLatest")}</span>}
						{context.fields.map(({ key, text }) => (
							<span key={key} className="min-w-0 wrap-anywhere">
								<span className="text-muted-foreground">{key}</span> {text}
							</span>
						))}
					</span>
				)}
			</span>
		</span>
	);
}

function Detail({ context: { errors, folded } }: { context: Context }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<div className="flex flex-col gap-3 pt-1 pb-3 sm:pl-4">
			{errors.map((error) => (
				<ErrorDetail key={error.key} error={error} />
			))}
			{Object.keys(folded).length > 0 && (
				<section className="flex flex-col gap-1">
					<p className={LABEL}>{t("owner.logContext")}</p>
					<pre className={PRE}>{prettyJson(folded)}</pre>
				</section>
			)}
		</div>
	);
}

function ErrorDetail({ error, causedBy = false }: { error: ErrorBlock; causedBy?: boolean }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<section className="flex flex-col gap-1">
			<p className={LABEL}>{causedBy ? t("owner.logCause") : t("owner.logError", { key: error.key })}</p>
			<pre className={PRE}>{error.stack}</pre>
			{Object.keys(error.fields).length > 0 && <pre className={PRE}>{prettyJson(error.fields)}</pre>}
			{error.cause !== null && <ErrorDetail error={error.cause} causedBy />}
		</section>
	);
}
