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
  - Process isolation (no Gtk/Adw in extension.js/petCompanion.js; no Clutter/St/Meta/Shell in prefs.js; no UI toolkits in petData.js)
  - Modularity (extension.js < 350 lines), source naming (GLib.Source.set_name_by_id), no sync disk I/O
  - Lifecycle, logging, Cairo disposal, CSS namespace, and no unused/forbidden files in zip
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
    assert len(js_files) >= 4, "Expected extension.js, petCompanion.js, prefs.js, and petData.js"
    for js_file in js_files:
        subprocess.run(
            ["node", "--check", str(js_file)],
            check=True,
            capture_output=True,
            text=True,
        )


def check_review_guidelines():
    ext_js = (EXT_DIR / "extension.js").read_text(encoding="utf-8")
    comp_js = (EXT_DIR / "petCompanion.js").read_text(encoding="utf-8")
    prefs_js = (EXT_DIR / "prefs.js").read_text(encoding="utf-8")
    data_js = (EXT_DIR / "petData.js").read_text(encoding="utf-8")
    css_text = (EXT_DIR / "stylesheet.css").read_text(encoding="utf-8")

    # 1. Modularity & CSS namespace
    ext_lines = len(ext_js.splitlines())
    assert ext_lines < 350, f"extension.js should be modular (<350 lines), got {ext_lines}"
    assert ".hyprpet-" not in css_text and ".hyprpet-" not in comp_js, (
        "CSS class names must use desktop-pet-companion prefix, not .hyprpet-"
    )
    assert ".desktop-pet-companion-speech-bubble" in css_text

    # 2. Process isolation checks
    for label, shell_src in (("extension.js", ext_js), ("petCompanion.js", comp_js)):
        for forbidden_in_ext in ("gi://Gtk", "gi://Gdk", "gi://Adw"):
            assert forbidden_in_ext not in shell_src, f"{label} must not import {forbidden_in_ext}"

    for forbidden_in_prefs in ("gi://Clutter", "gi://St", "gi://Meta", "gi://Shell", "resource:///org/gnome/shell/"):
        assert forbidden_in_prefs not in prefs_js, f"prefs.js must not import {forbidden_in_prefs}"

    for forbidden_in_shared in ("gi://Gtk", "gi://Gdk", "gi://Adw", "gi://Clutter", "gi://St", "gi://Meta", "gi://Shell", "gi://Gio"):
        assert forbidden_in_shared not in data_js, f"petData.js must not import {forbidden_in_shared}"

    # 3. Entrypoint class, lifecycle, no sync disk I/O, and source naming checks
    assert "export default class DesktopPetExtension extends Extension" in ext_js
    assert "export default class DesktopPetPreferences extends ExtensionPreferences" in prefs_js
    assert "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js" in prefs_js

    for label, src in (
        ("extension.js", ext_js),
        ("petCompanion.js", comp_js),
        ("prefs.js", prefs_js),
        ("petData.js", data_js),
    ):
        assert "console.log(" not in src, f"{label} must not call console.log()"
        assert "imports." not in src, f"{label} must use ESM imports, not legacy imports.*"
        assert "Clutter.Color" not in src, f"{label} must not use removed Clutter.Color"
        assert "Clutter.Container" not in src, f"{label} must not use removed Clutter.Container"
        assert "Clutter.Image" not in src, f"{label} must not use removed Clutter.Image"
        assert "this._destroyed" not in src and "this._enabled" not in src, f"{label} must avoid lifecycle guard flags"
        assert "load_contents(" not in src, f"{label} must not perform synchronous load_contents()"
        assert "enumerate_children(" not in src, f"{label} must not perform synchronous enumerate_children()"
        assert "hyprpet" not in src.lower(), f"{label} must not reference external hyprpet paths"

    for label, src in (("extension.js", ext_js), ("petCompanion.js", comp_js), ("prefs.js", prefs_js)):
        assert "GLib.Source.set_name_by_id(" in src, f"{label} should name GLib timeout sources via set_name_by_id()"

    ext_class_body = ext_js.split("export default class DesktopPetExtension extends Extension", 1)[1]
    assert not re.search(r"\bconstructor\s*\(", ext_class_body), "DesktopPetExtension must not define constructor()"
    prefs_class_body = prefs_js.split("export default class DesktopPetPreferences extends ExtensionPreferences", 1)[1]
    assert not re.search(r"\bconstructor\s*\(", prefs_class_body), "DesktopPetPreferences must not define constructor()"

    # 4. Cairo context disposal check for St.DrawingArea.get_context()
    get_ctx_count = comp_js.count("get_context()")
    dispose_count = comp_js.count("cr.$dispose()")
    assert get_ctx_count > 0 and dispose_count == get_ctx_count, (
        f"Every get_context() ({get_ctx_count}) must pair with cr.$dispose() ({dispose_count})"
    )


def collect_package_files() -> list[tuple[Path, str]]:
    files: list[tuple[Path, str]] = []

    top_files = [
        "metadata.json",
        "extension.js",
        "petCompanion.js",
        "prefs.js",
        "petData.js",
        "stylesheet.css",
        f"schemas/{SCHEMA_ID}.gschema.xml",
    ]
    for rel in top_files:
        src = EXT_DIR / rel
        if not src.is_file():
            raise AssertionError(f"Missing required extension file: {src}")
        files.append((src, rel))

    license_file = ROOT / "LICENSE"
    if license_file.is_file():
        files.append((license_file, "LICENSE"))

    for asset in sorted((ROOT / "assets").glob("*.png")):
        files.append((asset, f"assets/{asset.name}"))

    for species in ("cat", "dog"):
        variants_dir = ROOT / "pets" / species / "variants"
        for path in sorted(variants_dir.glob("*.png")):
            if path.is_file():
                rel = path.relative_to(ROOT).as_posix()
                files.append((path, rel))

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
        assert {"metadata.json", "extension.js", "petCompanion.js", "prefs.js", "petData.js"}.issubset(names)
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
    print("Verified ESM syntax: node --check passed on petData.js, petCompanion.js, extension.js, prefs.js")
    print("Verified EGO review & quality guidelines: modular files, process isolation, no sync I/O, named sources, Cairo disposal, no unused files")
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
