import { getPublicHttps, isPublicAddress, NotPublicAddress, publicOnlyLookup } from "@lib/infra/publicFetch.util";

describe("isPublicAddress", () => {
	it("refuses this host, its network, the metadata service and every range off the public internet", () => {
		const refused = [
			"127.0.0.1",
			"10.1.2.3",
			"172.16.0.1",
			"192.168.1.1",
			"169.254.169.254",
			"100.64.0.1",
			"0.0.0.0",
			"255.255.255.255",
			"224.0.0.1",
			"::1",
			"::",
			"::ffff:127.0.0.1",
			"64:ff9b::a9fe:a9fe",
			"fd00::1",
			"fe80::1",
			"2002:7f00:1::",
			"not an address",
		];

		expect(refused.filter((address) => isPublicAddress(address))).toEqual([]);
	});

	it("allows an ordinary address on the internet", () => {
		expect(["1.1.1.1", "162.159.128.233", "2606:4700::6810:84e5"].every((address) => isPublicAddress(address))).toBe(
			true,
		);
	});
});

describe("publicOnlyLookup", () => {
	function lookUp(hostname: string, all: boolean): Promise<unknown> {
		return new Promise((resolve, reject) => {
			publicOnlyLookup(hostname, { all }, (error: NodeJS.ErrnoException | null, address: unknown) => {
				if (error === null) resolve(address);
				else reject(error);
			});
		});
	}

	/** The connection resolves the name itself through this, so a name that turns private when the socket opens fails. */
	it("refuses a name that resolves to this host, however the connection asks", async () => {
		await expect(lookUp("localhost", false)).rejects.toBeInstanceOf(NotPublicAddress);
		await expect(lookUp("localhost", true)).rejects.toBeInstanceOf(NotPublicAddress);
	});
});

describe("getPublicHttps", () => {
	/** `/add emoji` takes any https address a server's admin types, and anybody can be the admin of their own server. */
	it("never connects to an address written as digits off the public internet, in any of its spellings", async () => {
		for (const url of [
			"https://127.0.0.1/a.png",
			"https://169.254.169.254/latest/meta-data/",
			"https://[::1]/a.png",
			"https://[::ffff:7f00:1]/a.png",
			"https://2130706433/a.png",
			"https://0x7f.1/a.png",
		]) {
			await expect(getPublicHttps(url, 1_000)).rejects.toBeInstanceOf(NotPublicAddress);
		}
	});

	it("never connects to a name that resolves to this host", async () => {
		await expect(getPublicHttps("https://localhost:1/a.png", 1_000)).rejects.toMatchObject({ code: "ENOTPUBLIC" });
	});

	it("asks for nothing but https", async () => {
		await expect(getPublicHttps("http://example.com/a.png", 1_000)).rejects.toBeInstanceOf(NotPublicAddress);
	});
});
