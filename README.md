# [![Blue Jay](docs/blue-jay-banner.png)](https://github.com/user-attachments/assets/39f32fbb-85b5-44fa-8a96-fc51f53df07c "Watch the Blue Jay demo")

Build a Vue viewer with a public landing page, account controls, guided Chat
and a local studio for making and comparing changes. **Fieldnotes** is the
working reference app. Its sample coastal bird survey has a public summary,
private sightings and a read-only MCP tool.

## Demo

Watch a token usage table turn into a pie chart in Theorycraft Studio.
At **0:46**, follow a message from the chat bubble to the coding agent and back.

https://github.com/user-attachments/assets/39f32fbb-85b5-44fa-8a96-fc51f53df07c

<details>
<summary>Read the transcript</summary>

**0:00 · Editing a live dashboard**

This is Blue Jay. This is the workflow that I'm using for front-end
development at the moment.

Hey Astra, I like the totals per question you've got here, but I think it
makes more sense to show the token consumption per question in a pie chart.
So can you change this to a pie chart for me, please?

**0:20 · Page context and selection**

The context is automatically built from the page that you're looking at.

*Two minutes later, the agent replies. The dashboard refreshes with a pie
chart and a “Show details” control.*

So all the screen elements, when they're coded and written up, are designed
to be updated specifically in place. I found this workflow to be super
useful because I can just sort of point at things on the user interface
and then just go into the developer chat and just change them.
So it's a nice, smooth workflow.

*Shift-click selects the chart for the next message.*

**0:46 · How the chat bubble works**

How is this chat bubble working? I'm not using API access. I'm using a
subscription. I chose to implement it through a Herdr relay. When I enter
a chat message in there, essentially this gets sent as a Herdr message.

*The agent receives “hello from Duane” along with the Tokens page name.*

There it is. [laughs] This is what he uses to figure out what page I'm on.
The way I designed the architecture, it's pluggable, so you can plug it into
anything you want, really.

**1:11 · What would you change?**

And that is how I use Blue Jay. What would you change on your dashboard?
Point at it and give it a go!

*The original table and the finished pie chart appear side by side.
The pointer selects the chart.*

</details>

## Run

Upgrading an existing checkout? The package has moved from `prototype/` to
the repository root. Run `npm ci` here and restart your previews. Update
launcher working directories and remove `prototype/` from imports and
paths to scripts such as `chat/client.ts`. Reinstall any local plugins
that still point at the old directory.

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm run reference
```

Open [Fieldnotes](http://127.0.0.1:17424/). Use **Sign in**, choose a demo
account to fill the form, then submit. Your initials open the profile menu.
Use **Sign out** there to switch roles. **Sign up** creates a local Reader.
Choose a simulated Google, Microsoft, GitHub or Apple identity, or use
**Continue with email** and enter the same test password twice (at least
ten characters). The simulated providers create no external accounts and
request no provider credentials.
Under **Your profile**, change your display name or choose **Add photo**.
Preview the centered crop, then choose **Save profile**. **Remove** and save
to restore initials. The browser accepts JPG, PNG and WebP up to 10 MB and
sends only a resized JPEG. Registered profiles, keys
and sessions disappear on server restart.

### Try the Birds of Oregon landing experiment

1. Open the signed-out overview and choose a species. Some visitors guess
   which flock was largest. Others identify a bird from its field guide
   illustration. **Browse as guest** opens the public guide without a session.
2. Choose **Create demo profile** after answering and continue with a simulated
   provider. Select **Simulate plugin setup** or **Simulate MCP setup**, then
   **Test demo connection**. The check reads the local sample records through
   your Reader session. It installs nothing and never contacts an MCP client.
3. Sign out and sign in as the demo **Developer**. Open **Your profile** →
   **Landing results**. Compare exposure counts and the percentage of each
   cohort that reached each step in order. Refresh counts after trying another
   browser profile. A dash means there were no exposures.
4. Use **Preview A** (coast) or **Preview B** (puffin) to inspect both
   variants. The links add `?landing=A` or `?landing=B` to the overview.
   Previews leave the saved assignment unchanged and send no funnel events.
   A signed-in developer can preview setup without switching accounts.

The reference server keeps this simulation in memory separately from site
metrics and real setup instructions. Each browser profile stores a random ID
in local storage per origin. Its first hexadecimal digit splits visitors evenly
between variants in expectation. The server stores only the ID, variant and
furthest completed stage. Reloads and repeated answers count once. A failed
read does not count as a connection. Restarting the server clears counts.
Clearing browser storage creates a new visitor. With storage disabled, the
assignment lasts only for the page lifetime.

To reuse the pattern, import `Landing` and `landingExperiment` from
`@bluejay/site`. Give the experiment a unique name and your own async event
handler as in [onboarding.js](reference/onboarding.js). Mount `Landing` only
on the public route. It records the visit and supplies the variant and an
interaction callback to your template.

```vue
<Landing :experiment="experiment" v-slot="{ variant, interact }">
  <h1>{{ variant === 'A' ? 'Count the flock' : 'Identify the bird' }}</h1>
  <button @click="interact()">Submit answer</button>
</Landing>
```

[PublicSurvey.vue](reference/PublicSurvey.vue) shows the quiz and guest
links. [main.js](reference/main.js) uses the optional `afterRegister` hook to
record completed signup and return a destination hash. Omitting the hook or
returning no destination keeps the default profile page. Adapt the
[demo counter](reference-server/funnel.ts) to your own stages and data source.
The example measures a simulated setup choice and the first successful sample
read. It makes no claims about actual installation or MCP usage.

### Browse or install

Choose **Fieldnotes** in the header to return to the survey overview.
The illustrated guide is public. Choose a species to see its records after
sign-in. Signed-in visitors can filter the survey by species and site.

Open **Apps** in the header (the nine-dot icon on narrow screens). Choose
[Field Guide](http://127.0.0.1:17424/apps/field-guide/) or
[Bird Sightings](http://127.0.0.1:17424/apps/sightings/) to browse, or use
**Install** beside its name. From an installed app, the same menu offers
the other app. If direct installation is unavailable, **Browser** opens
the target in a new tab for installation through the browser menu. Each entry has a distinct manifest, scope and icon.
The root remains a website. Use the same host, port and browser profile to
share sign-in. The apps need the server running and do not cache records.
Studio on port 17427 is a separate origin.

### Plugin marketplace

For local development, start the [Efficient MCP service](fieldnotes-emcp/)
in another terminal from the repository root with Rust and Cargo installed.

```sh
cargo run --locked --manifest-path fieldnotes-emcp/Cargo.toml
```

Open **MCP setup** and choose **Plugin + MCP**. The reference app serves
one read-only Git marketplace at `http://127.0.0.1:17430/marketplace.git`.
Claude Code and Codex add that URL directly. For example, run

```sh
claude plugin marketplace add http://127.0.0.1:17430/marketplace.git
claude plugin install survey-briefing@fieldnotes-local
```

Antigravity installs from a directory, so its first command shallow-clones
the same marketplace. Efficient MCP builds the repository from its generated
bundle of [skills](reference-plugins/). The development checkout
is never served. Connect the Fieldnotes MCP server separately. **MCP only**
also supports VS Code with Copilot and OpenCode. The demo endpoint requires
bearer keys and cannot complete OAuth.

For a hosted site, route `/marketplace.git/*` and `/marketplace/*` to the
Efficient MCP service on the same HTTPS origin as `mcp.resource`.
Set `FIELDNOTES_MARKETPLACE_ORIGIN` to that origin for native JSON catalogs.

## Demo accounts

| Account | Access | Try this |
| --- | --- | --- |
| Visitor | Public summary and MCP instructions, no Chat | Open the sightings link |
| Reader | Private sightings and profile, no Chat | Check why API tokens are unavailable |
| Member | Reader plus a read-only assistant | Ask “Show me the survey” and start the walkthrough |
| Developer | Coding agent, comparisons and API tokens | Shift-click the survey and request an edit |

**Local demo only.** The three sample accounts have public credentials.
Anyone with access to this local preview can choose Developer. Only connect
a coding pane on a trusted, single-user machine. Keep Vite, the pane bridge
and the studio control endpoint on loopback. Use sample data and credentials.
Sessions and token hashes live in memory. Restarting clears them.

## Author every screen

Run `npm run reference -- --studio --chat` from a configured Herdr pane to
open the [author preview](http://127.0.0.1:17427/#signup). Leave off --chat
to work without a pane. Studio enables Shift-click, Chat and walkthroughs
on all screens, even while signed out. Its author channel is independent
of the demo account. Signing out ends the sample account session only.

**Only run Studio on a trusted single-user machine.** Anyone who can access
this loopback server can use the connected coding pane. Never share it via
a tunnel or reverse proxy. To test actual role behavior, use the regular
reference server at 17424. Studio uses separate sample sessions and ports
17428 and 17429 for its comparison copies.

## Direct a change

Use the [Herdr setup](STUDIO.md) and connect your agent pane to Fieldnotes.
Alternatively, launch with `npm run reference -- --chat` inside a Herdr
pane with a recorded agent session and the bridge environment. This also
connects both comparisons when they start. Without a bridge the developer
can still use previews and the example tour.

1. Point with Shift-click, then send the change request in Developer chat.
   Save edits to files in `reference/` to see the result.
2. In the profile menu choose **Compare designs** and start the previews.
   Open A and B separately and tile the windows. A starts from the current
   source. B adds the [compact theme](variants/compact/variant.css).
   The pair uses ports 17425 and 17426 by default and shares the reference
   API and session. Use the same 127.0.0.1 host for all three.
3. Edit the copy shown beside each link. The app files are independent.
   The framework and backend are shared. Reopening reuses the pair until
   restart. Review the winner with `npm run keep -- dist/compare-…/B --dry-run`
   and omit `--dry-run` to copy its changes back to the source. Commit the
   result. This changes local files only.

## Start another viewer

- Copy the source files in [reference](reference/) to a sibling
  directory, excluding node_modules. Give it a unique name in viewer.json.
  The first page is the default. The shell reserves login, signup, profile, tokens,
  marketplace, permissions, mcp and compare. Keep requiresBackend enabled for account-aware sites.
- Follow [main.js](reference/main.js). Call
  `mountSite({name, title, pages, content, tour, tool})` from
  `@bluejay/site`. The content component receives page and account and
  emits expired on a 401. Only supply the optional demos list in a fixture.
  Use [Survey.vue](reference/Survey.vue) as the example for
  protected data, hash links, data-bj targets and accessible labels.
- The [framework](framework/) provides the shell, login, profile,
  tokens, MCP setup and comparison controls. [shared](shared/)
  handles pointing, history, chat and tours. The [studio](studio/)
  provides Vite and local control. Keep project-specific views out of them.
- Adapt [start.ts](reference-server/start.ts) to your viewer path,
  alternate theme and backend. Pass the same [SiteBackend](studio/access.ts)
  to start and compare. Its fetch handler can delegate to a separate service.
  Its access callback resolves a session from the upgrade request. Return
  nothing for no Chat, an assistant with an explain callback for guided
  help, or developer for the local coding channel. Abort the supplied
  signal when the session ends.

### Configure setup screens

Pass optional settings to mountSite alongside the content component.

- `apps: [{page, path, title, icon, component}]` adds navigation between
  browser views. Declare each page in `pages`. An entry document at its
  path loads the shared shell and selects that page by default. Supply a
  manifest and icon for each installable entry. Omit the icon on the root.
  See [the two example entries](reference/apps/).
- `profileSections: [{id, label, component}]` appends pages after Personal
  details, Permissions and API keys. Each id must be unique across viewer
  pages. The component receives account and can emit expired. Protect its
  data on the server.
- `identity: {signIn, signUp}` supplies links to the site's own browser
  login and registration handlers. Add `identity.providers` entries with name
  and url to show a provider chooser pointing to backend authorization routes.
  The provider owns OAuth, consent and any additional authentication factors.
  Omit demos and demoProviders. The backend completes sign-in,
  establishes a session, and returns the user to the app. These are integration
  points only. Fieldnotes has no registered production identity client.
- `mcp: {auth: "oauth", resource: "https://example.org/mcp"}` selects
  client-managed authorization. Supply the public application resource from
  trusted configuration. The demo default uses the local /api/mcp endpoint.
- `plugins` lists the app's plugins. Each entry supplies id, title, version,
  client and commands. Supply a separate marketplace command to show two visible
  commands with individual copy icons. Keep MCP setup separate. See [Fieldnotes](reference/main.js)
  and the [Codex plugin format](https://developers.openai.com/codex/plugins/build/).

### Backend contract

See [api.ts](reference-server/api.ts) for the executable example.
The shell sends JSON requests with X-Bluejay set to site. Errors use an
HTTP status and a JSON error string. Enforce permissions on the server.

| Route | Behaviour |
| --- | --- |
| GET, POST, DELETE /api/session | Read, sign in with email and password, or sign out. Return name, email, role, canIssue and chat (null, assistant or developer) for an active session. |
| POST /api/register | Create a local Reader with name, email and password and establish a session. |
| PATCH /api/profile | Send name and optional avatar (192 × 192 JPEG data URL, up to 96 KiB decoded). Omit avatar to keep the picture or send null to remove it. Return the updated account including avatar, also available from GET /api/session. |
| GET, POST /api/tokens | List active token metadata or accept a name and return the new token once. |
| DELETE /api/tokens/:id | Revoke the caller's token immediately. |
| /api/mcp | Streamable HTTP for the app. A bearer token enables list_sightings. See **MCP setup** in the site for the [Codex commands](https://developers.openai.com/codex/mcp/). |
| POST /api/comparison | Start or reopen the developer's pair and return version, url and root per preview. |
| /api/chat and /api/control/browser | WebSockets authorized on upgrade. Only the developer connects to remote browser control. |

The local studio uses a separate `/mcp` endpoint for the trusted CLI and
coding pane. Never publish it as the app's MCP endpoint. A production site
needs its own identity provider, session and token storage, HTTPS and
per-user isolation. The [OWASP session guide](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
covers session handling.

### Federated session and profile contract

For a BlueJay viewer using OpenID Connect, the identity provider owns the
name and picture. The application server owns the browser session. The
viewer renders the server's current account and holds no provider tokens.
Local demo accounts and Studio previews have their own local profiles.

A production integration can follow this pattern.

- Each successful login, including a silent Keycloak single sign-on,
  takes a new snapshot of the provider claims. The callback uses the ID
  token, fills gaps from the access token and requests UserInfo for missing
  claims. It replaces the current browser's `web_sessions` row and issues
  a fresh opaque cookie. Missing pictures clear any previous photo.
- **Profile → Personal details → Refresh profile** runs the same
  `/auth/login` flow and returns to the profile. Use it after changing
  your name or picture. Reloading a page, restoring a tab or renewing an
  access token only reuses the snapshot. The viewer reads
  `/api/v1/whoami` on entry and when visible again. It uses an HTTPS
  picture, then initials, then a generic icon.
- **Sign out** sits beside **Profile** in the header, including on phones.
  A same-origin `POST /auth/logout` deletes this browser session and
  expires the cookie. On failure the viewer offers a session recheck.
  Other devices, Keycloak and Google stay signed in, so signing in again
  can be automatic. Ending Keycloak SSO alone does not end the existing
  application session.

### Assistant

[Fieldnotes](reference-server/assistant.ts) has a built-in guide
for the survey and permissions. To try open-ended explanations, set
`BLUEJAY_MODEL_PORT` and `BLUEJAY_MODEL` before launching. This selects a
local OpenAI-compatible chat completions server with JSON output. The
[adapter](framework/assistant.ts) sends the question, page,
selection, reply context and approved reference facts. It exposes no tools.
It accepts prose and a tour of registered targets. Neither assistant path
uses the developer queue.

## Verify

From the repository root, use `npm run test:reference`, `npm run typecheck`,
`npm run test:studio`, `npm run test:chat` and `npm test`.
Browser checks use Chrome. Set BLUEJAY_CHROME to override its path.

[Multiple PWA plan](MULTIPLE-PWAS.md) · [Relay and studio workflow](STUDIO.md)

## License

[MIT](LICENSE) © 2026 Duane Nielsen
