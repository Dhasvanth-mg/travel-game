// Runs a Python script with whichever command this platform provides.
import { spawnSync } from "node:child_process";

const python = process.platform === "win32" ? "python" : "python3";
const run = spawnSync(python, process.argv.slice(2), { stdio: "inherit" });
process.exit(run.status ?? 1);
