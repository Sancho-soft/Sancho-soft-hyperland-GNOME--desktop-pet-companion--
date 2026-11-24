#!/usr/bin/env python3
"""
Query Hyprland for desktop widgets (layer-shell surfaces + Caelestia desktop clock),
open application windows, and monitor reserved insets so HyprPet can jump onto
clocks, widgets, and windows and climb screen edges.
"""

import json
import os
import subprocess
import sys
from pathlib import Path

IGNORED_NAMESPACES = (
    "hyprpet",
    "caelestia-background",
    "caelestia-drawers",
    "caelestia-border-exclusion",
    "caelestia-launcher",
    "caelestia-osd",
    "caelestia-session",
    "wallpaper",
    "swww",
    "hyprpaper",
    "mpvpaper",
    "rofi",
    "wofi",
    "fuzzel",
    "selection",
)


def hypr_json(cmd):
    try:
        out = subprocess.check_output(
            ["hyprctl", "-j", cmd],
            stderr=subprocess.DEVNULL,
            timeout=1.5,
            text=True,
        )
        return json.loads(out)
    except Exception:
        return None


def detect_caelestia_desktop_clock(mon_w: int, mon_h: int, reserved: list):
    """
    Caelestia draws its DesktopClock inside the full-screen `caelestia-background`
    layer surface, so hyprctl layers only sees the 1920x1080 container.
    Read ~/.config/caelestia/shell.json to compute the exact DesktopClock box!
    """
    xdg_cfg = Path(os.environ.get("XDG_CONFIG_HOME") or (Path.home() / ".config"))
    cfg_path = xdg_cfg / "caelestia" / "shell.json"
    if not cfg_path.is_file():
        return None
    try:
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    except Exception:
        return None

    bg = cfg.get("background", {})
    clock = bg.get("desktopClock", {})
    if not isinstance(clock, dict) or not clock.get("enabled", False):
        return None

    scale = float(clock.get("scale", 1.0))
    pos = str(clock.get("position", "bottom-right")).lower()
    twelve_hr = str(cfg.get("services", {}).get("clockFormat", "")).lower() == "twelvehour"

    # Match DesktopClock.qml proportions (time + optional AM/PM + divider + date column)
    base_w = 530 if twelve_hr else 470
    base_h = 162
    w = max(140, int(round(base_w * scale)))
    h = max(70, int(round(base_h * scale)))

    margin = 34
    left_margin = max(margin, int(reserved[0]) + 28)
    right_margin = max(margin, int(reserved[2]) + 24)
    top_margin = max(margin, int(reserved[1]) + 24)
    bottom_margin = max(margin, int(reserved[3]) + 24)

    if "left" in pos:
        x = left_margin
    elif "center" in pos and ("top-" in pos or "bottom-" in pos or "middle-" in pos):
        x = max(left_margin, (mon_w - w) // 2)
    else:
        x = max(left_margin, mon_w - right_margin - w)

    if "top" in pos:
        y = top_margin
    elif "middle" in pos:
        y = max(top_margin, (mon_h - h) // 2)
    else:
        y = max(top_margin, mon_h - bottom_margin - h)

    return {
        "id": "caelestia-desktop-clock",
        "kind": "widget",
        "x": x,
        "y": y,
        "w": w,
        "h": h,
        "name": "Desktop Clock",
    }


def main():
    mon_name = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else ""
    monitors = hypr_json("monitors") or []
    active_ws = hypr_json("activeworkspace") or {}
    layers = hypr_json("layers") or {}
    clients = hypr_json("clients") or []

    mon = None
    for m in monitors:
        if mon_name and m.get("name") == mon_name:
            mon = m
            break
    if mon is None and monitors:
        mon = next((m for m in monitors if m.get("focused")), monitors[0])

    mon_w = int(mon.get("width", 1920)) if mon else 1920
    mon_h = int(mon.get("height", 1080)) if mon else 1080
    mon_x = int(mon.get("x", 0)) if mon else 0
    mon_y = int(mon.get("y", 0)) if mon else 0
    mon_id = mon.get("id", 0) if mon else 0
    mon_key = mon.get("name", "") if mon else ""
    reserved = mon.get("reserved", [0, 0, 0, 0]) if mon else [0, 0, 0, 0]
    if not isinstance(reserved, list) or len(reserved) != 4:
        reserved = [0, 0, 0, 0]

    ws_id = active_ws.get("id")
    if ws_id is None and mon and isinstance(mon.get("activeWorkspace"), dict):
        ws_id = mon["activeWorkspace"].get("id")

    widgets = []
    mon_layers = layers.get(mon_key, {}) if isinstance(layers, dict) else {}
    levels = mon_layers.get("levels", {}) if isinstance(mon_layers, dict) else {}
    for lvl_key in ("0", "1", "2"):
        for surf in levels.get(lvl_key, []) or []:
            ns = str(surf.get("namespace", "")).lower()
            if any(ns.startswith(p) or p in ns for p in IGNORED_NAMESPACES):
                continue
            w = int(surf.get("w", 0))
            h = int(surf.get("h", 0))
            x = int(surf.get("x", 0))
            y = int(surf.get("y", 0))
            if w < 64 or h < 28:
                continue
            if w >= mon_w * 0.90 and h >= mon_h * 0.90:
                continue
            widgets.append({
                "id": str(surf.get("address", f"w-{x}-{y}")),
                "kind": "widget",
                "x": x,
                "y": y,
                "w": w,
                "h": h,
                "name": str(surf.get("namespace", "widget")),
            })

    # Add Caelestia built-in desktop clock if enabled
    clock_widget = detect_caelestia_desktop_clock(mon_w, mon_h, reserved)
    if clock_widget:
        widgets.append(clock_widget)

    windows = []
    for c in clients:
        if not c.get("mapped") or c.get("hidden"):
            continue
        if c.get("monitor") != mon_id:
            continue
        c_ws = c.get("workspace", {})
        if isinstance(c_ws, dict) and ws_id is not None and c_ws.get("id") != ws_id:
            continue
        if c.get("fullscreen", 0) not in (0, False):
            continue
        at = c.get("at") or [0, 0]
        sz = c.get("size") or [0, 0]
        x = int(at[0]) - mon_x
        y = int(at[1]) - mon_y
        w = int(sz[0])
        h = int(sz[1])
        if w < 100 or h < 60:
            continue
        windows.append({
            "id": str(c.get("address", f"c-{x}-{y}")),
            "kind": "window",
            "x": x,
            "y": y,
            "w": w,
            "h": h,
            "name": str(c.get("class") or c.get("title") or "window"),
        })

    sys.stdout.write(json.dumps({
        "reserved": reserved,
        "widgets": widgets,
        "windows": windows,
    }))


if __name__ == "__main__":
    main()
