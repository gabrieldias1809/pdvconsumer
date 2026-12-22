import { build } from "esbuild";
import path from "node:path";
import fs from "node:fs";

const root = process.cwd();
const outDir = path.join(root, "dist-electron");
fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(root, "electron/main.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  outfile: path.join(outDir, "main.cjs"),
  external: ["electron"],
  sourcemap: true,
});

await build({
  entryPoints: [path.join(root, "electron/preload.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  outfile: path.join(outDir, "preload.cjs"),
  external: ["electron"],
  sourcemap: true,
});

const wasmSrc = path.join(root, "node_modules/sql.js/dist/sql-wasm.wasm");
const wasmDest = path.join(outDir, "sql-wasm.wasm");
if (fs.existsSync(wasmSrc)) {
  fs.copyFileSync(wasmSrc, wasmDest);
}

console.log("Electron build completed -> dist-electron/");
