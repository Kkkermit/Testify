import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { ScreenLayer } from "@/components/primitives";

const SRC = resolve(__dirname, "..", "..");

const view = Object.assign(new EventTarget(), { height: 812, offsetTop: 0, scale: 1 });

function shows(change: Partial<{ height: number; offsetTop: number; scale: number }>): void {
	act(() => {
		Object.assign(view, change);
		view.dispatchEvent(new Event("scroll"));
	});
}

describe("a layer over the screen", () => {
	beforeEach(() => {
		Object.assign(view, { height: 812, offsetTop: 0, scale: 1 });
		Object.defineProperty(window, "visualViewport", { configurable: true, value: view });
	});
	afterEach(() => {
		Reflect.deleteProperty(window, "visualViewport");
	});

	/** An iPhone laid the page out 874 tall and showed 812: the foot of the menu was cut off, and its head once scrolled. */
	it("covers what shows, at the top of the page and once it is scrolled", () => {
		render(<ScreenLayer data-testid="layer" />);
		expect(screen.getByTestId("layer")).toHaveStyle({ top: "0px", height: "812px" });

		shows({ offsetTop: 62 });
		expect(screen.getByTestId("layer")).toHaveStyle({ top: "62px", height: "812px" });
	});

	it("stops at the bottom of the screen when the page starts below its top", () => {
		shows({ height: 874, offsetTop: -62 });
		render(<ScreenLayer data-testid="layer" />);
		expect(screen.getByTestId("layer")).toHaveStyle({ top: "0px", height: "812px" });
	});

	it("does not shrink to what a pinch zoom shows", () => {
		shows({ height: 406, offsetTop: 100, scale: 2 });
		render(<ScreenLayer data-testid="layer" />);
		expect(screen.getByTestId("layer").style.height).toBe("");
	});

	/** The next one written as `fixed inset-0` would be cut off again, and no browser here would show it. */
	it("is the only thing fixed to the whole screen, or to its bottom", () => {
		const own = readdirSync(SRC, { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx") && !file.endsWith("ScreenLayer.tsx"))
			.filter((file) =>
				/\bfixed\b[^"`]*\b(?:inset-0|inset-y-0|bottom-\S+)/.test(readFileSync(join(SRC, file), "utf8")),
			);

		expect(own).toEqual([]);
	});
});
