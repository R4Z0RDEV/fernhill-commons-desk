// The two sites' current addresses, from deploy.config.json, and what the runtime derives
// from them, for the tests. Tests read these instead of fixed addresses, so they pass both
// on the local development addresses and after tools/set-origins.mjs points the sites at
// their public URLs.
import { readFileSync } from "node:fs";
import { parseExternalAgent } from "../vendor/agentify-website/runtime/kernel.js";
import { safeName } from "../vendor/agentify-website/runtime/runner.js";

const config = JSON.parse(readFileSync(new URL("../deploy.config.json", import.meta.url), "utf8"));

/**
 * :param base: A site base URL.
 * :param network: Its network name.
 * :return: Everything a test needs about one site.
 */
function describe(base, network) {
  const trimmed = base.replace(/\/$/, "");
  const url = new URL(base);
  const networkUrl = `${trimmed}/${network}`;
  return {
    base: trimmed,
    page: `${trimmed}/`,
    origin: url.origin,
    host: url.host,
    network: network,
    networkUrl: networkUrl,
    toolName: safeName(parseExternalAgent(networkUrl, "https://caller.invalid").agentName),
    ruleRouter: `${trimmed}/rule-router/v1`,
  };
}

export const DESK = describe(config.commonsDesk, "fernhill_commons_desk");
export const EXCHANGE = describe(config.neighborExchange, "fernhill_neighbor_exchange");

/**
 * :param text: Text to put in a regular expression.
 * :return: The text with regular-expression characters escaped.
 */
export function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * :param base: A site base (no trailing slash).
 * :param url: A requested URL.
 * :return: The path of the URL relative to the base, or null when it is not under it.
 */
export function underBase(base, url) {
  const href = String(url).split("?")[0];
  return href.startsWith(`${base}/`) ? decodeURIComponent(href.slice(base.length + 1)) : null;
}
