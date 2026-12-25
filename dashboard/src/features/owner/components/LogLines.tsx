import { type LogLine } from "@testify/shared";
import {
	Bug,
	ChevronRight,
	CircleX,
	Dot,
	Info,
	type LucideIcon,
	OctagonX,
	ScrollText,
	TriangleAlert,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/primitives";
import { type ErrorBlock, prettyJson, readContext, splitTag } from "@/features/owner/logs.utils";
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

type Context = ReturnType<typeof readContext>;

export function LogLines({ lines, past }: { lines: LogLine[]; past: boolean }): React.JSX.Element {
	const { t } = useTranslation();
	if (lines.length === 0) {
		return (
			<EmptyState
				icon={<ScrollText size={20} />}
				title={t("owner.nothingLogged")}
				body={past ? t("owner.nothingLoggedPast") : t("owner.nothingLoggedBody")}
			/>
		);
	}

	return (
		<ol className="divide-border divide-y font-mono text-xs">
			{lines.map((line, index) => {
				const context = readContext(line.context);
				const opens = context.errors.length > 0 || Object.keys(context.folded).length > 0;

				return (
					<li
						key={`${line.at}-${String(index)}`}
						className={cn("border-l-2 pl-2", LEVELS[line.level]?.edge ?? "border-l-transparent")}
					>
						{opens ? (
							<details className="group">
								<summary className="hover:bg-muted/60 rounded-field cursor-pointer list-none marker:content-none">
									<Row line={line} context={context} opens />
								</summary>
								<Detail context={context} />
							</details>
						) : (
							<Row line={line} context={context} />
						)}
					</li>
				);
			})}
		</ol>
	);
}

function Row({ line, context, opens = false }: { line: LogLine; context: Context; opens?: boolean }) {
	const { tone, Icon } = LEVELS[line.level] ?? PLAIN;
	const { tag, said } = splitTag(line.message);

	return (
		<span className="flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:gap-3">
			{/* The date and the level share a line on a phone, so the message gets the whole width under them. */}
			<span className="flex shrink-0 items-center gap-3">
				<span className="text-muted-foreground flex items-center gap-1 tabular-nums">
					<ChevronRight
						size={12}
						aria-hidden="true"
						className={cn("transition-transform duration-150 group-open:rotate-90", !opens && "invisible")}
					/>
					{numericDateTime(line.at)}
				</span>
				<span className={cn("flex min-w-16 items-center gap-1.5 font-bold uppercase", tone)}>
					<Icon size={13} aria-hidden="true" />
					{line.level}
				</span>
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-1 break-words max-sm:pl-4">
				<span>
					{tag !== null && <b className={line.level === "info" ? "text-accent" : tone}>{tag} </b>}
					{said}
				</span>
				{context.errors.map((error) => (
					<span key={error.key} className="text-destructive-text">
						{error.stack.split("\n", 1)[0]}
					</span>
				))}
				{context.fields.length > 0 && (
					<span className="flex flex-wrap gap-x-4 gap-y-0.5">
						{context.fields.map(({ key, text }) => (
							<span key={key} className="min-w-0 break-all">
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
		<div className="flex flex-col gap-3 pb-3 sm:pl-5">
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
