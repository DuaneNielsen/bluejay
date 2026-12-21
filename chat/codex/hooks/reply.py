"""Forward only the final response to a turn that started with a Blue Jay delivery."""
import json
import os
from pathlib import Path
import re
import sys
from urllib import error, request


def handle(event):
    session = event.get("session_id", "")
    turn = event.get("turn_id", "")
    if not all(re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", value or "") for value in (session, turn)):
        return
    root = Path(os.environ.get("PLUGIN_DATA") or Path.home() / ".local/state/bluejay-chat")
    path = root / f"{session}.{turn}.json"
    if event.get("hook_event_name") == "UserPromptSubmit":
        marker = re.match(r"^\[BlueJay (\d{4,5}) ([0-9a-f-]{36})\]\n", event.get("prompt", ""))
        if marker:
            port, reply_to = marker.groups()
            if not 1024 <= int(port) <= 65535 or int(port) == 7410:
                return
            root.mkdir(mode=0o700, parents=True, exist_ok=True)
            path.write_text(json.dumps([port, reply_to]))
        return
    if event.get("hook_event_name") != "Stop" or not path.exists():
        return
    port, reply_to = json.loads(path.read_text())
    text = event.get("last_assistant_message")
    if not text:
        return
    body = json.dumps(dict(session=session, replyTo=reply_to, text=text)).encode()
    callback = request.Request(f"http://127.0.0.1:{port}/__bluejay/reply", data=body,
                               headers={"Content-Type": "application/json", "X-Bluejay-Hook": "1"})
    try:
        with request.build_opener(request.ProxyHandler({})).open(callback, timeout=2):
            pass
    except error.HTTPError as exc:
        if exc.code != 409:  # An explicit MCP reply already completed this message.
            raise
    finally:
        path.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        handle(json.load(sys.stdin))
    except (OSError, ValueError) as exc:
        print(f"Blue Jay callback failed: {exc}", file=sys.stderr)
    print("{}")
