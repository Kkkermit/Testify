import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Gift, Settings2, Zap } from "lucide-react";
import { useState } from "react";
import { edgesOf, TabBar, TabContent, type TabDefinition } from "@/components/primitives/TabBar";

const LABEL = "Levelling settings";
const TABS: TabDefinition<"general" | "rewards" | "boosts">[] = [
	{ key: "general", label: "levelling.tabGeneral", icon: Settings2 },
	{ key: "rewards", label: "levelling.tabRewards", icon: Gift },
	{ key: "boosts", label: "levelling.tabBoosts", icon: Zap },
];

function Harness(): React.JSX.Element {
	const [active, setActive] = useState<"general" | "rewards" | "boosts">("general");

	return (
		<>
			<TabBar label={LABEL} tabs={TABS} active={active} onSelect={setActive} />
			<TabContent label={LABEL} active={active}>
				{active} panel
			</TabContent>
		</>
	);
}

describe("TabBar", () => {
	it("marks only the active tab as selected", () => {
		render(<Harness />);

		expect(screen.getByRole("tab", { name: /general/i })).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("tab", { name: /role rewards/i })).toHaveAttribute("aria-selected", "false");
	});

	/** A tab announced with no panel leaves a screen reader with nothing to move into. */
	it("points each tab at the panel it opens", () => {
		render(<Harness />);

		const tab = screen.getByRole("tab", { name: /general/i });
		const panel = screen.getByRole("tabpanel");

		expect(tab.getAttribute("aria-controls")).toBe(panel.id);
		expect(panel.getAttribute("aria-labelledby")).toBe(tab.id);
	});

	/** The panel borrows the tab's name, which is what lets the panel drop its own duplicate heading. */
	it("names the panel after its tab", async () => {
		const user = userEvent.setup();
		render(<Harness />);

		expect(screen.getByRole("tabpanel", { name: /general/i })).toBeInTheDocument();

		await user.click(screen.getByRole("tab", { name: /role rewards/i }));

		expect(screen.getByRole("tabpanel", { name: /role rewards/i })).toBeInTheDocument();
	});

	/** One stop for the whole set, or Tab walks through eight buttons before reaching the panel. */
	it("keeps a single tab stop across the set", () => {
		render(<Harness />);

		expect(screen.getByRole("tab", { name: /general/i })).toHaveAttribute("tabindex", "0");
		expect(screen.getByRole("tab", { name: /role rewards/i })).toHaveAttribute("tabindex", "-1");
	});

	it("moves between tabs with the arrow keys, wrapping at each end", async () => {
		const user = userEvent.setup();
		render(<Harness />);

		screen.getByRole("tab", { name: /general/i }).focus();

		await user.keyboard("{ArrowRight}");
		expect(screen.getByRole("tab", { name: /role rewards/i })).toHaveAttribute("aria-selected", "true");

		await user.keyboard("{ArrowLeft}{ArrowLeft}");
		expect(screen.getByRole("tab", { name: /xp boosts/i })).toHaveAttribute("aria-selected", "true");
	});

	it("jumps to the ends with Home and End", async () => {
		const user = userEvent.setup();
		render(<Harness />);

		screen.getByRole("tab", { name: /general/i }).focus();

		await user.keyboard("{End}");
		expect(screen.getByRole("tab", { name: /xp boosts/i })).toHaveAttribute("aria-selected", "true");

		await user.keyboard("{Home}");
		expect(screen.getByRole("tab", { name: /general/i })).toHaveAttribute("aria-selected", "true");
	});

	it("carries focus with the selection, so the arrow keys keep working", async () => {
		const user = userEvent.setup();
		render(<Harness />);

		screen.getByRole("tab", { name: /general/i }).focus();
		await user.keyboard("{ArrowRight}");

		expect(screen.getByRole("tab", { name: /role rewards/i })).toHaveFocus();
	});
});

/** A tab strip wider than the screen has to show there is more, and keep the current tab in view. */
describe("a tab strip wider than its screen", () => {
	/**
	 * A strip that fits must fade neither end, or every desktop tab bar wears a gradient for nothing, and a fractional
	 * scrollLeft, which a trackpad leaves behind, must not read as "more to the right".
	 */
	it("knows which ends still have tabs past them", () => {
		const cases = [
			{ name: "at the start", scrollLeft: 0, clientWidth: 320, edges: { start: false, end: true } },
			{ name: "in the middle", scrollLeft: 300, clientWidth: 320, edges: { start: true, end: true } },
			{ name: "at the end", scrollLeft: 580, clientWidth: 320, edges: { start: true, end: false } },
			{ name: "fitting", scrollLeft: 0, clientWidth: 900, edges: { start: false, end: false } },
			{ name: "a subpixel from the end", scrollLeft: 579.6, clientWidth: 320.4, edges: { start: true, end: false } },
		];
		const wrong = cases.filter(({ scrollLeft, clientWidth, edges }) => {
			const found = edgesOf({ scrollLeft, clientWidth, scrollWidth: 900 });
			return found.start !== edges.start || found.end !== edges.end;
		});

		expect(wrong.map(({ name }) => name)).toEqual([]);
	});

	it("brings the active tab into view rather than leaving it off the edge", () => {
		const scrolled = jest.spyOn(Element.prototype, "scrollIntoView");

		render(<TabBar label="Owner" tabs={TABS} active="boosts" onSelect={() => undefined} />);

		expect(scrolled).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
		scrolled.mockRestore();
	});
});

/** jsdom lays nothing out, so the strip is given the size it would have: a scrollable width and a settable offset. */
function sizedStrip(clientWidth: number, scrollWidth: number): { strip: HTMLElement; scrollBy: jest.Mock } {
	const strip = screen.getByRole("tablist");
	const scrollBy = jest.fn();
	let left = 0;
	Object.defineProperty(strip, "clientWidth", { configurable: true, value: clientWidth });
	Object.defineProperty(strip, "scrollWidth", { configurable: true, value: scrollWidth });
	Object.defineProperty(strip, "scrollLeft", {
		configurable: true,
		get: () => left,
		set: (value: number) => {
			left = Math.max(0, Math.min(value, scrollWidth - clientWidth));
		},
	});
	strip.scrollBy = scrollBy;
	fireEvent.scroll(strip);
	return { strip, scrollBy };
}

/** The scrollbar is hidden, so with a mouse the tabs past the edge were out of reach: the Control tab, on a laptop. */
describe("scrolling a tab strip wider than its screen", () => {
	const back = (): HTMLElement | null => screen.queryByRole("button", { name: "Scroll the tabs left" });
	const forward = (): HTMLElement | null => screen.queryByRole("button", { name: "Scroll the tabs right" });

	afterEach(() => {
		document.documentElement.removeAttribute("data-motion");
	});

	it("offers a button only at an end with tabs past it", () => {
		render(<Harness />);
		const { strip } = sizedStrip(320, 900);

		expect(forward()).toBeInTheDocument();
		expect(back()).not.toBeInTheDocument();

		strip.scrollLeft = 580;
		fireEvent.scroll(strip);

		expect(back()).toBeInTheDocument();
		expect(forward()).not.toBeInTheDocument();
	});

	it("offers none when every tab fits", () => {
		render(<Harness />);
		sizedStrip(900, 900);

		expect(back()).not.toBeInTheDocument();
		expect(forward()).not.toBeInTheDocument();
	});

	it("moves the strip most of its width each way, without moving the selection", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		const { strip, scrollBy } = sizedStrip(320, 900);

		await user.click(forward()!);
		expect(scrollBy).toHaveBeenLastCalledWith({ left: 240, behavior: "smooth" });

		strip.scrollLeft = 300;
		fireEvent.scroll(strip);
		await user.click(back()!);
		expect(scrollBy).toHaveBeenLastCalledWith({ left: -240, behavior: "smooth" });
		expect(screen.getByRole("tab", { name: /general/i })).toHaveAttribute("aria-selected", "true");
	});

	it("jumps rather than glides for someone who asked for reduced motion", async () => {
		const user = userEvent.setup();
		document.documentElement.setAttribute("data-motion", "reduced");
		render(<Harness />);
		const { scrollBy } = sizedStrip(320, 900);

		await user.click(forward()!);

		expect(scrollBy).toHaveBeenLastCalledWith({ left: 240, behavior: "auto" });
	});

	/** A mouse wheel only turns up and down; at the strip's end the page must scroll as it always did. */
	it("turns a mouse wheel into a sideways scroll until the strip reaches its end", () => {
		render(<Harness />);
		const { strip } = sizedStrip(320, 900);

		expect(fireEvent.wheel(strip, { deltaY: 100 })).toBe(false);
		expect(strip.scrollLeft).toBe(100);

		expect(fireEvent.wheel(strip, { deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE })).toBe(false);
		expect(strip.scrollLeft).toBe(148);

		strip.scrollLeft = 580;
		expect(fireEvent.wheel(strip, { deltaY: 100 })).toBe(true);
		expect(strip.scrollLeft).toBe(580);
	});

	it("leaves a sideways swipe to the browser", () => {
		render(<Harness />);
		const { strip } = sizedStrip(320, 900);

		expect(fireEvent.wheel(strip, { deltaX: 80, deltaY: 10 })).toBe(true);
		expect(strip.scrollLeft).toBe(0);
	});
});
