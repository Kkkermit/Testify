import { render, screen } from "@testing-library/react";
import { Disclosure } from "@/components/primitives/Disclosure";

describe("Disclosure", () => {
	/** A group nobody asked to hide costs no click to read, and its label stays out of the page's heading outline. */
	it("starts open, and names the group without adding a heading", () => {
		render(<Disclosure label="Who gets in">Body</Disclosure>);

		expect(screen.getByRole("group")).toHaveAttribute("open");
		expect(screen.queryByRole("heading")).toBeNull();
		expect(screen.getByText("Who gets in")).toBeInTheDocument();
	});
});
