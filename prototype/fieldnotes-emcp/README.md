# Fieldnotes marketplace

Install Git and Rust, then run this companion to the Fieldnotes reference
site from this directory.

```sh
cargo run --locked -j 2
```

Efficient MCP reads `../reference-plugins` on demand. The local catalog is
[available on port 17430](http://127.0.0.1:17430/marketplace/marketplace.json).
HTTP publishing is disabled. Keep the directory limited to distributable files.
The binary uses the build checkout for the plugin directory, config and local
state in `target/data`.

Claude Code and Codex can both add the same read-only Git marketplace.
Run the commands for your client.

```sh
claude plugin marketplace add http://127.0.0.1:17430/marketplace.git
claude plugin install survey-briefing@fieldnotes-local

codex plugin marketplace add http://127.0.0.1:17430/marketplace.git
codex plugin add survey-briefing@fieldnotes-local
```

Each Git discovery request refreshes a private temporary repository from
Efficient MCP’s generated bundle. Only a changed tree creates a new commit.
History lasts for the process lifetime. The server runs Git upload-pack for
clones and fetches. It has no receive-pack route. Clients must update their
installed copies to pick up a changed skill.

For a manual install, download `/marketplace/bundle.zip` and extract it into a fresh
directory. Both Claude Code and Codex can add that directory as a marketplace
and install `survey-briefing@fieldnotes-local`. Antigravity can install the
extracted `plugins/survey-briefing` directory. The skill contains no server
credentials or MCP connection configuration.

For a hosted deployment, reverse proxy `/marketplace.git/` and `/marketplace/`
to this listener and
set `FIELDNOTES_MARKETPLACE_ORIGIN` to the canonical external HTTPS origin
without a path. This enables `/marketplace/claude/marketplace.json` and
`/marketplace/antigravity/marketplace.json` with versioned archive links.
The origin setting does not configure TLS on the listener.

Run `cargo test --locked -j 2` to check snapshot refresh. To compare a
shallow clone with the running service’s generated bundle, run
`python3 check_marketplace.py`.
