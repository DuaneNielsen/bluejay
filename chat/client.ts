import {Client, StreamableHTTPClientTransport} from "@modelcontextprotocol/client";
import {invite} from "../shared/invitation.ts";
import {text} from "node:stream/consumers";

const port = Number(process.env.PORT ?? 17421);
if (port === 7410) throw Error("Port reserved for the portal");
const client = new Client({name:"bluejay-chat",version:"1"});
const [replyTo, flag, title, ...steps] = process.argv.slice(2);
const inspect = replyTo==="--inspect" || replyTo==="--live";
if (!inspect && flag && flag !== "--tour") throw Error("Expected --tour title page/widget=caption ...");
const bodyText = replyTo && !inspect ? await text(process.stdin) : "";
const message = flag && !inspect ? invite(bodyText,title,steps) : bodyText;
try {
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+port+"/mcp")));
  const response = await client.callTool(replyTo==="--live"
    ? {name:"inspect_highlight",arguments:{browserId:flag}}
    : inspect ? {name:"inspect_selection",arguments:{messageId:flag,detail:title ?? "text"}} : replyTo
    ? {name:"post_chat", arguments:{replyTo, text:message}}
    : {name:"current_channel",arguments:{}});
  const first = response.content[0];
  if (first.type==="image" && typeof first.data==="string") {
    process.stdout.write(Buffer.from(first.data,"base64"));
  } else {
    const body = (response.content as {text:string}[])[0].text;
    if (response.isError) throw Error(body);
    console.log(JSON.stringify(JSON.parse(body), null, 2));
  }
} finally { await client.close(); }
