// Serve both sites locally, each on its own origin, with the reference server from the
// agentify-website skill. It sends Access-Control-Allow-Origin: * on the public agent
// files and never blocks framing of bridge/, as a real host must (spec section 3.3).
//
//   node tools/serve-local.mjs [--log <folder>]
//
// Then open http://127.0.0.1:8080/ (Commons Desk) and http://localhost:8081/ (Neighbor
// Exchange). Stop with Ctrl+C.
import { spawn } from "node:child_process";
import path from "node:path";
import { SITES, VENDOR } from "./sites.mjs";

const logIndex = process.argv.indexOf("--log");
const logDir = logIndex > -1 ? process.argv[logIndex + 1] : null;
const children = [];

for (const [key, site] of Object.entries(SITES)) {
  const args = [
    path.join(VENDOR, "scripts", "serve_site.mjs"),
    site.dir,
    "--host", site.local.host,
    "--port", String(site.local.port),
    "--open-as", site.local.openAs,
  ];
  if (logDir) {
    args.push("--log", path.join(logDir, `${key}.jsonl`));
  }
  const child = spawn(process.execPath, args, { stdio: ["ignore", "inherit", "inherit"] });
  children.push(child);
}

const stop = () => {
  for (const child of children) {
    child.kill("SIGTERM");
  }
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
