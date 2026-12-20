// Push, not poll and not watch: the server sends an event when a plugin has been rebuilt, and the page
// reloads itself. A standalone page holds one event stream. A page inside the shell's frame gets the same
// message from the shell instead, so a browser's per-host connection limit is not spent on every frame.
type Reload = { plugin: string };

export function live(name: string, options: { onPlugins?: () => void } = {}) {
  const reload = (message: Reload) => {
    if (message.plugin !== name) return;
    console.info(`bluejay: ${name} was pushed, reloading`);
    location.reload();
  };

  // ?nolive opens no event stream, for a tool that waits for the network to go quiet.
  if (new URLSearchParams(location.search).has("nolive")) return;

  if (window.self !== window.top) {
    addEventListener("message", (event) => {
      if (event.origin === location.origin && event.source === window.parent && event.data?.type === "reload") reload(event.data);
    });
    return;
  }

  const events = new EventSource("/api/events");
  events.addEventListener("reload", (event) => {
    const message = JSON.parse((event as MessageEvent<string>).data) as Reload;
    reload(message);
    for (const frame of document.querySelectorAll("iframe")) frame.contentWindow?.postMessage({ type: "reload", ...message }, location.origin);
  });
  events.addEventListener("plugins", () => options.onPlugins?.());
  console.info(`bluejay: ${name} listening for pushes`);
}
