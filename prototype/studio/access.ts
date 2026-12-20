import type { IncomingMessage } from "node:http";
import type { WebSocket } from "ws";
import type { Question } from "../chat/channel.ts";

export type Access = {signal:AbortSignal} & (
  | {mode:"developer"}
  | {mode:"assistant"; explain:(question:Question) => string | Promise<string>}
);
export type SiteBackend = {
  studio?:boolean;
  fetch:(request:Request) => Response | Promise<Response>;
  access:(request:IncomingMessage) => Access | undefined;
};

// Invalidate existing connections on logout, account switch or expiry.
export function bindSession(socket:WebSocket, access:Access) {
  const close = () => socket.close(4001,"Session ended");
  if (access.signal.aborted) return close();
  access.signal.addEventListener("abort",close,{once:true});
  socket.once("close",() => access.signal.removeEventListener("abort",close));
}
