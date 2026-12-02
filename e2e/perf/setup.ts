import { rmSync } from 'node:fs';

/** Global setup of the lab run: start from an empty results folder, so the report only shows this run. */
export default function setup() {
  rmSync('e2e/.output/perf/raw', { recursive: true, force: true });
}
