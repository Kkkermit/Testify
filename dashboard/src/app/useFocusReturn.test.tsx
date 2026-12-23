import { act, render, screen } from "@testing-library/react";
import { useFocusReturn } from "@/app/useFocusReturn";

function Page({ saving }: { saving: boolean }): React.JSX.Element {
	useFocusReturn();
	return (
		<>
			<button type="button" disabled={saving}>
				Save
			</button>
			<button type="button">Next</button>
		</>
	);
}

/** jsdom leaves focus on a control that is disabled, where Chrome moves it to the page. */
async function saveAsChromeDoes(rerender: (ui: React.JSX.Element) => void): Promise<void> {
	jest.spyOn(document, "activeElement", "get").mockReturnValue(document.body);
	rerender(<Page saving />);
	// The observer answers in a microtask of its own.
	await act(() => Promise.resolve());
	rerender(<Page saving={false} />);
	await act(() => Promise.resolve());
}

afterEach(() => {
	jest.restoreAllMocks();
});

it("gives focus back to the control a save disabled", async () => {
	const { rerender } = render(<Page saving={false} />);
	const save = screen.getByRole("button", { name: "Save" });
	save.focus();
	const focus = jest.spyOn(save, "focus");

	await saveAsChromeDoes(rerender);

	expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
});

it("leaves focus alone once the reader has moved it", async () => {
	const { rerender } = render(<Page saving={false} />);
	const save = screen.getByRole("button", { name: "Save" });
	save.focus();
	screen.getByRole("button", { name: "Next" }).focus();
	const focus = jest.spyOn(save, "focus");

	await saveAsChromeDoes(rerender);

	expect(focus).not.toHaveBeenCalled();
});
