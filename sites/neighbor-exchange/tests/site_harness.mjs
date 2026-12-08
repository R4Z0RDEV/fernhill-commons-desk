// Shared setup for the Neighbor Exchange tests: a pinned clock, a DOM stand-in built from
// index.html, a fetch that reads this site's own files and nothing else, and the page.
// Each test file imports this module once; node --test runs each file in its own process.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Clock } from "../js/calendar.js";
import { StubDocument } from "./stub_document.mjs";
import { StubOption } from "./stub_option.mjs";
import { EXCHANGE } from "../../../tools/test-origins.mjs";

/** The page's address in these tests. */
export const BASE = EXCHANGE.base;
/** The page origin: what the runtime puts in a confirmation item (actions.js). */
export const ORIGIN = EXCHANGE.origin;
export const NETWORK_NAME = "fernhill_neighbor_exchange";

// Tuesday, 8 December 2026, 10:00 local time: fixed so day-based answers never drift.
Clock.fixed = "2026-12-08T10:00:00";

const SITE = new URL("../", import.meta.url);

globalThis.document = StubDocument.fromHtml(await readFile(new URL("index.html", SITE), "utf8"), `${BASE}/`);
globalThis.Option = StubOption;

// Only this site's own files can be fetched, from disk. Anything else fails loudly, so a
// test can never reach a real server.
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  if (url.protocol !== "file:" || !url.href.startsWith(SITE.href)) {
    throw new Error(`Test fetch refused: ${url.href}`);
  }
  const body = await readFile(fileURLToPath(url), "utf8");
  return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
};

export const { App } = await import("../js/app.js");
export const { registerActions } = await import("../site-actions.js");
export const { AssistantMount } = await import("../site.js");

/**
 * :return: The published network JSON and manifest.
 */
export async function published() {
  return {
    config: JSON.parse(await readFile(new URL(`${NETWORK_NAME}.network.json`, SITE), "utf8")),
    manifest: JSON.parse(await readFile(new URL("agent-manifest.json", SITE), "utf8")),
  };
}
