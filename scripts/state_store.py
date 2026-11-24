#!/usr/bin/env python3
"""
Safe atomic state & live-command persistence for HyprPet.
Usage:
  state_store.py load                  -> prints JSON state (or "{}")
  state_store.py save <json>           -> atomically saves JSON state
  state_store.py patch <json>          -> merges top-level fields / pets into state.json
  state_store.py trigger <action_json> -> writes one-shot live action to command.json
  state_store.py consume_action        -> prints & clears command.json (or "{}")
"""

import json
import os
import sys
import time
from pathlib import Path


def data_dir() -> Path:
    xdg_data = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
    return xdg_data / "hyprpet"


def atomic_write(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(path)


def main():
    if len(sys.argv) < 2:
        sys.exit(1)

    cmd = sys.argv[1]
    base = data_dir()
    state_path = base / "state.json"
    cmd_path = base / "command.json"

    if cmd == "load":
        if state_path.is_file():
            try:
                data = json.loads(state_path.read_text(encoding="utf-8"))
                sys.stdout.write(json.dumps(data))
                return
            except Exception:
                pass
        sys.stdout.write("{}")
        return

    if cmd == "save":
        raw = sys.argv[2] if len(sys.argv) > 2 else sys.stdin.read()
        try:
            data = json.loads(raw)
        except Exception:
            sys.exit(1)
        data["updatedAt"] = int(time.time() * 1000)
        atomic_write(state_path, data)
        return

    if cmd == "trigger":
        raw = sys.argv[2] if len(sys.argv) > 2 else sys.stdin.read()
        try:
            data = json.loads(raw)
        except Exception:
            sys.exit(1)
        data["ts"] = int(time.time() * 1000)
        atomic_write(cmd_path, data)
        return

    if cmd == "consume_action":
        if cmd_path.is_file():
            try:
                text = cmd_path.read_text(encoding="utf-8")
                cmd_path.unlink(missing_ok=True)
                data = json.loads(text)
                sys.stdout.write(json.dumps(data))
                return
            except Exception:
                pass
        sys.stdout.write("{}")
        return


if __name__ == "__main__":
    main()
