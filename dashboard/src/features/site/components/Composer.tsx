import { type BotFeature, commandIsOff } from "@testify/shared";
import { Hash, Pause, Play, PlusCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Tooltip } from "@/components/primitives";
import {
	type ComposerFrame,
	type ComposerScene,
	finishedFrame,
	framesFor,
	type PaletteCommand,
	prefixLine,
} from "@/features/site/composer.utils";
import { SCENES } from "@/features/site/landing.content";
import { useDocumentVisible } from "@/hooks/useDocumentVisible";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/lib/cn";

export function Composer({
	palette,
	featuresOff,
	prefix,
}: {
	palette: readonly PaletteCommand[];
	featuresOff: ReadonlySet<BotFeature>;
	prefix: string;
}): React.JSX.Element | null {
	const { t } = useTranslation();
	const reduced = usePrefersReducedMotion();
	const visible = useDocumentVisible();
	const [paused, setPaused] = useState(false);
	const scenes = useMemo<ComposerScene[]>(
		() =>
			SCENES.filter((scene) => {
				const [command = "", subcommand] = scene.command.split(" ");
				return !commandIsOff(featuresOff, command, subcommand);
			}).map((scene) => ({
				...scene,
				options: scene.options.map((option) => ({
					name: option.name,
					value: "valueKey" in option ? t(option.valueKey) : option.value,
				})),
			})),
		[t, featuresOff],
	);
	const [position, setPosition] = useState({ scene: 0, frame: 0 });
	const scene = scenes[position.scene % scenes.length] ?? scenes[0];
	const frames = useMemo(() => (scene === undefined ? [] : framesFor(scene, palette)), [scene, palette]);
	const current = frames[position.frame];

	useEffect(() => {
		if (reduced || paused || !visible || current === undefined) return;

		const timer = setTimeout(() => {
			setPosition(({ scene: at, frame }) =>
				frame + 1 < frames.length ? { scene: at, frame: frame + 1 } : { scene: (at + 1) % scenes.length, frame: 0 },
			);
		}, current.delayMs);
		return () => {
			clearTimeout(timer);
		};
	}, [reduced, paused, visible, current, frames.length, scenes.length]);

	if (scene === undefined) return null;
	const frame = reduced || current === undefined ? finishedFrame(scene) : current;
	const toggle = paused ? t("landing.composer.play") : t("landing.composer.pause");

	return (
		<figure className="relative flex flex-col gap-3">
			{/* The moving box is for the eye; what it types is said once, in words, below it. */}
			<div aria-hidden="true" className="bg-card border-border rounded-card overflow-hidden border">
				<div className="text-muted-foreground border-border flex items-center gap-2 border-b px-4 py-2.5 text-sm">
					<Hash size={15} />
					<span className="text-foreground font-medium">{t("landing.composer.channel")}</span>
				</div>

				<div className="relative flex h-64 flex-col justify-end gap-3 p-4">
					<History />
					{frame.menu.length > 0 && <Menu commands={frame.menu} typed={frame.typing ?? ""} />}
					<Line frame={frame} command={scene.command} still={paused} />
				</div>
			</div>

			{!reduced && (
				<Tooltip label={toggle}>
					<Button
						variant="ghost"
						aria-label={toggle}
						className="absolute top-1 right-1 size-9 min-h-0 p-0"
						onClick={() => {
							setPaused(!paused);
						}}
					>
						{paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
					</Button>
				</Tooltip>
			)}

			<figcaption className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
				<span className="sr-only">{t("landing.composer.example", { command: slashLine(scene) })}</span>
				{t("landing.composer.twin")}
				{/* Every scene's line shares one cell, so the page below keeps still as they take turns. */}
				<span className="grid min-w-0 justify-items-start">
					{scenes.map((entry) => (
						<code
							key={entry.command}
							className={cn(
								"bg-muted text-foreground rounded-chip col-start-1 row-start-1 px-1.5 py-0.5 font-mono text-[0.8125rem]",
								entry !== scene && "invisible",
							)}
						>
							{prefixLine(entry, prefix)}
						</code>
					))}
				</span>
			</figcaption>
		</figure>
	);
}

function slashLine(scene: ComposerScene): string {
	return [`/${scene.command}`, ...scene.options.map((option) => `${option.name}: ${option.value}`)].join(" ");
}

function History(): React.JSX.Element {
	return (
		<div className="flex flex-1 flex-col justify-end gap-4 overflow-hidden opacity-60">
			{[
				["w-16", "w-48"],
				["w-24", "w-56"],
				["w-20", "w-40"],
			].map(([name, text]) => (
				<div key={name} className="flex items-start gap-3">
					<span className="bg-muted size-8 shrink-0 rounded-full" />
					<span className="flex flex-col gap-2 pt-1">
						<span className={cn("bg-muted rounded-chip h-2.5", name)} />
						<span className={cn("bg-muted/70 rounded-chip h-2.5", text)} />
					</span>
				</div>
			))}
		</div>
	);
}

function Menu({ commands, typed }: { commands: readonly PaletteCommand[]; typed: string }): React.JSX.Element {
	return (
		<ul className="bg-popover border-border rounded-field absolute inset-x-4 bottom-[4.5rem] flex flex-col overflow-hidden border py-1 text-sm">
			{commands.map((command, index) => (
				<li
					key={command.name}
					className={cn("flex min-w-0 items-baseline gap-3 px-3 py-1.5", index === 0 && "bg-muted")}
				>
					<span className="text-foreground shrink-0 font-mono">
						/<span className="text-accent">{command.name.slice(0, typed.length)}</span>
						{command.name.slice(typed.length)}
					</span>
					<span className="text-muted-foreground truncate">{command.description}</span>
				</li>
			))}
		</ul>
	);
}

function Line({ frame, command, still }: { frame: ComposerFrame; command: string; still: boolean }): React.JSX.Element {
	return (
		<div className="bg-muted rounded-field flex min-h-12 flex-wrap items-center gap-2 px-3 py-2 font-mono text-sm">
			<PlusCircle size={18} className="text-muted-foreground shrink-0" />
			{frame.typing !== null ? (
				<span className="text-foreground">/{frame.typing}</span>
			) : (
				<>
					<span className="bg-accent-wash text-accent rounded-chip px-1.5 py-0.5">/{command}</span>
					{frame.options.map((option) => (
						<span key={option.name} className="flex items-center overflow-hidden">
							<span className="bg-border/70 text-muted-foreground rounded-l-chip px-1.5 py-0.5">{option.name}</span>
							<span className="bg-card text-foreground rounded-r-chip px-1.5 py-0.5">{option.value}</span>
						</span>
					))}
				</>
			)}
			<span className={cn("bg-foreground -ml-1 h-4 w-px", !still && "animate-caret")} />
		</div>
	);
}
