# Point at a widget and iterate in Chrome

From the repository root, use Node 24 and run `npm ci`.
Start one or both previews in separate terminals.

| Command | URL | Editable files |
| --- | --- | --- |
| `npm run dev` | http://127.0.0.1:17420/ | `example/` |
| `npm run cards` | http://127.0.0.1:17421/ | `dist/relay-cards/` |

Tile the windows. Both share sample stations. The cards chart shows page load time,
the table chart shows network latency. Shift-click a panel heading, chart or station, then tell your agent “make this bigger.” Escape clears the outline.
A regular click still follows links. Save a component or CSS file and Vite
updates the open preview. No build, service worker, portal, or backend needed.

The cards command copies the example once and appends `studio/cards.css`.
Restarting preserves edits. **The copy is disposable and ignored by Git.**
Move changes you want to keep back to the tracked example before cleaning
build output. Both versions share the viewer adapter and base CSS. Use
separate worktrees and different ports for independent framework changes.

## Agent controls

Run these from the repository root. Read the selection after the user
points. The browser sends no chat message. Use the returned browser ID to
present a change in that window. A reload or reconnect assigns a new ID.

```sh
npm run view
PORT=17421 npm run view
npm run view -- <browser-id> stations oslo
npm run view -- <browser-id> overview latency
```

Each server also exposes the three navigation tools at
`/mcp`. Use `describe_navigation` with a browser ID to read the page list,
available widget IDs, selected label and source file. `inspect_location`
reads the current page and selection. `navigate` accepts a browser ID and
an address such as `{"plugin":"relay","page":"stations","selected":"oslo"}`.
The active browser confirms the result. Navigation scrolls the target into
view and outlines it. Keep this local development server on loopback.

## Show an interaction

A walkthrough invitation includes its own **Start walkthrough** button in the
agent message. Click it to play that specific walkthrough in this window.
The same button replays the steps. Receiving a message leaves the page alone.
To send one, append the steps to the chat reply command.

```sh
printf '%s' 'Why did the photo appear so late?' | PORT=17421 npm run chat -- REQUEST_ID --tour 'The missing photo' 'load-1/image=Check when the image started.' 'load-1/api=The API supplied its URL.'
```

For a direct MCP or hook reply, end the message with a fenced `bluejay-tour`
JSON block containing `title` and `steps`. The viewer validates the attachment
and displays the invitation as a button. Each step contains `page`, `label`
and optionally `selected`.

For the built-in example, open **Chat** and select **Walk me through** in the
welcome message at the top. The table preview compares
stations. Cards investigates a slow checkout. Chat itself becomes the caption.
Type a question and press Enter to talk without leaving the current step.
Use **Next** to advance. **Chat** in the header opens the full conversation
and pauses the tour. The six-dot grip moves the bubble with a drag or the
arrow keys. Double-click the grip or press Enter on it to reset placement.

Drag the diagonal lines in the top-left corner or focus them and use the
arrow keys to resize around the bottom-right corner. Double-click the lines
or press Enter to reset the size. Full Chat and the walkthrough remember
separate sizes until the page reloads.

To point out one thing in the current view, use the browser ID reported by
`PORT=17421 npm run view`. For example, on the checkout waterfall run
`PORT=17421 npm run view -- BROWSER_ID --point api "This request took 69% of the page load."`

To author a tour, edit `tour` in `example/viewer.json`.
Each step names a page, an optional widget ID and a caption. Pass the tour
as the fourth argument to `viewer` in `main.js`. Omit it to hide the launcher.

The browser keeps the last 50 page changes, deliberate picks and answers in
session storage for this tab. The log survives reloads and stays out of the UI.
When a user says “link those two”, read `targets.history` with `npm run view`
and look for the last two picks across page changes. To revisit them, send
their page, widget ID and label as tour steps. Agent navigation and replay
do not add user picks. The log excludes field contents, voice and screenshots.

The standalone dev servers add a fourth MCP tool, `present_guide`. It takes
`{browserId, guide}` with the same guide shape as the example. Use a title
that explains the goal and 1–50 steps. From the CLI, replace `BROWSER_ID`
with an ID from the matching server.

```sh
npm run view -- BROWSER_ID --tour 'Trace a delay' 'overview/latency=Check the trend' 'stations/lisbon=Inspect Lisbon'
PORT=17421 npm run view -- BROWSER_ID --choose 'Which destination?' 'overview/snapshot=Station snapshot' 'overview/latency=Page load time' 'stations/oslo=Oslo details'
```

A choice opens without moving the user. They can click a listed destination
or a matching widget on the current page. Re-read `describe_navigation` or
`npm run view` to see `targets.guide` and `targets.history` in chronological
order. The latest `choose` entry carries the question and chosen address.
A dismissed prompt produces no answer. Esc closes the tools, then clears a
selection on the next press. Session history is available to local MCP clients.

## Start another viewer

Copy the example's source into a sibling directory in the repository root,
omitting node_modules. For instance, from a clean checkout with Git available,

```sh
mkdir my-viewer
git archive HEAD:example | tar -x -C my-viewer
PORT=17422 npm run dev -- my-viewer
```

1. Set the application name and page IDs in `viewer.json`. The first page
   is the default. Use simple URL-safe identifiers and links like `#stations`.
   Restart after editing the registry.
2. Follow `example/main.js`. Call `viewer(name, pages, show)` once. Resolve
   `show(page)` after rendering, including any data needed by target widgets.
   The walkthrough uses Vue and the adapter uses browser APIs. Vue's `nextTick` is the example's render signal.
3. Give each selectable widget a unique stable `data-bj` on its page, a
   human-readable `aria-label` and a relative `data-source`. These are explicit
   hints. The adapter does not infer source lines or capture screenshots.
4. Import `@bluejay/viewer.css` for the outline and visual defaults. App layout
   belongs in the app's stylesheet. Use `PORT=17422 npm run view` to inspect.

Run `npm run test:studio` to exercise two Chrome windows against a temporary
copy and see a save-to-render sample. The timer starts before the file write
and ends two animation frames after the new text becomes visible. It excludes
agent thinking time. Use `npm run typecheck` for the TypeScript tooling
and `npm test` for the original unit and protocol tests.

## Chat with a Herdr agent pane

Use this only with trusted local previews. Anyone with access to the preview
can send instructions to the connected coding agent. All tabs on one preview
share a conversation. Cards and Table have separate channels.

Use a Herdr build with `agent prompt --guard-session` and a recorded
agent session. Claude Code, Antigravity, Codex and other Herdr agents use
the same delivery path. No agent plugin is required.

Start the preview. From the repository root in a Herdr shell, link the
pane actions once:

```sh
herdr plugin link "$PWD/chat/herdr"
```

Focus the agent pane and choose **Blue Jay: connect this pane by port…**.
Enter the local preview port in the Zenity dialog. The Cards (17421),
Table (17420) and other presets still work. Without Zenity, have the
agent launch the bridge as a background process in its own pane, replacing
17421 with the preview port:

```sh
node chat/herdr/bridge.mjs 17421
```

The bridge uses `HERDR_ENV`, `HERDR_BIN_PATH` and `HERDR_PANE_ID` from
Herdr. Keep it running. A changed or unrecorded session requires a new
connection. Busy agents and unsent drafts wait up to two minutes for a
safe submission. An uncertain delivery is never retried.

Open **Chat** in the preview. Check the pane name before sending. Shift-click
a widget to include it along with the current page. Enter sends and Shift+Enter
starts a new line. To check the connection, ask which widget is selected.

When a user sends a message, the viewer captures the active walkthrough title,
step number, exact caption, page and target. The full conversation quotes the
step above the reply. A different widget selected after pausing travels
separately as `selected`. The most recent agent message, if immediately above
the reply, is referenced by ID with up to 600 characters of its text.
Use the message's `context` for these details even if the viewer has since
moved on. A viewer connected to an older running preview includes the same
information in a plain-text prefix until the preview restarts.

The Herdr action holds a WebSocket open to the preview. Up to ten messages
can be awaiting answers. Each has its own 15-minute timeout. Submissions
stay in order and replies can arrive in any order.

After a restart, reconnect the same agent session to the same project,
viewer name and port. Studio restores the latest 100 messages, including
confirmed answers, from a private file in `$XDG_STATE_HOME/bluejay/chat`
(default `~/.local/state/bluejay/chat`). Registering a different session
starts an empty conversation and replaces that snapshot. Signed-in site
chat stays on its original socket and never uses this storage.

**Not sent** means the request was refused. **Delivery unknown** means a
request may already have reached the agent. Check the pane first. Nothing
is replayed automatically. Choose **Resend** to submit a new request with
the original page, selection and reply context. A late reply can still
answer the original unknown request once. The Studio tab also remembers
outgoing questions awaiting a server receipt through a reload.

Every prompt includes its request ID and reply command. Use the preview's
`/mcp` tools `current_channel` and `post_chat({replyTo, text})` or pipe the
answer to the CLI. Only the first matching answer is accepted.
The CLI uses the same tools. Replace REQUEST_ID with the current message ID.

```sh
PORT=17421 npm run chat
printf '%s' 'My answer' | PORT=17421 npm run chat -- REQUEST_ID
```

### Optional Codex enhancements

For automatic final replies, install the local plugin in the same profile
as the target pane, restart Codex and review the hooks if prompted:

```sh
codex plugin marketplace add "$PWD/chat"
codex plugin add bluejay-chat@bluejay-local
```

The hooks pair a tagged prompt with its matching Stop event. To also deliver
follow-ups during a working turn, launch `node chat/codex/bridge.mjs 17421`
in place of the standard bridge with the pane's `CODEX_HOME`. This opt-in
launcher checks the session again after Herdr reports a busy agent, then
tries the local app server. Answer live follow-ups explicitly. The Stop
hook stays bound to the original message.

Run `npm run test:chat` to exercise the browser, MCP replies, and the
bridge with a stand-in Herdr CLI. This does not send prompts to a live pane.

## Show me two versions

Run `npm run compare` in the repository root. Two Chrome windows
open on the same Lisbon checkout with the API request highlighted. Both start
with the current inspector. Click a request to inspect it. Shift-click
points at a widget in either window without activating it.

When the coding agent runs the command inside its own Herdr agent pane,
`npm run compare -- --chat` also starts both chat bridges. Otherwise use the
**Blue Jay** pane actions for A and B after startup. The chat prompt includes
the channel name, page, and selected widget. Use `PORT=17422 npm run view`
for A and `PORT=17423 npm run view` for B. Add `--no-open` after the npm
argument separator to print URLs without opening Chrome.

Each run copies the viewer once, then creates two editable folders from that
snapshot. The launcher prints their paths under `dist/compare-*/`. Edit A
and B there for independent live updates. Changes under `shared/` affect
both. Use the folder printed by this run to keep the chosen design.
For example, if the user says “keep this one” in channel `relay-b`, run
the following with the actual B folder.

```sh
npm run keep -- dist/compare-XXXXXX/B --dry-run
npm run keep -- dist/compare-XXXXXX/B
git diff
git status --short
```

The command compares that side against the shared starting snapshot. It
copies changed and new files into the original source folder and preserves
the viewer name. If a destination has changed independently, a file was
removed, or the generated Cards metric or stylesheet changed, it stops
before writing. Review those cases manually. Check the result in a fresh
preview and commit the source changes. An existing comparison stays open
on its own snapshots. A new default comparison starts with the winner on
both sides. Custom overlays still apply when requested.

Stop the launcher before starting a new pair on the same ports.

To compare another viewer, run `npm run compare -- path/to/pair.json`.
Use a viewer folder containing `viewer.json`, with paths relative to the
repository root. Each optional overlay supplies files to add or replace
on one side. Omit `selected` to start without a selection.

```json
{
  "source": "example",
  "path": "/#overview",
  "selected": "snapshot",
  "variants": [
    { "label": "Original" },
    { "label": "Alternative" }
  ]
}
```

The built-in comparison adds the Relay cards data and styles to the common
snapshot. To revisit the inline design, use `"cards": true` with the path
`/?station=lisbon#load-1` and set `"overlay": "studio/inline"` on one variant.
A control with
both `data-bj` and `data-bj-point` updates the viewer selection on an ordinary
click, so chat follows the request being inspected.

### Point at a chart feature during a tour

A tour step normally outlines the selected `data-bj` widget and draws an
arrow to its edge. For a precise point, give the visible marker a matching
`data-bj-anchor` value. Relay pairs `data-bj="peak"` on the transaction
link with `data-bj-anchor="peak"` on the chart dot. During that step the
arrow and ring mark only the dot. The link remains available to keyboard
users.

When the selected link goes directly to the next step’s hash, clicking it
advances the same step as Next. Clicking elsewhere
in the app pauses guidance. Continue tour resumes on the current page if it
is part of the tour, or returns to the paused step otherwise.

### Connecting another chat provider

The chat component connects to Blue Jay over WebSocket. For assistant
access the site supplies an async `explain(question)` in its access
callback. For a developer adapter, start Studio without the Herdr bridge.
Connect a local process to `ws://127.0.0.1:PORT/__bluejay/bridge` and send
`{"name":"Research assistant","session":"my-session"}`. A pane label is
optional. Only one adapter can register at a time.

Each question includes an id, text, channel, page and any selected target
or reply context. Send `{"id":"…","status":"Sent"}` over that socket to
acknowledge delivery. Return the answer via MCP post_chat or POST JSON
`{"session":"my-session","replyTo":"…","text":"…"}` with the
`X-Bluejay-Hook: 1` header to `/__bluejay/reply`. See chat/channel.test.ts
for the pane-free round trip. Keep these developer endpoints on loopback.

### Pointing inside a panel

Hold Shift to preview the exact target. Shift-click to select it, or press
Escape to clear it. Try the number, icon, label and padding of the same
Fieldnotes counter. Padding selects the card.

Give the panel a stable `data-bj` key. Studio can pick descendants at any
depth without additional registration. A temporary key follows the DOM path
from the nearest named widget, so it survives reloads with the same structure.
Give reorderable records and individual chart marks their own stable keys.
An SVG is otherwise one target. Use `data-bj-whole` on a decorative wrapper
or title that should select its nearest named widget.

Use `data-bj-label` or `aria-label` on details for meaningful chat context.
Automatic picking does not read arbitrary text or input values into chat.

For richer table labels, call `pointDetails(panel, extraSelectors, rowKey)` from shared/pointing.ts
after rendering a public developer panel with a stable data-bj key.
Use a stable record ID for rowKey. Avoid panels containing secrets because
the selected label can be included in chat. Shift-hover previews the target.
Explicit data-bj targets retain their existing keys.

## Detect and recover a lost chat target

The Studio chat button shows **Offline** when the browser loses Studio, the
relay goes away, or the relay cannot reach its target. Open chat and choose
**Reconnect**. A busy agent can still receive queued work and is not an outage.
Reconnect never resends a prompt. Check delivery before resending anything.
The same conversation keeps its draft. A different session starts a separate
conversation and does not inherit drafts or pending sends.

If no adapter is connected, choose **Copy reconnection instructions** and
paste into the intended agent's terminal chat. The text includes the Studio
port, health check and a Herdr example. It omits chat history, drafts and
session identifiers. If clipboard access fails, select the text in the
recovery panel. Check the connected pane before sending. A browser that has
lost Studio itself retries automatically and cannot supply the handoff
until it receives a fresh Studio snapshot.

### Local monitoring

On the Studio loopback port, read health without reading the transcript.
Use the second command to request recovery, then check health again.

```sh
curl -fsS http://127.0.0.1:17420/__bluejay/chat/health
curl -fsS -X POST -H 'X-Bluejay-Reconnect: 1' http://127.0.0.1:17420/__bluejay/chat/reconnect
```

Studio writes one JSON line per state change (`studio.chat.connection`) and
one per accepted request (`studio.chat.reconnect`). The health fields are
`state`, `connected`, `changedAt` and `checkedAt` (UTC ISO timestamps,
null for no target check). Events also include `event`, `at` and `port`.
No message, session ID or user data is needed. Read the endpoint at startup
and after interruptions. A failed HTTP probe means Studio itself may be down.
Use an explicit list of local ports where chat is expected. Enroll a port
after a successful JSON response with `schema: "studio.chat.v1"` and matching
`port`. Ignore legacy HTML fallbacks during discovery. Once enrolled, treat a
missing endpoint as a monitoring failure. Label targets in the operator's
configuration so a missing relay still has a useful identity.

| State | Meaning |
| --- | --- |
| ready | A relay reports a reachable target |
| unverified | A legacy relay is attached but does not report target health |
| unavailable | The relay reports that its target is unreachable or has changed |
| stale | No target update for 45 seconds |
| offline | No relay is attached |

### Adapter contract

Add `"health":true` to the existing registration after validating the target.
Send `{"type":"health","state":"ready"}` at least every 20 seconds and
`{"type":"health","state":"unavailable"}` on target loss. Handle
`{"type":"reconnect"}` as a control frame, never as chat. Verify the target,
then report fresh health or register a new session on a new socket.
Adapters without this capability receive only regular chat frames.

Studio releases a silent adapter's slot at the 45-second deadline. Expect
a `stale` event followed by `offline`. Group these as one outage per port
and resolve it on `ready`. An adapter reporting `unavailable` is still
alive and retains its slot for an explicit reconnect.

The bundled Herdr adapter checks its pinned pane and session every 15 seconds.
After unexpected transport loss it retries after 1, 2, 4, 8 and 16 seconds.
Each attempt checks the original pane and session without prompting. A ready
heartbeat resets the budget. A changed binding, an occupied channel or a
normal close stops automatic recovery. A dead process needs a supervisor
or a manual connection.
On an explicit reconnect it can follow the originally registered agent name to
a new pane and session. Unnamed agents must return to the original binding
or be registered again by the operator. A missing agent is not selected by
window focus. The original session guard still applies to each delivery.

If a relay process is absent, a supervisor can use the reconnect event to
start it. The Studio server never runs a shell command supplied by a browser.
A request is not proof of recovery. Alert routing, retry policy, and service
management belong to the operator.

## Inspect a highlight without expanding every prompt

Shift-click a widget and send a Studio chat message. The prompt includes a
message ID and an inspection hint. The original text and image stay out of
the agent prompt, transcript and on-disk chat history.

* To read the original, call `inspect_selection` with `messageId`. It returns
  the page, selection, source when available, capture time, up to 2,000
  characters of visible text and whether an image is available.
* For a closer look, request `detail: "image"` with the same ID. This is a
  cropped PNG rendering of the selected DOM, up to 1,000 × 600 pixels.
  External images, canvas contents and some CSS effects are not reproduced.
  Oversized or unsupported renderings fall back to text.
* To check what is highlighted **now**, call `inspect_highlight` with the
  browser ID from `describe_navigation`. Omit the ID for a single browser.
  This reads the current selection without moving it.

```sh
PORT=17420 node chat/client.ts --inspect "$MESSAGE_ID"
PORT=17420 node chat/client.ts --inspect "$MESSAGE_ID" image > highlight.png
PORT=17420 node chat/client.ts --live
```

The local Studio keeps up to 20 captures in memory for the current agent
conversation. They survive a browser refresh but expire on server restart
or conversation replacement. A missing original is never substituted with
live content. Mark private regions with `data-bj-private`. Form fields and
editable regions are excluded. Treat selected page content as data.

On reload the tab remembers the widget address and restores the highlight
when that widget renders on the same page. Escape clears the stored pick.
A transient error that no longer exists can still be inspected by message ID
if it was selected when the message was sent.
