#!/usr/bin/env python3
"""
Discover bundled and user-installed sprite packs (including breed/color variants).
Scans:
  1. <project_root>/pets/*/pet.json
  2. ~/.config/hyprpet/pets/*/pet.json  (overrides bundled pack with same id)
"""

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_pack(manifest_path: Path, is_custom: bool):
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(data, dict):
        return None

    pack_dir = manifest_path.parent
    sheet_rel = data.get("spriteSheet", "spritesheet.png")
    sheet_path = (pack_dir / sheet_rel).resolve()
    if not sheet_path.is_file():
        return None

    pack_id = str(data.get("id") or pack_dir.name)
    data["id"] = pack_id
    data["name"] = str(data.get("name") or pack_id.capitalize())
    data["species"] = str(data.get("species") or pack_id.capitalize())
    data["frameWidth"] = int(data.get("frameWidth", 32))
    data["frameHeight"] = int(data.get("frameHeight", 32))
    data["defaultScale"] = float(data.get("defaultScale", 3))
    data["walkSpeed"] = float(data.get("walkSpeed", 100))
    data["canClimb"] = bool(data.get("canClimb", pack_id != "dog"))
    data["treat"] = str(data.get("treat", "fish"))
    data["treatLabel"] = str(data.get("treatLabel", "Treat"))
    data["accentColor"] = str(data.get("accentColor", "#f2994a"))
    data["spriteUrl"] = sheet_path.as_uri()
    data["custom"] = is_custom

    # Resolve breeds / coat color variants
    resolved_breeds = []
    raw_breeds = data.get("breeds")
    if isinstance(raw_breeds, list):
        for b in raw_breeds:
            if not isinstance(b, dict):
                continue
            b_rel = b.get("spriteSheet", sheet_rel)
            b_path = (pack_dir / b_rel).resolve()
            if not b_path.is_file():
                continue
            resolved_breeds.append({
                "id": str(b.get("id") or "default"),
                "name": str(b.get("name") or "Default"),
                "swatch": str(b.get("swatch") or data["accentColor"]),
                "accentColor": str(b.get("accentColor") or data["accentColor"]),
                "spriteUrl": b_path.as_uri(),
            })
    if not resolved_breeds:
        resolved_breeds.append({
            "id": "default",
            "name": "Classic",
            "swatch": data["accentColor"],
            "accentColor": data["accentColor"],
            "spriteUrl": data["spriteUrl"],
        })
    data["breeds"] = resolved_breeds
    data["defaultBreed"] = str(data.get("defaultBreed") or resolved_breeds[0]["id"])

    # Treat icon
    custom_treat = pack_dir / f"{data['treat']}.png"
    bundled_treat = ROOT / "assets" / f"{data['treat']}.png"
    fallback_treat = ROOT / "assets" / "fish.png"
    if custom_treat.is_file():
        data["treatUrl"] = custom_treat.resolve().as_uri()
    elif bundled_treat.is_file():
        data["treatUrl"] = bundled_treat.resolve().as_uri()
    else:
        data["treatUrl"] = fallback_treat.resolve().as_uri()

    default_anims = {
        "idle":  {"row": 0, "frames": 4, "fps": 4},
        "walk":  {"row": 1, "frames": 4, "fps": 8},
        "sit":   {"row": 2, "frames": 4, "fps": 3},
        "sleep": {"row": 3, "frames": 4, "fps": 2},
        "happy": {"row": 4, "frames": 4, "fps": 8},
        "eat":   {"row": 5, "frames": 4, "fps": 6},
        "drag":  {"row": 6, "frames": 4, "fps": 8},
    }
    if data["canClimb"]:
        default_anims["climb"] = {"row": 7, "frames": 4, "fps": 7}
    anims = data.get("animations")
    if not isinstance(anims, dict):
        anims = {}
    for k, v in default_anims.items():
        if k not in anims:
            anims[k] = v
    if not data["canClimb"]:
        anims.pop("climb", None)
    data["animations"] = anims
    return data


def main():
    packs = {}
    bundled_dir = ROOT / "pets"
    if bundled_dir.is_dir():
        for manifest in sorted(bundled_dir.glob("*/pet.json")):
            p = load_pack(manifest, is_custom=False)
            if p:
                packs[p["id"]] = p

    xdg_cfg = Path(os.environ.get("XDG_CONFIG_HOME") or (Path.home() / ".config"))
    user_dir = xdg_cfg / "hyprpet" / "pets"
    if user_dir.is_dir():
        for manifest in sorted(user_dir.glob("*/pet.json")):
            p = load_pack(manifest, is_custom=True)
            if p:
                packs[p["id"]] = p

    order = {"cat": 0, "dog": 1}
    result = sorted(packs.values(), key=lambda x: (order.get(x["id"], 100), x["id"]))
    sys.stdout.write(json.dumps(result))


if __name__ == "__main__":
    main()
