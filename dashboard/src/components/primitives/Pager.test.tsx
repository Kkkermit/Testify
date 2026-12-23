import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Pager } from "@/components/primitives/Pager";

describe("Pager", () => {
	it("renders nothing when everything fits on one page", () => {
		expect(render(<Pager page={1} pages={1} onChange={jest.fn()} />).container).toBeEmptyDOMElement();
	});

	/** A disabled end is what stops a click producing page 0, which the API answers with a 400. */
	it("disables the end it is already at", () => {
		const { rerender } = render(<Pager page={1} pages={3} onChange={jest.fn()} />);
		expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

		rerender(<Pager page={3} pages={3} onChange={jest.fn()} />);
		expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
	});

	it("says where you are, politely enough for a screen reader to follow", () => {
		render(<Pager page={2} pages={5} onChange={jest.fn()} />);

		const status = screen.getByText("Page 2 of 5");
		expect(status).toHaveAttribute("aria-live", "polite");
	});

	it("leaves focus on the page just chosen", async () => {
		const { rerender } = render(<Pager page={1} pages={3} onChange={jest.fn()} />);
		await userEvent.click(screen.getByRole("button", { name: "Page 2" }));

		rerender(<Pager page={2} pages={3} onChange={jest.fn()} />);

		expect(screen.getByRole("button", { name: "Page 2", current: "page" })).toHaveFocus();
	});

	it("moves focus to the page reached when the button pressed is disabled by reaching it", async () => {
		const { rerender } = render(<Pager page={2} pages={3} onChange={jest.fn()} />);
		await userEvent.click(screen.getByRole("button", { name: "Previous" }));

		rerender(<Pager page={1} pages={3} onChange={jest.fn()} />);

		expect(screen.getByRole("button", { name: "Page 1", current: "page" })).toHaveFocus();
	});

	/** A list read a page at a time cannot say how many pages it has until its last one has been read. */
	it("offers no end and claims no total while more pages lie past the ones reached", () => {
		const { rerender } = render(<Pager page={1} pages={1} more onChange={jest.fn()} />);
		expect(screen.getByText("Page 1 of 1 or more")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Last" })).toBeDisabled();

		rerender(<Pager page={2} pages={3} more onChange={jest.fn()} />);
		expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
		expect(screen.getByRole("button", { name: "Last" })).toBeDisabled();
	});

	it("jumps straight to a page two either side, and to either end", async () => {
		const onChange = jest.fn();
		render(<Pager page={6} pages={12} onChange={onChange} />);

		await userEvent.click(screen.getByRole("button", { name: "Page 8" }));
		expect(onChange).toHaveBeenLastCalledWith(8);
		await userEvent.click(screen.getByRole("button", { name: "Page 4" }));
		expect(onChange).toHaveBeenLastCalledWith(4);
		await userEvent.click(screen.getByRole("button", { name: "Last" }));
		expect(onChange).toHaveBeenLastCalledWith(12);
		await userEvent.click(screen.getByRole("button", { name: "First" }));
		expect(onChange).toHaveBeenLastCalledWith(1);
	});
});
