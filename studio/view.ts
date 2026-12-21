import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const [id, page, selected, ...steps] = process.argv.slice(2);
const port = Number(process.env.PORT ?? 17420);
if (port === 7410) throw new Error("7410 is reserved for the portal");
const client = new Client({name: "bluejay-view", version: "1"});
async function call(name: string, args = {}) {
  const result = await client.callTool({name, arguments: args});
  const text = (result.content as { text: string }[])[0].text;
  if (result.isError) throw new Error(text);
  return JSON.parse(text);
}
try {
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:" + port + "/mcp")));
  const { browsers } = await call("describe_navigation");
  const ids: string[] = id ? [id] : browsers;
  if (ids.length === 0) console.log("No viewer connected. Open the preview in a browser.");
  for (const browserId of ids) {
    if (page === "--point") {
      if (!selected || !steps.length) throw Error("Expected --point widget caption");
      const {location} = await call("inspect_location", {browserId});
      await call("present_guide", {browserId, guide:{
        mode:"tour", title:"Chat",
        steps:[{page:location.page, selected, label:steps.join(" ")}],
      }});
    } else if (page === "--tour" || page === "--choose") {
      const guide = {
        title: selected, mode: page.slice(2),
        steps: steps.map(step => {
          const split = step.indexOf("=");
          if (split < 1) throw new Error("Expected page/widget=caption");
          const [page, selected] = step.slice(0, split).split("/");
          return {page, selected, label: step.slice(split + 1)};
        }),
      };
      await call("present_guide", {browserId, guide});
    } else if (page) {
      const {location} = await call("inspect_location", {browserId});
      await call("navigate", {browserId, address: {plugin: location.plugin, page, selected}});
    }
    console.log(JSON.stringify((await call("describe_navigation", {browserId})).navigation, null, 2));
  }
} finally { await client.close(); }
