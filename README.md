# HyprPet — Desktop Pet Companion for Hyprland & GNOME

A lightweight, pixel-art desktop pet companion for **Hyprland / Wayland** (native Quickshell + `wlr-layer-shell`), **GNOME Shell 45–51** (pure GJS extension in [gnome-extension/](gnome-extension/)), and **KDE / XFCE / X11** (PySide6 fallback `gnome_pet.py`).

Your pet lives on the desktop layer behind open applications and uses a tight rectangular hitbox (with an exact window mask on Hyprland), so it stays out of your way.

## Features

- **Desktop-First Layer**: Defaults to `WlrLayer.Bottom` on Hyprland, the desktop background layer (`_backgroundGroup`) in the GNOME Shell extension, and `WindowStaysOnBottomHint` in the PySide6 runner, with a 1-click toggle to **Above Apps**.
- **12 Bundled Pixel-Art Breeds & Coat Colors** (32x32 per frame; `idle`, `walk`, `sit`, `sleep`, `happy`, `eat`, `drag`, `jump`, `fall`, plus cat-only `climb`):
  - **Cat**: Ginger Tabby, Tuxedo, Calico, Siamese, Russian Blue, Snow White
  - **Dog**: Shiba Inu, Siberian Husky, Black & Tan, Golden Retriever, Dalmatian, Tricolor Corgi
  - Max 1 pet per species on the desktop (up to 2 bundled companions together). On Hyprland and the standalone PySide6 runner, you can also drop custom sprite packs into `~/.config/hyprpet/pets/`.
- **Window Perching, Widgets & Wall Climbing (Cats)**:
  - **Hyprland (Quickshell)**: Auto-detects Hyprland layer-shell widgets, Caelestia's **Desktop Clock** (`~/.config/caelestia/shell.json`), open windows (in Above Apps mode), and reserved bar margins.
  - **GNOME Shell Extension**: Runs on the primary monitor and detects open windows (in Above Apps mode) and screen edges.
  - Cats climb screen edges or side-climb near-top windows and leap onto window/widget tops; dogs stay grounded with zoomies and playful hops.
- **Customization UI**:
  - On Hyprland/standalone, open **`Pet Customization`** from your launcher for the Quickshell dashboard.
  - On GNOME Shell, open the extension's native GTK4/Adwaita **Preferences** window.
- **Standalone Multi-Desktop Compatibility**:
  - `hyprpet` auto-detects Hyprland/Sway/Niri (Quickshell) vs KDE/XFCE/X11 (`gnome_pet.py`). On GNOME, prefer the native GNOME Shell Extension instead of the standalone PySide6 runner.

## Requirements

- **Hyprland / wlroots**: `quickshell`, `python`
- **GNOME / X11**: `python`, `pyside6` (`python-pyside6` on Arch/CachyOS)

```bash
# Arch / CachyOS
pacman -S quickshell python pyside6
```

## Quick Start

```bash
git clone https://github.com/Sancho-soft/Sancho-soft-hyperland-GNOME--desktop-pet-companion--.git
cd Sancho-soft-hyperland-GNOME--desktop-pet-companion--

./hyprpet                                      # Launch saved companion (auto-detects Hyprland or GNOME)
./hyprpet --pet cat --breed tuxedo --name Luna # Tuxedo cat named Luna
./hyprpet --pet dog --breed husky --name Kuro  # Siberian Husky named Kuro
./hyprpet --backend gnome                      # Force GNOME / PySide6 backend
./hyprpet --list                               # List bundled & custom packs and breeds
```

### Install & Autostart

```bash
./install.sh
```

`install.sh` installs:
- `~/.local/bin/hyprpet` and `~/.local/bin/hyprpet-settings`
- App launcher entries: **HyprPet** and **Pet Customization** (`~/.local/share/applications/`)
- GNOME/XDG autostart (`~/.config/autostart/hyprpet.desktop`, automatically skipped on Hyprland)

For Hyprland autostart:
- `hyprland.conf`: `exec-once = ~/.local/bin/hyprpet`
- Hyprland Lua (`hypr-user.lua`):
  ```lua
  hl.on("hyprland.start", function()
      hl.exec_cmd("sleep 2; /home/sancho/.local/bin/hyprpet")
  end)
  ```

## GNOME Shell Extension (`extensions.gnome.org`)

A pure GJS (ESM) GNOME Shell Extension (`desktop-pet-companion@sancho-soft.github.io`, supporting GNOME Shell 45–51) lives in [gnome-extension/](gnome-extension/) and follows the official [GNOME Shell Extension Review Guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html).

### Build & Validate Upload Zip

```bash
python3 scripts/pack_gnome_extension.py
```

This validates `metadata.json`, GSettings XML (`glib-compile-schemas --strict --dry-run`), ESM JavaScript syntax (`node --check`), process isolation, and review rules, and outputs the upload-ready archive at:

```text
dist/desktop-pet-companion@sancho-soft.github.io.shell-extension.zip
```

### Local Test Installation on GNOME

```bash
./install.sh --gnome-extension
# or via gnome-extensions CLI after building the zip:
gnome-extensions install --force dist/desktop-pet-companion@sancho-soft.github.io.shell-extension.zip
gnome-extensions enable desktop-pet-companion@sancho-soft.github.io
```

## Regenerating Bundled Breed Sprites

```bash
python3 scripts/generate_sprites.py
```

## License

MIT — see [LICENSE](LICENSE).
