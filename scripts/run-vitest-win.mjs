import path from "node:path";
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const vitestBin = path.resolve(process.cwd(), "node_modules/vitest/vitest.mjs");
const hookPath = path.resolve(process.cwd(), "scripts/rollup-wasm-hook.cjs");

const nodeArgs =
  process.platform === "win32"
    ? ["--require", hookPath, vitestBin, ...args]
    : [vitestBin, ...args];

const child = spawn(process.execPath, nodeArgs, {
  stdio: "inherit",
  env: process.env,
});

child.on("exit", (code) => process.exit(code ?? 0));
