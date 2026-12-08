// Compare a site's runtime/ folder with the vendored reference runtime, file by file.
// The project's rule: the runtime is used unchanged (the agentify-website skill says to
// copy it unchanged, and our conformance argument depends on it being the reference).
//
//   node tools/verify-runtime.mjs   checks both sites; exits 1 on any difference
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SITES, VENDOR } from "./sites.mjs";

/**
 * :param dir: A folder.
 * :return: Every file path under it, relative, sorted.
 */
async function listFiles(dir, prefix = "") {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = path.join(prefix, entry.name);
    if (entry.isDirectory()) {
      out.push(...await listFiles(path.join(dir, entry.name), rel));
    } else {
      out.push(rel);
    }
  }
  return out.sort();
}

async function sha256(file) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

/**
 * :param siteDir: A site folder.
 * :return: A list of differences; empty when identical.
 */
export async function compareRuntime(siteDir) {
  const reference = path.join(VENDOR, "runtime");
  const copy = path.join(siteDir, "runtime");
  const diffs = [];
  let refFiles;
  let copyFiles;
  try {
    refFiles = await listFiles(reference);
    copyFiles = await listFiles(copy);
  } catch (error) {
    return [`cannot read: ${error.message}`];
  }
  for (const file of refFiles) {
    if (!copyFiles.includes(file)) {
      diffs.push(`missing ${file}`);
    } else if (await sha256(path.join(reference, file)) !== await sha256(path.join(copy, file))) {
      diffs.push(`changed ${file}`);
    }
  }
  for (const file of copyFiles) {
    if (!refFiles.includes(file)) {
      diffs.push(`extra ${file}`);
    }
  }
  return diffs;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let failed = false;
  for (const site of Object.values(SITES)) {
    const diffs = await compareRuntime(site.dir);
    console.log(`${site.label}: ${diffs.length ? `DIFFERS (${diffs.join(", ")})` : "identical to the reference runtime"}`);
    failed ||= diffs.length > 0;
  }
  process.exit(failed ? 1 : 0);
}
