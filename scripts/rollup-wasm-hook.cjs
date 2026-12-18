/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";
const Module = require("node:module");

const originalLoad = Module._load;
const wasmNativePath = require.resolve("@rollup/wasm-node/dist/native.js", {
  paths: [process.cwd()],
});

Module._load = function (request, parent, isMain) {
  if (
    request === "@rollup/rollup-win32-x64-msvc" ||
    request === "./rollup.win32-x64-msvc.node"
  ) {
    return originalLoad.call(this, wasmNativePath, parent, isMain);
  }
  return originalLoad.call(this, request, parent, isMain);
};
