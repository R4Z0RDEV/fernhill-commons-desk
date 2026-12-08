// Build (or, with --check, verify) both sites with the reference build script from the
// agentic-web repository's agentify-website skill, then check that each site's runtime is
// byte for byte the reference runtime.
//
//   node tools/build-all.mjs          writes each <network>.network.json and the generated files
//   node tools/build-all.mjs --check  writes nothing; fails on any error, warning or stale file
import { spawnSync } from "node:child_process";
import path from "node:path";
import { SITES, VENDOR } from "./sites.mjs";
import { compareRuntime } from "./verify-runtime.mjs";

const check = process.argv.includes("--check");
let failed = false;

for (const [key, site] of Object.entries(SITES)) {
  const args = [
    path.join(VENDOR, "scripts", "build_network.mjs"),
    path.join(site.dir, `${site.network}.hocon`),
    "--manifest", path.join(site.dir, "agent-manifest.json"),
  ];
  if (check) {
    args.push("--check");
  }
  console.log(`\n=== ${site.label} (${key}) ===`);
  const run = spawnSync(process.execPath, args, { encoding: "utf8" });
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  const warned = /^WARNING:/m.test(run.stdout);
  if (run.status !== 0) {
    console.log(`FAILED: build_network.mjs exited with ${run.status}.`);
    failed = true;
  } else if (check && warned) {
    console.log("FAILED: the build printed warnings; this project allows none.");
    failed = true;
  }
  const diff = await compareRuntime(site.dir);
  if (diff.length) {
    console.log(`FAILED: ${path.relative(process.cwd(), site.dir)}/runtime differs from the reference runtime:`);
    for (const line of diff) {
      console.log(`  - ${line}`);
    }
    failed = true;
  } else {
    console.log("OK: runtime/ is byte-identical to the reference runtime.");
  }
}

console.log(failed ? "\nBUILD CHECK FAILED" : `\nOK: both sites ${check ? "are up to date and valid" : "built"}.`);
process.exit(failed ? 1 : 0);
