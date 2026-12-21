import { homedir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";

// false means no input was accepted. Never retry an unacknowledged write.
export function steer(threadId, text, connected) {
  const home = process.env.CODEX_HOME || join(homedir(), ".codex");
  const path = join(home, "app-server-control", "app-server-control.sock");
  return new Promise((resolve, reject) => {
    const ws = new WebSocket("ws+unix://" + path + ":/");
    let expectedTurnId;
    const timer = setTimeout(disconnected, 3000);
    function finish(result) {
      clearTimeout(timer);
      resolve(result);
      ws.terminate();
    }
    function disconnected() {
      if (expectedTurnId) reject(Error("Delivery unknown. Check the pane before resending."));
      finish(false);
    }
    const send = (method, params, id) => ws.send(JSON.stringify({method, params, id}));
    ws.on("error", disconnected);
    ws.on("close", disconnected);
    ws.on("open", () => send("initialize", {clientInfo:{name:"bluejay",version:"0.1"}}, 1));
    ws.on("message", raw => {
      let response;
      try { response = JSON.parse(raw.toString()); } catch { return disconnected(); }
      const {id,result,error} = response;
      if (id === undefined) return;
      if (error) return finish(false);
      if (id === 1) {
        send("initialized", {});
        send("thread/turns/list", {threadId, limit:1, itemsView:"notLoaded"}, 2);
      } else if (id === 2) {
        const turn = result?.data?.[0];
        if (!connected() || !turn?.id || turn.status !== "inProgress") return finish(false);
        expectedTurnId = turn.id;
        send("turn/steer", {threadId, expectedTurnId, input:[{type:"text",text}]}, 3);
      } else if (id === 3) {
        if (result?.turnId !== expectedTurnId) return disconnected();
        finish(true);
      }
    });
  });
}
