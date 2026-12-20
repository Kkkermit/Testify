import { type Config } from "jest";
import config from "./jest.config.ts";

/** Jest takes a threshold only from the root config, and `npm test` runs the dashboard's as a second project. */
const coverage: Config = {
	...config,
	coverageThreshold: { global: { statements: 75, branches: 75, functions: 75, lines: 75 } },
};

export default coverage;
