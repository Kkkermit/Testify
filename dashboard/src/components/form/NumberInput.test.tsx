import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { NumberInput } from "@/components/form/NumberInput";

function Winners(): React.JSX.Element {
	const [value, setValue] = useState(3);
	return <NumberInput aria-label="Winners" value={value} onChange={setValue} />;
}

/** Emptying the box put a 0 in it, so typing 5 next read 05. */
it("stays empty while another number is typed, and shows the 0 it counts as once it is left", async () => {
	render(<Winners />);
	const box = screen.getByLabelText<HTMLInputElement>("Winners");

	await userEvent.clear(box);
	expect(box.value).toBe("");
	await userEvent.type(box, "5");
	expect(box.value).toBe("5");

	await userEvent.clear(box);
	await userEvent.tab();
	expect(box.value).toBe("0");
});
