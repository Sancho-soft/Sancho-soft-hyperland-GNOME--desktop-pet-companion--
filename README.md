# HyprPet — Desktop Pet Companion for Hyprland & GNOME

A lightweight, pixel-art desktop pet companion built for **Hyprland / Wayland** (native Quickshell + `wlr-layer-shell`) and **GNOME / X11** (automatic PySide6 fallback).

Your pet lives on the desktop layer behind open applications with an exact click-through mask, so it never interrupts your workflow.

## Features

- **Desktop-First Layer**: Defaults to `WlrLayer.Bottom` on Hyprland (and `WindowStaysOnBottomHint` on GNOME) so your pet chills behind open apps, with a 1-click toggle to **Above Apps**.
- **12 Bundled Pixel-Art Breeds & Coat Colors** (32x32 per frame; `idle`, `walk`, `sit`, `sleep`, `happy`, `eat`, `drag`, `jump`, `fall`, plus cat-only `climb`):
  - **Cat**: Ginger Tabby, Tuxedo, Calico, Siamese, Russian Blue, Snow White
  - **Dog**: Shiba Inu, Siberian Husky, Black & Tan, Golden Retriever, Dalmatian, Tricolor Corgi
  - Max 1 pet per species on the desktop; switch breeds/species anytime or drop custom sprite packs into `~/.config/hyprpet/pets/`.
- **Desktop Clock, Widget Jumping & Wall Climbing (Cats)**:
  - Auto-detects Hyprland layer-shell desktop widgets, Caelestia's built-in **Desktop Clock** (`~/.config/caelestia/shell.json`), open windows (in Above Apps mode), and reserved bar margins.
  - Smart pathfinding for cats: walks over and hops directly onto low widgets like your Desktop Clock, or walks to the screen edge, climbs paw-over-paw up the wall, and leaps onto high widgets. Dogs stay grounded with zoomies and playful hops.
- **Pet Customization App**:
  - Search **`Pet Customization`** in your desktop launcher to open the full customization dashboard — complete with an in-app search bar, live animated preview, breed/color swatches, custom naming, size scale (`2x`-`5x`), desktop/widget/climbing toggles, and live care buttons.
- **Hyprland & GNOME Compatibility**:
  - `hyprpet` auto-detects Hyprland/Sway/Niri (Quickshell `wlr-layer-shell`) vs GNOME/KDE/XFCE/X11 (`gnome_pet.py` PySide6 backend). Both backends share the exact same sprite packs, state file, and **Pet Customization** app.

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
