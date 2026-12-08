// This site's service worker. Its only job: serve the site's published default router,
// <site base>rule-router/v1/chat/completions, from the deterministic rule model in
// rule-model.js, so the agent network runs with no key and no network access (spec
// section 4, "Default inference"). Every other request passes through untouched; it
// caches nothing.
importScripts("./rule-model.js");

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// A page that loaded before this worker activated asks it to take control.
self.addEventListener("message", (event) => {
  if (event.data === "claim") {
    event.waitUntil(self.clients.claim());
  }
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || url.pathname !== `${scope.pathname}rule-router/v1/chat/completions`) {
    return;
  }
  event.respondWith(answer(event.request));
});

/**
 * :param request: The runtime's chat-completions request.
 * :return: A streamed (server-sent events) response, or a 400 for a request it cannot read.
 */
async function answer(request) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { "Content-Type": "text/plain" } });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response("The rule router could not read the request.", { status: 400, headers: { "Content-Type": "text/plain" } });
  }
  const reply = self.FernhillRuleModel.respond(body);
  return new Response(self.FernhillRuleModel.toSse(reply), {
    status: 200,
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Nsdeploy-LLM-Route": "fernhill-rule-router" },
  });
}
