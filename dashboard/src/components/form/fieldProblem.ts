/** The field's `Warning` takes `${id}-problem` as its id. */
export function fieldProblem(id: string, wrong: boolean): { "aria-invalid": boolean; "aria-describedby"?: string } {
	return wrong ? { "aria-invalid": true, "aria-describedby": `${id}-problem` } : { "aria-invalid": false };
}
