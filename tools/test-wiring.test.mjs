// Every test(...) that names a class method must point at a method that exists:
// node:test treats test("…", undefined) as an empty test that passes, which would let a
// missing test count as evidence.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function testFiles() {
  const files = [];
  for (const site of ["commons-desk", "neighbor-exchange"]) {
    const dir = path.join(ROOT, "sites", site, "tests");
    for (const name of await readdir(dir)) {
      if (name.endsWith(".test.mjs")) {
        files.push(path.join(dir, name));
      }
    }
  }
  for (const name of await readdir(path.join(ROOT, "tools"))) {
    if (name.endsWith(".test.mjs")) {
      files.push(path.join(ROOT, "tools", name));
    }
  }
  return files;
}

test("every registered test points at a real function", async () => {
  const missing = [];
  for (const file of await testFiles()) {
    const text = await readFile(file, "utf8");
    for (const [, method] of text.matchAll(/^test\([^\n]*?,\s*\w+\.(\w+)\);$/gm)) {
      if (!new RegExp(`static\\s+(?:async\\s+)?${method}\\s*\\(`).test(text)) {
        missing.push(`${path.relative(ROOT, file)}: ${method}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
