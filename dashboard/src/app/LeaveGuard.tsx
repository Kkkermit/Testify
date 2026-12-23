import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useBlocker } from "react-router";
import { Button, ScreenLayer } from "@/components/primitives";

/** The router asks only the last blocker registered, so a part of the page with nothing to lose registers none. */
export function LeaveGuard({ when }: { when: boolean }): React.JSX.Element | null {
	return when ? <ArmedGuard /> : null;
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
