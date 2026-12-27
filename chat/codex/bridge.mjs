// Optional live follow-ups for a local app server. Initial prompts still use Herdr.
import { connect } from "../herdr/bridge.mjs";
import { steer } from "./steer.mjs";

await connect(steer);
