import {captureSelection} from "./selection.ts";
// Small viewing-only contract. Implementations must resolve navigate after the view is rendered.
export type Address = { plugin: string; page?: string; selected?: string };
export type Navigation = {
  guide?(guide: import("./activity.ts").Guide): Promise<void>;
  read(): Address;
  describe(): unknown | Promise<unknown>;
  navigate(address: Address): Promise<void>;
};
declare global { interface Window { bluejayNavigation?: Navigation } }
export function navigation(adapter: Navigation, remote = true) {
  const navigate = adapter.navigate.bind(adapter);
  adapter.navigate = async (address) => { await navigate(address); dispatchEvent(new Event("bluejay-location")); };
  window.bluejayNavigation = adapter;
  if (!remote || window.self !== window.top) return;
  let stopped = false;
  let socket: WebSocket;
  function connect() {
    socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/control/browser`);
    let queue = Promise.resolve();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.requestId) return;
      queue = queue.then(async () => {
        try {
          if (message.method === "highlight") {
            const location = adapter.read();
            const target = document.querySelector("[data-bj][data-picked]");
            const info = target && location.selected && target.getAttribute("data-bj")===location.selected
              ? captureSelection(target,false) : undefined;
            if (!info) throw Error("No readable widget is highlighted in this browser.");
            socket.send(JSON.stringify({requestId:message.requestId,result:{location,...info}}));
            return;
          }
          if (message.method === "navigate") await adapter.navigate(message.address);
          if (message.method === "guide") {
            if (!adapter.guide) throw new Error("This viewer does not support guides");
            await adapter.guide(message.address);
          }
          const result = { location: adapter.read(), url: location.href, ...(message.method === "describe" ? { targets: await adapter.describe() } : {}) };
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ requestId: message.requestId, result }));
        } catch (error) {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ requestId: message.requestId, error: (error as Error).message }));
        }
      });
    };
    socket.onclose = () => { if (!stopped) setTimeout(connect, 1000); };
  }
  connect();
  addEventListener("pagehide", () => { stopped = true; socket.close(); });
  addEventListener("pageshow", (event) => { if (event.persisted) { stopped = false; connect(); } });
}
export function checkPlugin(address: Address, name: string) {
  if (address.plugin !== name) throw new Error(`Dedicated window only supports ${name}`);
}
