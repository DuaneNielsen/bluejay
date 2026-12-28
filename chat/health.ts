type State = "offline" | "ready" | "unavailable" | "unverified" | "stale";
type Snapshot = {
  state:State;
  connected:boolean;
  changedAt:string;
  checkedAt:string|null;
};
export type ConnectionEvent = Snapshot & {
  event:"studio.chat.connection"|"studio.chat.reconnect";
  at:string;
};

// Target liveness is separate from the transport. Only a capable adapter's
// target reports extend the deadline. Polls and viewer traffic never do.
export class ChatHealth {
  private state:State = "offline";
  private changedAt = new Date().toISOString();
  private checkedAt:string|null = null;
  private timer?:ReturnType<typeof setTimeout>;
  private emit:(event:ConnectionEvent)=>void;
  constructor(emit:(event:ConnectionEvent)=>void) { this.emit = emit; }

  snapshot():Snapshot {
    const state = this.state;
    return {state, connected:state==="ready" || state==="unverified",
      changedAt:this.changedAt, checkedAt:this.checkedAt};
  }
  update(state:State) {
    clearTimeout(this.timer);
    if (state==="ready" || state==="unavailable") {
      this.checkedAt = new Date().toISOString();
      this.timer = setTimeout(()=>this.update("stale"),45000);
      this.timer.unref();
    } else if (state!=="stale") this.checkedAt = null;
    if (state===this.state) return;
    this.state = state;
    this.changedAt = new Date().toISOString();
    this.emit({...this.snapshot(),event:"studio.chat.connection",at:this.changedAt});
  }
  request() {
    this.emit({...this.snapshot(),event:"studio.chat.reconnect",at:new Date().toISOString()});
  }
}
