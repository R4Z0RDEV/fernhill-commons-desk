// The two sites of this project, where they are served locally, and where the reference
// tooling lives. Every tool in this folder reads this list.
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const VENDOR = path.join(ROOT, "vendor", "agentify-website");
export const CONFIG = path.join(ROOT, "deploy.config.json");

/**
 * Each site: its folder, its network, and the local address used for development. The two
 * local addresses use different host names (127.0.0.1 and localhost) so they are different
 * origins, as two hosted sites are, and so the runtime's loopback key cookie stays apart.
 */
export const SITES = {
  commonsDesk: {
    dir: path.join(ROOT, "sites", "commons-desk"),
    network: "fernhill_commons_desk",
    label: "Fernhill Commons Desk",
    partner: "neighborExchange",
    local: { host: "127.0.0.1", openAs: "127.0.0.1", port: 8080 },
  },
  neighborExchange: {
    dir: path.join(ROOT, "sites", "neighbor-exchange"),
    network: "fernhill_neighbor_exchange",
    label: "Fernhill Neighbor Exchange",
    partner: "commonsDesk",
    local: { host: "127.0.0.1", openAs: "localhost", port: 8081 },
  },
};

/**
 * :param base: A site base URL, with or without a trailing slash.
 * :return: The base with exactly one trailing slash.
 */
export function withSlash(base) {
  return base.endsWith("/") ? base : `${base}/`;
}

/**
 * :param base: A site base URL.
 * :param network: A network name.
 * :return: The network URL (spec section 3.2): the base, then the network name.
 */
export function networkUrl(base, network) {
  return `${withSlash(base)}${network}`;
}
