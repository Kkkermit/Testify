import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { ScreenLayer } from "@/components/primitives";

const SRC = resolve(__dirname, "..", "..");

function seen(height: number): void {
	Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
	window.dispatchEvent(new Event("resize"));
}

describe("a layer over the screen", () => {
	const was = window.innerHeight;
	afterEach(() => {
		seen(was);
	});

	/** An iPhone laid the page out 874 tall and showed 812, so whatever sat at the bottom was off the screen. */
	it("is as tall as what shows, and follows it when the phone changes its mind", () => {
		seen(812);
		render(<ScreenLayer data-testid="layer">Menu</ScreenLayer>);
		expect(screen.getByTestId("layer")).toHaveStyle({ height: "812px" });

		act(() => {
			seen(340);
		});
		expect(screen.getByTestId("layer")).toHaveStyle({ height: "340px" });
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
