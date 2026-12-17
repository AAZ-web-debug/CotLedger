import path from "node:path";
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const wasmDir = path.resolve(process.cwd(), "node_modules/@next/swc-wasm-nodejs");

const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, ...args], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_TEST_WASM_DIR: wasmDir,
  },
});

child.on("exit", (code) => process.exit(code ?? 0));
