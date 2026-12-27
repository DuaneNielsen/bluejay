// Runs as a Herdr pane action. Never infer the active pane from global focus.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const {HERDR_ENV, HERDR_BIN_PATH: binary, HERDR_PANE_ID: pane} = process.env;
async function previewPort() {
  const input = process.argv[2];
  if (input !== "--choose-port") return input;
  try {
    const result = await run("zenity", ["--entry","--title=Blue Jay Chat","--text=Local preview port"]);
    return result.stdout.trim();
  } catch (error) {
    if (error.code === 1) return; // Cancelled
    throw Error("Port picker unavailable. Run node chat/herdr/bridge.mjs PORT in the agent pane.");
  }
}

export async function connect(steer) {
  if (HERDR_ENV !== "1" || !binary || !pane) throw Error("Run the Blue Jay action inside a Herdr pane");
  const raw = await previewPort();
  if (raw === undefined && process.argv[2] === "--choose-port") return;
  const port = Number(raw);
  if (!/^\d{4,5}$/.test(raw) || !Number.isInteger(port) || port < 1024 || port > 65535 || port === 7410) throw Error("Invalid preview port");
  const info = await run(binary, ["agent","get",pane], {timeout:5000});
  const agent = JSON.parse(info.stdout).result.agent;
  const session = agent.agent_session?.value;
  if (agent.pane_id !== pane || typeof session !== "string" || !session.trim())
    throw Error("Select a Herdr agent pane with a recorded session");

  const socket = new WebSocket("ws://127.0.0.1:" + port + "/__bluejay/bridge");
  const cli = fileURLToPath(new URL("../client.ts", import.meta.url));
  const busy = new Set(["guard_not_idle","guard_input_not_empty","guard_input_unverifiable","agent_blocked","agent_not_ready"]);
  socket.onopen = () => socket.send(JSON.stringify({name:agent.name || agent.agent_session.agent || "Herdr agent",pane,session}));
  socket.onclose = event => {
    if (event.code === 1008) console.error(event.reason);
    process.exitCode = event.code === 1000 ? 0 : 1;
  };
  socket.onerror = () => console.error("Unable to connect to the Blue Jay preview");
  // Serialize submissions only. Answers can arrive in any order.
  let delivery = Promise.resolve();
  socket.onmessage = event => {
    const until = Date.now() + 120000;
    delivery = delivery.then(() => deliver(event, until)).catch(err => console.error(err.message));
  };
  async function deliver(event, until) {
    const {id,text,page,selected,channel,context} = JSON.parse(event.data);
    const notify = (status,detail,delivery) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({id,status,detail,delivery}));
    };
    const prompt = [
      "[BlueJay " + port + " " + id + "]",
      "Viewer: " + JSON.stringify({page,selected,channel,context}),
      "Reply to this viewer via post_chat with replyTo " + id + " on port " + port + ".",
      "CLI alternative: pipe your reply to PORT=" + port + " node " + JSON.stringify(cli) + " " + id,
      "For a walkthrough invitation, append --tour 'Title' 'page/widget=caption' ... to the CLI. The reply includes its own Start walkthrough button.",
      "Reply explicitly unless automatic replies are enabled for this session.",
      "", text,
    ].join("\n");
    // Retry only explicit refusals, never an ambiguous timeout after submission.
    let waiting = false;
    while (socket.readyState === WebSocket.OPEN) {
      if (Date.now() >= until) return notify("Failed","Timed out waiting for the pane.","unsent");
      try {
        await run(binary, ["agent","prompt",pane,prompt,"--guard-session",session], {timeout:10000});
        notify("Sent");
        return;
      } catch (err) {
        let code;
        try { code = JSON.parse(err.stderr).error.code; } catch { /* unknown outcome */ }
        if (!busy.has(code) || Date.now() >= until) {
          notify("Failed", code || "Delivery unknown. Check the pane before resending.",code ? "unsent" : "unknown");
          if (code === "guard_session_mismatch" || code === "guard_session_unknown") socket.close();
          return;
        }
        if (steer && code === "guard_not_idle") {
          const current = await run(binary, ["agent","get",pane], {timeout:3000})
            .then(info => JSON.parse(info.stdout).result.agent).catch(() => null);
          if (current && (current.pane_id !== pane || current.agent_session?.value !== session)) {
            notify("Failed","guard_session_mismatch","unsent");
            socket.close();
            return;
          }
          if (current?.agent_status === "working") {
            // Keep the original turn's Stop hook bound to its first message.
            const followUp = "Live Blue Jay follow-up. Reply via the CLI now, then continue.\n" +
              prompt.replace("Reply explicitly unless automatic replies are enabled for this session.",
                "This follow-up needs an explicit reply.");
            try {
              if (await steer(session, followUp, () => socket.readyState === WebSocket.OPEN)) {
                notify("Sent");
                return;
              }
            } catch (error) {
              notify("Failed",error.message);
              return;
            }
          }
        }
        if (!waiting) notify("Waiting for agent");
        waiting = true;
        await delay(1000);
      }
    }
  };
}

if (import.meta.main) await connect();
