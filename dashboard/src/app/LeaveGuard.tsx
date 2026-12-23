import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useBlocker } from "react-router";
import { Button, ScreenLayer } from "@/components/primitives";

const waiting = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function firstWaiting(): string | undefined {
	return waiting.values().next().value;
}

/** The router takes one blocker at a time, so of the parts of a page with something to lose only one asks. */
export function LeaveGuard({ when }: { when: boolean }): React.JSX.Element | null {
	const id = useId();
	const asking = useSyncExternalStore(subscribe, firstWaiting, () => undefined);

	useEffect(() => {
		if (!when) return;
		const changed = (): void => {
			for (const listener of listeners) listener();
		};

		waiting.add(id);
		changed();
		return () => {
			waiting.delete(id);
			changed();
		};
	}, [when, id]);

	return when && asking === id ? <ArmedGuard /> : null;
}

function ArmedGuard(): React.JSX.Element | null {
	const { t } = useTranslation();
	const titleId = useId();
	const bodyId = useId();
	const stay = useRef<HTMLButtonElement>(null);
	const opener = useRef<HTMLElement | null>(null);
	const blocker = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname);
	const blocked = blocker.state === "blocked";

	useEffect(() => {
		const onBeforeUnload = (event: BeforeUnloadEvent): void => {
			event.preventDefault();
		};

		window.addEventListener("beforeunload", onBeforeUnload);
		return () => {
			window.removeEventListener("beforeunload", onBeforeUnload);
		};
	}, []);

	useEffect(() => {
		if (!blocked) return;
		opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		stay.current?.focus();
	}, [blocked]);

	if (!blocked) return null;

	function keepEditing(): void {
		blocker.reset?.();
		opener.current?.focus();
	}

	return (
		<ScreenLayer className="z-50 flex items-center justify-center p-4">
			<div aria-hidden="true" onClick={keepEditing} className="bg-background/70 motion-fade absolute inset-0" />
			<div
				role="alertdialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={bodyId}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						keepEditing();
					} else if (event.key === "Tab") {
						const buttons = [...event.currentTarget.querySelectorAll("button")];
						const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
						event.preventDefault();
						buttons[(at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
					}
				}}
				className="bg-popover border-border rounded-card motion-pop relative flex max-h-full w-full max-w-sm flex-col gap-4 overflow-y-auto border p-6 shadow-lg"
			>
				<h2 id={titleId} className="font-semibold">
					{t("leave.title")}
				</h2>
				<p id={bodyId} className="text-muted-foreground text-sm">
					{t("leave.body")}
				</p>
				<div className="flex flex-wrap justify-end gap-2">
					<Button
						variant="destructive"
						onClick={() => {
							blocker.proceed();
						}}
					>
						{t("leave.leave")}
					</Button>
					<Button ref={stay} variant="secondary" onClick={keepEditing}>
						{t("leave.stay")}
					</Button>
				</div>
			</div>
		</ScreenLayer>
	);
}
