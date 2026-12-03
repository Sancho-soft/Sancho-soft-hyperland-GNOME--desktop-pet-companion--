<div align="center">

<img src="assets/icon.png" alt="HyprPet Icon" width="84" />

# HyprPet — Desktop Pet Companion

**Lightweight pixel-art cats and dogs for Hyprland, GNOME Shell, and Linux desktops.**

[![Hyprland](https://img.shields.io/badge/Hyprland-Quickshell%20%2B%20Layer--Shell-89b4fa?style=for-the-badge&logo=wayland&logoColor=white)](shell.qml)
[![GNOME Shell](https://img.shields.io/badge/GNOME%20Shell-45%E2%80%9351%20Extension-f2994a?style=for-the-badge&logo=gnome&logoColor=white)](gnome-extension/metadata.json)
[![Breeds](https://img.shields.io/badge/Pixel%20Art-12%20Breeds-a6e3a1?style=for-the-badge)](docs/media/breeds-showcase.gif)
[![License](https://img.shields.io/badge/License-MIT-cba6f7?style=for-the-badge)](LICENSE)

<br />

![HyprPet Desktop Demo](docs/media/hero-demo.gif)

</div>

---

## Platform Support

| Feature | Hyprland / wlroots (`shell.qml`) | GNOME Shell Extension (`gnome-extension/`) | KDE / XFCE / X11 (`gnome_pet.py`) |
| --- | --- | --- | --- |
| **Rendering Stack** | Quickshell + `wlr-layer-shell` | Pure GJS (ESM) + `St.ImageContent` | Python + PySide6 (Qt6) |
| **Desktop-First Layer** | `WlrLayer.Bottom` + **Above Apps** toggle | `_backgroundGroup` + **Above Apps** toggle | `WindowStaysOnBottomHint` + **Above Apps** |
| **Monitors** | Primary monitor | Primary monitor | Primary monitor |
| **Window & Widget Climbing** | Layer-shell widgets, Caelestia Clock, open windows | Open windows (Above Apps) & screen edges | Screen edges |
| **Hitbox / Input** | Tight pet bounding mask | Tight rectangular sprite actor | Tight pet window |
| **Customization UI** | Quickshell **Pet Customization** (`settings.qml`) | Native GTK4 / Adwaita **Preferences** (`prefs.js`) | Quickshell **Pet Customization** (`settings.qml`) |
| **Custom Sprite Packs** | `~/.config/hyprpet/pets/` | 12 bundled breeds | `~/.config/hyprpet/pets/` |

---

## Animations & Species Behavior

Cats and dogs have distinct movement personalities and species-appropriate animations (`32×32` pixel art, nearest-neighbor scaled `2×`–`5×`):

### Cat Animations — Mochi (`10` states, cat-only climbing)

Cats walk to screen edges or grip the vertical sides of near-top widgets/windows (`climb`), then leap onto lower ledges (`jump` → `fall`) and perch without floating underneath cards.

<div align="center">
  <img src="docs/media/cat-animations.gif" alt="Cat Animations Showcase" />
</div>

### Dog Animations — Biscuit (`9` states, grounded zoomies & hops)

Dogs stay grounded on the desktop floor with energetic `walk` zoomies, treat chasing, `eat`, and playful `jump` / `fall` hops—wall climbing and high widget perching are disabled.

<div align="center">
  <img src="docs/media/dog-animations.gif" alt="Dog Animations Showcase" />
</div>

---

## 12 Bundled Breeds

Up to **1 companion per species** (Cat & Dog together) can roam your desktop at once, with instant breed and coat switching:

<div align="center">
  <img src="docs/media/breeds-showcase.gif" alt="12 Bundled Pixel-Art Breeds" />
</div>

---

## Controls & Interactions

| Input | Action |
| --- | --- |
| **Left-Click** | Give headpats (`happy` hop + floating hearts & speech bubble) |
| **Double-Click** | Trigger **Zoomies** |
| **Left-Drag & Release** | Carry or toss your pet; cats grab edges if released near a wall or top-widget side |
| **Right-Click** | Open care menu (Headpats, Feed Treat, Nap/Wake, Zoomies, Climb/Jump for cats, Breeds, Size, Layer, Preferences) |

---

## Installation & Usage

### 1. GNOME Shell Extension (`45`–`51`)

Build and validate the `extensions.gnome.org`-compliant package (`dist/desktop-pet-companion@sancho-soft.github.io.shell-extension.zip`):

```bash
python3 scripts/pack_gnome_extension.py
```

Install locally on GNOME:

```bash
gnome-extensions install --force dist/desktop-pet-companion@sancho-soft.github.io.shell-extension.zip
gnome-extensions enable desktop-pet-companion@sancho-soft.github.io
# or install unpacked directly into ~/.local/share/gnome-shell/extensions/:
./install.sh --gnome-extension
```

### 2. Hyprland / wlroots (Quickshell)

**Requirements:** `quickshell`, `python` (plus `pyside6` only if using the standalone fallback).

```bash
# Arch / CachyOS
pacman -S quickshell python pyside6
```

Clone and launch:

```bash
git clone https://github.com/Sancho-soft/Sancho-soft-hyperland-GNOME--desktop-pet-companion--.git
cd Sancho-soft-hyperland-GNOME--desktop-pet-companion--

./hyprpet                                      # Launch saved companion (auto-detects backend)
./hyprpet --pet cat --breed tuxedo --name Luna # Tuxedo cat named Luna
./hyprpet --pet dog --breed husky --name Kuro  # Siberian Husky named Kuro
./hyprpet --pet both                           # Spawn both Cat and Dog
./hyprpet --list                               # List bundled & custom packs and breeds
```

Install launchers (`~/.local/bin/hyprpet`, **HyprPet**, and **Pet Customization**):

```bash
./install.sh
```

Hyprland autostart (`hyprland.conf`):

```ini
exec-once = ~/.local/bin/hyprpet
```

### 3. KDE / XFCE / X11 (Standalone PySide6)

```bash
./hyprpet --backend gnome
```

---

## Project Structure

```text
├── gnome-extension/          # Pure GJS (ESM) GNOME Shell 45–51 extension
│   ├── extension.js          # Extension lifecycle, adaptive timer & panel menu
│   ├── petCompanion.js       # Companion orchestrator, drag & layer attachment
│   ├── petPhysics.js         # Bounds, cached window ledges, cat-only climbing & AI
│   ├── petEffects.js         # Async St.Icon particles, treats & speech bubble
│   ├── petMenu.js            # Right-click PopupMenu builder
│   ├── spriteView.js         # Async GdkPixbuf -> St.ImageContent nearest-neighbor view
│   ├── petData.js            # Bundled breed/animation definitions
│   ├── prefs.js              # GTK4 / Adwaita preferences with async sprite preview
│   └── schemas/              # GSettings XML schema
├── shell.qml / settings.qml  # Quickshell overlay & Pet Customization dashboard
├── components/               # Quickshell pet physics, context menu, HUD & animator
├── gnome_pet.py              # Standalone PySide6 fallback for KDE / XFCE / X11
├── pets/                     # Bundled 32x32 sprite sheets & breed variants
├── assets/                   # Icons, treats (fish/bone) & particles (heart/sparkle/zzz)
├── docs/media/               # Animated GIF previews for README
└── scripts/                  # Sprite generator, EGO packager, pack & surface helpers
```

---

## Custom Sprite Packs & Regenerating Assets

- **Custom Packs (Hyprland & standalone PySide6):** Drop a folder with `pet.json` and a `32×32` sprite sheet into `~/.config/hyprpet/pets/` and click **Reload Packs** in **Pet Customization**.
- **Regenerate Pixel-Art Sheets:** `python3 scripts/generate_sprites.py`

## License

MIT — see [LICENSE](LICENSE).
