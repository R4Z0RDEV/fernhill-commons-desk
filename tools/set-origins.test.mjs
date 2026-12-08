// set-origins.mjs, on a copy of the project: production addresses (two origins, one under
// a subpath, which renames a partner tool) give files that pass the reference build check
// with no warning, and going back to the local addresses restores every file exactly.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILES = [
  "deploy.config.json",
  "sites/commons-desk/fernhill_commons_desk.hocon",
  "sites/commons-desk/fernhill_commons_desk.network.json",
  "sites/commons-desk/agent-manifest.json",
  "sites/commons-desk/index.html",
  "sites/commons-desk/js/site-config.js",
  "sites/commons-desk/directory.json",
  "sites/neighbor-exchange/fernhill_neighbor_exchange.hocon",
  "sites/neighbor-exchange/fernhill_neighbor_exchange.network.json",
  "sites/neighbor-exchange/agent-manifest.json",
  "sites/neighbor-exchange/index.html",
  "sites/neighbor-exchange/js/site-config.js",
];

function run(dir, args) {
  return spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8" });
}

test("set-origins: production addresses build cleanly, and the local ones restore every file", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "fernhill-origins-"));
  try {
    for (const part of ["sites", "tools", "vendor", "deploy.config.json", "package.json"]) {
      await cp(path.join(ROOT, part), path.join(dir, part), { recursive: true });
    }
    const local = JSON.parse(await readFile(path.join(dir, "deploy.config.json"), "utf8"));
    const before = Object.fromEntries(await Promise.all(FILES.map(async (file) => [file, await readFile(path.join(dir, file), "utf8")])));

    const prod = run(dir, ["tools/set-origins.mjs", "--commons-desk", "https://fernhill-demo.github.io/fernhill-commons-desk/", "--neighbor-exchange", "https://fernhill-neighbors.github.io/"]);
    assert.equal(prod.status, 0, prod.stdout + prod.stderr);
    assert.doesNotMatch(prod.stdout, /WARNING|ERROR/);
    const check = run(dir, ["tools/build-all.mjs", "--check"]);
    assert.equal(check.status, 0, check.stdout);
    const exchangeHocon = await readFile(path.join(dir, FILES[7]), "utf8");
    assert.match(exchangeHocon, /"https:\/\/fernhill-demo\.github\.io\/fernhill-commons-desk\/fernhill_commons_desk"/);
    assert.match(exchangeHocon, /ask fernhill_commons_desk_fernhill_commons_desk what is open/);
    const desk = JSON.parse(await readFile(path.join(dir, FILES[3]), "utf8"));
    assert.deepEqual(desk.allowed_peers, ["https://fernhill-neighbors.github.io"]);
    assert.equal(desk.llm_router.base_url, "https://fernhill-demo.github.io/fernhill-commons-desk/rule-router/v1");
    const page = await readFile(path.join(dir, FILES[4]), "utf8");
    assert.doesNotMatch(page, /Content-Security-Policy" content="[^"]*(localhost|127\.0\.0\.1)/);
    assert.match(page, /frame-src https:\/\/fernhill-neighbors\.github\.io;/);

    const back = run(dir, ["tools/set-origins.mjs", "--commons-desk", local.commonsDesk, "--neighbor-exchange", local.neighborExchange]);
    assert.equal(back.status, 0, back.stdout + back.stderr);
    for (const file of FILES) {
      assert.equal(await readFile(path.join(dir, file), "utf8"), before[file], `${file} was not restored`);
    }

    const same = run(dir, ["tools/set-origins.mjs", "--commons-desk", "https://same.example/a/", "--neighbor-exchange", "https://same.example/b/"]);
    assert.notEqual(same.status, 0, "two sites on one origin must be refused");
    const plain = run(dir, ["tools/set-origins.mjs", "--commons-desk", "http://example.com/", "--neighbor-exchange", "https://b.example/"]);
    assert.notEqual(plain.status, 0, "http on a public host must be refused");
    const ports = run(dir, ["tools/set-origins.mjs", "--commons-desk", "http://localhost:8080/", "--neighbor-exchange", "http://localhost:8081/"]);
    assert.notEqual(ports.status, 0, "two ports on one host name must be refused (shared cookies)");
    assert.match(ports.stderr, /different host names/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
