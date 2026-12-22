import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const INDEX = readFileSync(resolve(__dirname, "..", "..", "index.html"), "utf8");

/** Shown by `#root:empty + .boot`, which text inside `#root` or an element between the two would switch off. */
it("keeps the loading screen directly after an empty #root", () => {
	expect(INDEX).toMatch(/<div id="root"><\/div>\s*(<!--[^>]*-->\s*)?<div class="boot[ "]/);
});
