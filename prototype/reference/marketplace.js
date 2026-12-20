// All clients share the same read-only repository published by Efficient MCP.
export function surveyPlugins(origin) {
  const url = new URL("/marketplace.git", origin).href;
  const plugin = "survey-briefing@fieldnotes-local";
  const steps = [
    ["Claude Code", "claude plugin marketplace add " + url, "claude plugin install " + plugin],
    ["Codex", "codex plugin marketplace add " + url, "codex plugin add " + plugin],
    // agy installs from a directory and can't register an arbitrary Git marketplace.
    ["Antigravity", "git clone --depth 1 " + url + " fieldnotes-marketplace",
      "agy plugin install ./fieldnotes-marketplace/plugins/survey-briefing"],
  ];
  return steps.map(([client,marketplace,commands]) => ({
    id:"survey-briefing",title:"Survey briefing",version:"0.3.0",client,marketplace,commands,
  }));
}
