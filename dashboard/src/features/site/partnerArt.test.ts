import { partnerArt } from "@/features/site/partnerArt";

describe("partnerArt", () => {
	/** The artwork is one host's brand, so it goes only beside a link to that host. */
	it("finds a host's artwork by where the link leads, and none for any other host", () => {
		expect(partnerArt("https://bliphost.com/r/abc")).not.toBeNull();
		expect(partnerArt("https://www.bliphost.com/catalog/testify")).not.toBeNull();
		expect(partnerArt("https://host.example/r/abc")).toBeNull();
		expect(partnerArt("https://bliphost.com.host.example/r/abc")).toBeNull();
		expect(partnerArt("not a link")).toBeNull();
	});
});
