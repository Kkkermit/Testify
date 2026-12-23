import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Button } from "@/components/primitives";
import { useFocusAcross } from "@/hooks/useFocusAcross";

function Row(): React.JSX.Element {
	const [asking, setAsking] = useState(false);
	const box = useFocusAcross(asking);

	return (
		<div ref={box}>
			{asking ? (
				<>
					<Button key="yes" variant="destructive">
						Yes, delete
					</Button>
					<Button
						key="no"
						onClick={() => {
							setAsking(false);
						}}
					>
						Keep
					</Button>
				</>
			) : (
				<Button
					key="ask"
					onClick={() => {
						setAsking(true);
					}}
				>
					Delete
				</Button>
			)}
		</div>
	);
}

it("carries focus into a question, never onto the answer that deletes, and back out again", async () => {
	const user = userEvent.setup();
	render(<Row />);

	await user.tab();
	await user.keyboard("{Enter}");
	expect(screen.getByRole("button", { name: "Keep" })).toHaveFocus();

	await user.keyboard("{Enter}");
	expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
});

it("leaves focus alone when the view changes behind somebody who was not using the box", async () => {
	const Watched = ({ dirty }: { dirty: boolean }): React.JSX.Element => (
		<div ref={useFocusAcross(dirty)}>
			<input aria-label="Prefix" />
		</div>
	);
	const { rerender } = render(<Watched dirty />);

	rerender(<Watched dirty={false} />);
	expect(document.body).toHaveFocus();

	await userEvent.click(screen.getByLabelText("Prefix"));
	await userEvent.click(document.body);
	rerender(<Watched dirty />);
	expect(document.body).toHaveFocus();
});
