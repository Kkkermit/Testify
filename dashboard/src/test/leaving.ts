/** Whether closing or reloading the page would be asked about, which only a screen holding a draft does. */
export function asksBeforeUnload(): boolean {
	const event = new Event("beforeunload", { cancelable: true });
	window.dispatchEvent(event);
	return event.defaultPrevented;
}
