// Pre-bundle services/v1-move/worker.ts into public/v1-move-worker.js, for the
// same reason as scripts/build-snarkjs-worker.mjs: Metro Web does not honor
// `new Worker(new URL(...))`. It also keeps the v1 SDK out of the app's bundle.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// The v1 SDK's ESM build still imports node's assert, for checks that never fail
// on well-formed input. A plain throw stands in for it.
const assertShim = {
  name: "assert-shim",
  setup(build) {
    build.onResolve({ filter: /^assert$/ }, () => ({ path: "assert", namespace: "assert-shim" }));
    build.onLoad({ filter: /.*/, namespace: "assert-shim" }, () => ({
      contents: `
        function assert(value) { if (!value) throw new Error("assertion failed"); }
        assert.ok = assert;
        assert.equal = (a, b) => assert(a == b);
        assert.strictEqual = (a, b) => assert(a === b);
        module.exports = assert;`,
    }));
  },
};

await build({
  entryPoints: [resolve(root, "services/v1-move/worker.ts")],
  outfile: resolve(root, "public/v1-move-worker.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  minify: true,
  sourcemap: false,
  alias: { "@": root },
  // The worker has no `process`. It reads no build variable that matters to it.
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}", "import.meta.url": '"https://unused.invalid/"' },
  plugins: [assertShim],
  loader: { ".wasm": "binary" },
  logLevel: "info",
});

console.log("Built public/v1-move-worker.js");
