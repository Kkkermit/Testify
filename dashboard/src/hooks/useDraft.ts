import { type SetStateAction, useState } from "react";

type SetDraft<Draft> = (next: SetStateAction<Draft>) => void;

interface Edit<Draft> {
	of: string | undefined;
	was: Draft;
	value: Draft;
}

/** The edit made of `was`, made of `now` instead. */
type Carry<Draft> = (value: Draft, was: Draft, now: Draft) => Draft;

/**
 * An edit of a saved value that lasts until that value itself changes, so another setting saving on the page keeps it.
 * A page that saves only what changed passes `carry`, and then the edit outlasts that too.
 */
export function useDraft<Draft>(saved: Draft, carry?: Carry<Draft>): [draft: Draft, setDraft: SetDraft<Draft>];
export function useDraft<Draft>(
	saved: Draft | undefined,
	carry?: Carry<Draft>,
): [draft: Draft | undefined, setDraft: SetDraft<Draft>];
export function useDraft<Draft>(
	saved: Draft | undefined,
	carry?: Carry<Draft>,
): [draft: Draft | undefined, setDraft: SetDraft<Draft>] {
	const [edit, setEdit] = useState<Edit<Draft> | null>(null);
	const savedKey = JSON.stringify(saved);
	// Forgotten once its value is replaced, so a later save that puts that value back cannot bring the edit back with it.
	if (edit !== null && edit.of !== savedKey) {
		setEdit(
			saved === undefined || carry === undefined
				? null
				: { of: savedKey, was: saved, value: carry(edit.value, edit.was, saved) },
		);
	}
	const current = (held: Edit<Draft> | null): Draft | undefined =>
		held !== null && held.of === savedKey ? held.value : saved;

	const setDraft: SetDraft<Draft> = (next) => {
		setEdit((held) => {
			const base = current(held);
			if (base === undefined || saved === undefined) return held;
			return { of: savedKey, was: saved, value: next instanceof Function ? next(base) : next };
		});
	};

	return [current(edit), setDraft];
}
