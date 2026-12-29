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

  bind(port,agent,steer);
}

// Retry transport loss only. Never follow a name or replay a prompt here.
const backoff = [1000,2000,4000,8000,16000];
async function retry(port,agent,steer,attempt) {
  for (;attempt<backoff.length;attempt++) {
    await delay(backoff[attempt]);
    let current;
    try {
      const info = await run(binary,["agent","get",agent.pane_id],{timeout:5000});
      current = JSON.parse(info.stdout).result.agent;
    } catch { continue; }
    if (current?.pane_id!==agent.pane_id || current.agent_session?.value!==agent.agent_session.value ||
        (agent.name && current.name!==agent.name)) break;
    return bind(port,agent,steer,attempt+1);
  }
  console.error("Chat disconnected. Connect again from the intended agent pane.");
  process.exitCode = 1;
}

function bind(port,agent,steer,attempt=0) {
  const pane = agent.pane_id;
  const session = agent.agent_session.value;
  const socket = new WebSocket("ws://127.0.0.1:" + port + "/__bluejay/bridge");
  const cli = fileURLToPath(new URL("../client.ts", import.meta.url));
  const busy = new Set(["guard_not_idle","guard_input_not_empty","guard_input_unverifiable","agent_blocked","agent_not_ready"]);
  let nextAgent;
  let checking = false;
  let requested = false;
  let unavailable = false;
  let heartbeat;
  function report(state) {
    unavailable = state==="unavailable";
    if (socket.readyState===WebSocket.OPEN) {
      // Reset the retry budget only after a full heartbeat, never on open.
      if (state==="ready") attempt = 0;
      socket.send(JSON.stringify({type:"health",state}));
    }
  }
  async function check(reconnect=false) {
    if (socket.readyState!==WebSocket.OPEN) return;
    if (checking) {
      requested ||= reconnect;
      return;
    }
    checking = true;
    try {
      // Only an explicit request can follow a stable name to a new session.
      const target = reconnect && agent.name ? agent.name : pane;
      const info = await run(binary,["agent","get",target],{timeout:5000});
      const current = JSON.parse(info.stdout).result.agent;
      if (!current.pane_id || !current.agent_session?.value ||
          (agent.name && current.name!==agent.name)) return report("unavailable");
      if (current.pane_id===pane && current.agent_session.value===session)
        return report("ready");
      report("unavailable");
      if (reconnect && agent.name) {
        nextAgent = current;
        socket.close(1000);
      }
    } catch {
      report("unavailable");
    } finally {
      checking = false;
      if (requested) {
        requested = false;
        void check(true);
      }
    }
  }
  socket.onopen = () => {
    clearTimeout(handshake);
    heartbeat = setInterval(()=>check(),15000);
    socket.send(JSON.stringify({health:true,name:agent.name || agent.agent_session.agent || "Herdr agent",pane,session}));
  };
  // A refused connection can emit error without close in Node.
  let ended = false;
  const handshake = setTimeout(()=>socket.close(),5000);
  socket.onclose = socket.onerror = event => {
    if (ended) return;
    ended = true;
    clearTimeout(handshake);
    clearInterval(heartbeat);
    if (nextAgent) return bind(port,nextAgent,steer);
    if (event.code===undefined || [1001,1005,1006,1011,1012,1013].includes(event.code))
      return retry(port,agent,steer,attempt);
    if (event.code !== 1000) console.error(event.reason);
    process.exitCode = event.code === 1000 ? 0 : 1;
  };

  // Serialize submissions only. Answers can arrive in any order.
  let delivery = Promise.resolve();
  socket.onmessage = event => {
    if (JSON.parse(event.data).type==="reconnect") return check(true);
    const until = Date.now() + 120000;
    delivery = delivery.then(() => deliver(event, until)).catch(err => console.error(err.message));
  };
  async function deliver(event, until) {
    const {id,text,page,selected,channel,context,inspectable} = JSON.parse(event.data);
    const notify = (status,detail,delivery) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({id,status,detail,delivery}));
    };
    const prompt = [
      "[BlueJay " + port + " " + id + "]",
      "Viewer: " + JSON.stringify({page,selected,channel,context}),
      ...(inspectable ? ["Inspect the original highlight with inspect_selection(messageId, detail=text|image) or PORT="+port+" node "+JSON.stringify(cli)+" --inspect "+id] : []),
      "Reply to this viewer via post_chat with replyTo " + id + " on port " + port + ".",
      "CLI alternative: pipe your reply to PORT=" + port + " node " + JSON.stringify(cli) + " " + id,
      "For a walkthrough invitation, append --tour 'Title' 'page/widget=caption' ... to the CLI. The reply includes its own Start walkthrough button.",
      "Reply explicitly unless automatic replies are enabled for this session.",
      "", text,
    ].join("\n");
    // Retry only explicit refusals, never an ambiguous timeout after submission.
    let waiting = false;
    while (socket.readyState === WebSocket.OPEN) {
      if (unavailable) return notify("Failed","Agent unavailable","unsent");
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
          if (["agent_not_found","pane_not_found","guard_session_mismatch","guard_session_unknown"].includes(code))
            report("unavailable");
          return;
        }
        if (steer && code === "guard_not_idle") {
          const current = await run(binary, ["agent","get",pane], {timeout:3000})
            .then(info => JSON.parse(info.stdout).result.agent).catch(() => null);
          if (current && (current.pane_id !== pane || current.agent_session?.value !== session)) {
            notify("Failed","guard_session_mismatch","unsent");
            report("unavailable");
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
