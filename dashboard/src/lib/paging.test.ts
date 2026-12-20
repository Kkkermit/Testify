import { FIRST_CURSOR_PAGE, pageCount, pageFrom, pageOf, pageWindow, trailPages, turnTo } from "@/lib/paging";

describe("pageFrom", () => {
	/** A page number out of a URL can be anything at all. */
	it("falls back to the first page for anything that is not a page number", () => {
		const raws = [null, "", "0", "-3", "abc", "1.5", "1e9999"];

		expect(raws.filter((raw) => pageFrom(raw) !== 1)).toEqual([]);
	});
});

describe("pageCount", () => {
	/** Zero items is still one page, or the pager renders "Page 1 of 0". */
	it("is one page for nothing at all", () => {
		expect(pageCount(0, 25)).toBe(1);
	});

	/** A page size of nothing divides by zero, which would offer infinitely many pages. */
	it("rounds a partial page up, and counts one page for a page size of nothing", () => {
		expect([pageCount(23, 10), pageCount(20, 10), pageCount(3, 1), pageCount(5, 0)]).toEqual([3, 2, 3, 1]);
	});
});

describe("pageOf", () => {
	const numbers = Array.from({ length: 23 }, (_unused, index) => index + 1);

	/** A search can shrink a list under a page number left in the URL, which would otherwise show nothing. */
	it("clamps a page past the end to the last one", () => {
		expect(pageOf(numbers, 9, 10).page).toBe(3);
		expect(pageOf([], 4, 10)).toEqual({ items: [], page: 1, pages: 1 });
	});

	it("slices the page asked for, and starts at the first page for a number below it", () => {
		expect(pageOf(numbers, 2, 10).items).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
		expect(pageOf(numbers, 3, 10).items).toEqual([21, 22, 23]);
		expect(pageOf(numbers, 0, 10)).toEqual({ items: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], page: 1, pages: 3 });
	});
});

describe("pageWindow", () => {
	/** Two either side is what lets a reader skip ahead without stepping one page at a time. */
	it("offers two pages either side of the current one", () => {
		expect(pageWindow(6, 12)).toEqual([4, 5, 6, 7, 8]);
	});

	/** Near either end the window slides rather than offering a page 0 or a page past the last. */
	it("stays within the pages there are", () => {
		expect([pageWindow(1, 12), pageWindow(12, 12), pageWindow(2, 3)]).toEqual([
			[1, 2, 3, 4, 5],
			[8, 9, 10, 11, 12],
			[1, 2, 3],
		]);
	});
});

describe("a cursor trail", () => {
	/** A cursor list gives no total, so the end is known only once a page answers with none after it. */
	it("numbers the pages it has reached, and claims an end only once one has been read", () => {
		const older = { next: "older" };
		const last = { next: null };

		expect(trailPages(FIRST_CURSOR_PAGE, undefined)).toEqual({ page: 1, pages: 1, more: true });
		expect(trailPages(FIRST_CURSOR_PAGE, older)).toEqual({ page: 1, pages: 2, more: true });
		const second = turnTo(FIRST_CURSOR_PAGE, 2, older);
		expect(second).toEqual({ cursors: [null, "older"], at: 1, ended: false });
		expect(trailPages(second, last)).toEqual({ page: 2, pages: 2, more: false });

		const backToFirst = turnTo(second, 1, last);
		expect(backToFirst).toEqual({ cursors: [null, "older"], at: 0, ended: true });
		expect(trailPages(backToFirst, older)).toEqual({ page: 1, pages: 2, more: false });
		expect(turnTo(backToFirst, 9, older).at).toBe(1);
	});
});
