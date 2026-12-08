// Starts this site's in-browser rule router (sw.js) before the agent runtime boots, so the
// runtime's first model call to the published default router is answered locally.
//
// The router is a service worker on this site's own origin. If the browser does not run
// it (no service-worker support, some private modes, a hard reload), the runtime still
// boots: its model calls to the default router then fail with a visible error, nothing
// is represented as an answer, and the visitor can add their own key instead.
//
// The page enforces Trusted Types (require-trusted-types-for 'script'), so the worker's
// URL goes through the runtime's one allowed policy. Import it by the same URL the runtime
// uses, so there is one copy of the module and one policy.
import { trustedScriptUrl } from "../runtime/trusted-types.js";

/**
 * Registers the service worker and waits until it controls this page.
 */
export class RuleRouter {
  static TIMEOUT_MS = 8000;

  /**
   * :return: True when the rule router controls this page.
   */
  static async ready() {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return false;
    }
    try {
      const container = navigator.serviceWorker;
      const registration = await container.register(trustedScriptUrl(new URL("../sw.js", import.meta.url).href), {
        scope: new URL("../", import.meta.url).pathname,
      });
      if (container.controller) {
        return true;
      }
      const controlled = new Promise((resolve) => container.addEventListener("controllerchange", () => resolve(true), { once: true }));
      const timeout = new Promise((resolve) => setTimeout(() => resolve(false), RuleRouter.TIMEOUT_MS));
      await container.ready;
      // A page that loaded before the worker activated, or after a hard reload, asks the
      // worker to take control of it.
      (registration.active || registration.waiting || registration.installing)?.postMessage("claim");
      return (await Promise.race([controlled, timeout])) || !!container.controller;
    } catch (error) {
      console.error("The in-browser rule router could not start", error);
      return false;
    }
  }
}
