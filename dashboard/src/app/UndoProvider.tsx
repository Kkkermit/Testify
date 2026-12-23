import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Undo, type UndoableDelete, UndoContext, UNDO_WINDOW_MS } from "@/app/undo";
import { Button, ScreenLayer } from "@/components/primitives";
import { refusalText } from "@/lib/api";

export function UndoProvider({ children }: { children: ReactNode }): React.JSX.Element {
	const { t } = useTranslation();
	const [waiting, setWaiting] = useState<UndoableDelete | null>(null);
	const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
	const [failure, setFailure] = useState<{ label: string; message: string } | null>(null);

	const current = useRef<UndoableDelete | null>(null);
	const timer = useRef<number | undefined>(undefined);
	const left = useRef(UNDO_WINDOW_MS);
	const startedAt = useRef(0);
	const held = useRef({ hover: false, focus: false });
	const lastInput = useRef<"keyboard" | "pointer">("pointer");
	const undoButton = useRef<HTMLButtonElement>(null);
	const focusUndo = useRef(false);

	const stopClock = useCallback(() => {
		if (timer.current === undefined) return;
		window.clearTimeout(timer.current);
		timer.current = undefined;
		left.current -= Date.now() - startedAt.current;
	}, []);

	const send = useCallback(
		(entry: UndoableDelete) => {
			stopClock();
			current.current = null;
			setWaiting(null);
			// Let go once sent, or a sticky made again in the same channel would stay hidden.
			entry.commit().then(
				() => {
					setHidden((was) => without(was, entry.key));
				},
				(error: unknown) => {
					setHidden((was) => without(was, entry.key));
					setFailure({ label: entry.label, message: entry.refusal?.(error) ?? refusalText(error, "") });
				},
			);
		},
		[stopClock],
	);

	const startClock = useCallback(() => {
		if (current.current === null || timer.current !== undefined) return;
		if (held.current.hover || held.current.focus) return;
		startedAt.current = Date.now();
		timer.current = window.setTimeout(() => {
			timer.current = undefined;
			if (current.current !== null) send(current.current);
		}, left.current);
	}, [send]);

	const schedule = useCallback(
		(entry: UndoableDelete) => {
			if (current.current !== null) send(current.current);

			current.current = entry;
			left.current = UNDO_WINDOW_MS;
			held.current = { hover: false, focus: false };
			focusUndo.current = lastInput.current === "keyboard";
			setFailure(null);
			setHidden((was) => new Set([...was, entry.key]));
			setWaiting(entry);
			startClock();
		},
		[send, startClock],
	);

	const undo = useCallback(() => {
		const entry = current.current;
		if (entry === null) return;
		stopClock();
		current.current = null;
		setWaiting(null);
		setHidden((was) => without(was, entry.key));
	}, [stopClock]);

	useEffect(() => {
		if (!focusUndo.current) return;
		if (waiting !== null) undoButton.current?.focus();
		// The bar took focus with it, and the page's own start is the nearest place that is sure to be there.
		else if (document.activeElement === document.body) document.querySelector("main")?.focus({ preventScroll: true });
	}, [waiting]);

	useEffect(() => {
		const keyboard = (): void => {
			lastInput.current = "keyboard";
		};
		const pointer = (): void => {
			lastInput.current = "pointer";
		};
		// A keepalive delete outlives the page.
		const leaving = (): void => {
			if (current.current !== null) send(current.current);
		};

		document.addEventListener("keydown", keyboard, true);
		document.addEventListener("pointerdown", pointer, true);
		window.addEventListener("pagehide", leaving);
		return () => {
			document.removeEventListener("keydown", keyboard, true);
			document.removeEventListener("pointerdown", pointer, true);
			window.removeEventListener("pagehide", leaving);
			leaving();
		};
	}, [send]);

	const value = useMemo<Undo>(() => ({ schedule, isHidden: (key) => hidden.has(key) }), [schedule, hidden]);

	function hold(kind: "hover" | "focus", on: boolean): void {
		held.current = { ...held.current, [kind]: on };
		if (on) stopClock();
		else startClock();
	}

	return (
		<UndoContext.Provider value={value}>
			{children}

			{/* The room below is for the phone's home bar. */}
			<ScreenLayer className="pointer-events-none z-50 flex flex-col items-center justify-end gap-2 px-4 pb-8 md:pb-4">
				{/* Present before anything is said in it, or a screen reader misses the first notice. */}
				<div role="status" className="flex flex-col items-center">
					{waiting !== null && (
						<div
							// Moved, not entered: the notice often opens under a pointer still resting on what was pressed.
							onMouseMove={() => {
								hold("hover", true);
							}}
							onMouseLeave={() => {
								hold("hover", false);
							}}
							onFocus={() => {
								hold("focus", true);
							}}
							onBlur={(event) => {
								if (!event.currentTarget.contains(event.relatedTarget)) hold("focus", false);
							}}
							onKeyDown={(event) => {
								if (event.key === "Escape") send(waiting);
							}}
							className="bg-popover border-border rounded-card motion-fade pointer-events-auto flex max-w-md items-center gap-4 border py-2 pr-2 pl-4 text-sm shadow-lg"
						>
							<p className="min-w-0 flex-1 wrap-anywhere">{t("undo.deleted", { what: waiting.label })}</p>
							<Button ref={undoButton} variant="secondary" onClick={undo}>
								{t("undo.undo")}
							</Button>
						</div>
					)}
				</div>

				{failure !== null && (
					<div
						role="alert"
						className="bg-popover border-destructive/50 rounded-card motion-fade pointer-events-auto flex max-w-md items-center gap-4 border py-2 pr-2 pl-4 text-sm shadow-lg"
					>
						<p className="min-w-0 flex-1 wrap-anywhere">
							{t("undo.failed", { what: failure.label })} {failure.message}
						</p>
						<Button
							variant="ghost"
							onClick={() => {
								setFailure(null);
							}}
						>
							{t("undo.dismiss")}
						</Button>
					</div>
				)}
			</ScreenLayer>
		</UndoContext.Provider>
	);
}

function without(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
	const next = new Set(set);
	next.delete(key);
	return next;
}
