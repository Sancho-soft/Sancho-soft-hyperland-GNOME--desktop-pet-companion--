#!/usr/bin/env python3
"""
Validate and package the pure GJS GNOME Shell Extension into an upload-ready
extensions.gnome.org zip archive:
  dist/desktop-pet-companion@sancho-soft.github.io.shell-extension.zip

Enforces https://gjs.guide/extensions/review-guidelines/review-guidelines.html
and https://gjs.guide/extensions/review-guidelines/quality-guidelines.html:
  - Strict GSettings schema check (without bundling gschemas.compiled)
  - ESM JavaScript syntax check (`node --check`)
  - metadata.json format, UUID, shell-version, and trademark checks
  - Process isolation (no Gtk/Adw/Gdk in shell modules; no Clutter/St/Meta/Shell/Cogl in prefs.js; only GLib in petData.js)
  - Modularity (extension.js < 350 lines, every JS file < 750 lines), source naming, zero sync disk I/O
  - No bare `&` in Adw Pango markup titles/subtitles, root icon.png packaged cleanly without duplicate
"""

import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / "gnome-extension"
DIST_DIR = ROOT / "dist"
UUID = "desktop-pet-companion@sancho-soft.github.io"
SCHEMA_ID = "org.gnome.shell.extensions.desktop-pet-companion"

ALLOWED_EXTENSIONS = {".js", ".json", ".css", ".xml", ".png"}
ALLOWED_EXACT_NAMES = {"LICENSE"}
FORBIDDEN_EXTENSIONS = {".py", ".pyc", ".qml", ".sh", ".so", ".compiled"}

SHELL_MODULES = (
    "extension.js",
    "petCompanion.js",
    "petPhysics.js",
    "petEffects.js",
    "petMenu.js",
    "spriteView.js",
)
ALL_MODULES = SHELL_MODULES + ("petData.js", "prefs.js")


def check_metadata() -> dict:
    meta_path = EXT_DIR / "metadata.json"
    if not meta_path.is_file():
        raise AssertionError(f"Missing {meta_path}")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))

    assert meta.get("uuid") == UUID, f"Unexpected uuid: {meta.get('uuid')}"
    assert "gnome.org" not in meta["uuid"].lower(), "UUID must not use gnome.org"
    name = meta.get("name", "")
    assert isinstance(name, str) and len(name.strip()) > 0, "Missing extension name"
    assert "gnome" not in name.lower(), f"Extension name must not contain GNOME trademark: {name}"
    assert isinstance(meta.get("description"), str) and meta["description"].strip(), "Missing description"
    assert meta.get("settings-schema") == SCHEMA_ID, "settings-schema mismatch"
    assert "session-modes" not in meta, "session-modes should be omitted (default user mode)"

    versions = meta.get("shell-version", [])
    expected = ["45", "46", "47", "48", "49", "50", "51"]
    assert versions == expected, f"shell-version must be {expected}, got {versions}"
    return meta


def check_schema():
    schemas_dir = EXT_DIR / "schemas"
    schema_file = schemas_dir / f"{SCHEMA_ID}.gschema.xml"
    if not schema_file.is_file():
        raise AssertionError(f"Missing schema XML: {schema_file}")
    compiled = schemas_dir / "gschemas.compiled"
    if compiled.exists():
        raise AssertionError(f"Remove pre-compiled {compiled} before packaging (EGO rejects it for 45+)")

    subprocess.run(
        ["glib-compile-schemas", "--strict", "--dry-run", str(schemas_dir)],
        check=True,
        capture_output=True,
        text=True,
    )


def check_js_syntax():
    js_files = sorted(EXT_DIR.glob("*.js"))
    assert {f.name for f in js_files} >= set(ALL_MODULES), "Missing expected JS module(s)"
    for js_file in js_files:
        subprocess.run(
            ["node", "--check", str(js_file)],
            check=True,
            capture_output=True,
            text=True,
        )


def check_review_guidelines():
    sources = {name: (EXT_DIR / name).read_text(encoding="utf-8") for name in ALL_MODULES}
    css_text = (EXT_DIR / "stylesheet.css").read_text(encoding="utf-8")

    # 1. Modularity & CSS namespace
    ext_lines = len(sources["extension.js"].splitlines())
    assert ext_lines < 350, f"extension.js must stay under 350 lines, got {ext_lines}"
    for name, src in sources.items():
        line_count = len(src.splitlines())
        assert line_count < 750, f"{name} must stay under 750 lines, got {line_count}"

    assert ".hyprpet-" not in css_text and ".hyprpet-" not in sources["petEffects.js"], (
        "CSS class names must use desktop-pet-companion prefix, not .hyprpet-"
    )
    assert ".desktop-pet-companion-speech-bubble" in css_text

    # 2. Process isolation checks
    for name in SHELL_MODULES:
        src = sources[name]
        for forbidden in ("gi://Gtk", "gi://Adw"):
            assert forbidden not in src, f"{name} must not import {forbidden}"
        assert not re.search(r"gi://Gdk(?![A-Za-z])", src), f"{name} must not import gi://Gdk"

    prefs_src = sources["prefs.js"]
    for forbidden in ("gi://Clutter", "gi://St", "gi://Meta", "gi://Shell", "gi://Cogl", "resource:///org/gnome/shell/"):
        assert forbidden not in prefs_src, f"prefs.js must not import {forbidden}"

    data_src = sources["petData.js"]
    for forbidden in ("gi://Gtk", "gi://Gdk", "gi://Adw", "gi://Clutter", "gi://St", "gi://Meta", "gi://Shell", "gi://Gio"):
        assert forbidden not in data_src, f"petData.js must not import {forbidden}"

    # 3. Entrypoints, zero sync disk I/O, no console.log, and source naming
    assert "export default class DesktopPetExtension extends Extension" in sources["extension.js"]
    assert "export default class DesktopPetPreferences extends ExtensionPreferences" in prefs_src
    assert "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js" in prefs_src

    sync_io_patterns = (
        "createFromPNG(",
        "query_exists(",
        "load_contents(",
        "enumerate_children(",
        "new_from_file(",
    )
    for name, src in sources.items():
        assert "console.log(" not in src, f"{name} must not call console.log()"
        assert "imports." not in src, f"{name} must use ESM imports, not legacy imports.*"
        assert "Clutter.Color" not in src, f"{name} must not use removed Clutter.Color"
        assert "Clutter.Container" not in src, f"{name} must not use removed Clutter.Container"
        assert "Clutter.Image" not in src, f"{name} must not use removed Clutter.Image"
        assert "this._destroyed" not in src and "this._enabled" not in src, f"{name} must avoid lifecycle guard flags"
        assert "hyprpet" not in src.lower(), f"{name} must not reference external hyprpet paths"
        for pat in sync_io_patterns:
            assert pat not in src, f"{name} must not perform synchronous disk I/O ({pat})"

    for name in ("extension.js", "petEffects.js", "prefs.js"):
        assert "GLib.Source.set_name_by_id(" in sources[name], (
            f"{name} must name GLib timeout sources via set_name_by_id()"
        )

    # 4. No bare '&' in Adw Pango markup fields in prefs.js
    bare_amp = re.search(
        r"(?:title|subtitle|description)\s*:\s*['\"][^'\"]*&(?!amp;|lt;|gt;|quot;|apos;)",
        prefs_src,
    )
    assert bare_amp is None, f"Unescaped '&' in prefs.js Adw label: {bare_amp.group(0)}"

    # 5. No constructor() on Extension / ExtensionPreferences subclasses
    ext_class_body = sources["extension.js"].split("export default class DesktopPetExtension extends Extension", 1)[1]
    assert not re.search(r"\bconstructor\s*\(", ext_class_body), "DesktopPetExtension must not define constructor()"
    prefs_class_body = prefs_src.split("export default class DesktopPetPreferences extends ExtensionPreferences", 1)[1]
    assert not re.search(r"\bconstructor\s*\(", prefs_class_body), "DesktopPetPreferences must not define constructor()"


def collect_package_files() -> list[tuple[Path, str]]:
    files: list[tuple[Path, str]] = []

    top_files = [
        "metadata.json",
        "stylesheet.css",
        f"schemas/{SCHEMA_ID}.gschema.xml",
        *ALL_MODULES,
    ]
    for rel in top_files:
        src = EXT_DIR / rel
        if not src.is_file():
            raise AssertionError(f"Missing required extension file: {src}")
        files.append((src, rel))

    license_file = ROOT / "LICENSE"
    if license_file.is_file():
        files.append((license_file, "LICENSE"))

    root_icon = ROOT / "assets" / "icon.png"
    if not root_icon.is_file():
        raise AssertionError(f"Missing extension icon: {root_icon}")
    files.append((root_icon, "icon.png"))

    for asset in sorted((ROOT / "assets").glob("*.png")):
        if asset.name == "icon.png":
            continue
        files.append((asset, f"assets/{asset.name}"))

    for species in ("cat", "dog"):
        variants_dir = ROOT / "pets" / species / "variants"
        for path in sorted(variants_dir.glob("*.png")):
            if path.is_file():
                files.append((path, path.relative_to(ROOT).as_posix()))

    for src, arcname in files:
        if src.name in ALLOWED_EXACT_NAMES:
            continue
        ext = src.suffix.lower()
        assert ext not in FORBIDDEN_EXTENSIONS, f"Forbidden file type in zip: {arcname}"
        assert ext in ALLOWED_EXTENSIONS, f"Unexpected file extension in zip: {arcname}"
        assert "gschemas.compiled" not in arcname, "gschemas.compiled must not be included"

    return files


def build_zip(files: list[tuple[Path, str]]) -> Path:
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    zip_path = DIST_DIR / f"{UUID}.shell-extension.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for src, arcname in files:
            zf.write(src, arcname)

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = set(zf.namelist())
        assert {"metadata.json", "icon.png", *ALL_MODULES}.issubset(names)
        assert "assets/icon.png" not in names, "assets/icon.png must not be duplicated when icon.png is at root"
        for name in names:
            assert not name.endswith(".py") and not name.endswith(".qml") and not name.endswith("gschemas.compiled")
            assert not name.endswith("pet.json") and not name.endswith("spritesheet.png"), (
                f"Unused file packaged in zip: {name}"
            )

    return zip_path


def main():
    meta = check_metadata()
    check_schema()
    check_js_syntax()
    check_review_guidelines()
    files = collect_package_files()
    zip_path = build_zip(files)

    print(f"Verified metadata: {meta['uuid']} (GNOME {', '.join(meta['shell-version'])})")
    print("Verified GSettings schema: glib-compile-schemas --strict --dry-run passed")
    print(f"Verified ESM syntax: node --check passed on {', '.join(ALL_MODULES)}")
    print("Verified EGO review & quality guidelines: modular (<750 lines/file), async I/O only, no Pango '&', root icon.png, no unused files")
    print(f"Built {zip_path.relative_to(ROOT)} ({len(files)} files, {zip_path.stat().st_size} bytes)")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as exc:
        print(f"Validation failed: {exc}", file=sys.stderr)
        sys.exit(1)
    except subprocess.CalledProcessError as exc:
        print(exc.stderr or exc.stdout, file=sys.stderr)
        sys.exit(exc.returncode)
