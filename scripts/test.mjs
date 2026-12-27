// Runs the unit tests. On Windows, Vitest loads itself twice if the drive letter's case differs ("d:" vs "D:"), so start it from an upper-case path.
import { spawnSync } from "node:child_process";

const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase());
const r = spawnSync("npx", ["vitest", "run", "--pool=threads", ...process.argv.slice(2)], { cwd, stdio: "inherit", shell: true });
process.exit(r.status ?? 1);
