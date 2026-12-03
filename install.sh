#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
CUSTOM_PACK_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/hyprpet/pets"

mkdir -p "$BIN_DIR" "$APP_DIR" "$CUSTOM_PACK_DIR"
chmod +x \
    "$PROJECT_DIR/hyprpet" \
    "$PROJECT_DIR/hyprpet-settings" \
    "$PROJECT_DIR/gnome_pet.py" \
    "$PROJECT_DIR/scripts/generate_sprites.py" \
    "$PROJECT_DIR/scripts/discover_packs.py" \
    "$PROJECT_DIR/scripts/hypr_surfaces.py" \
    "$PROJECT_DIR/scripts/state_store.py" \
    "$PROJECT_DIR/scripts/pack_gnome_extension.py"

ln -sf "$PROJECT_DIR/hyprpet" "$BIN_DIR/hyprpet"
ln -sf "$PROJECT_DIR/hyprpet-settings" "$BIN_DIR/hyprpet-settings"

cat > "$APP_DIR/hyprpet.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=HyprPet
Comment=Pixel-art desktop pet companion for Hyprland and GNOME
Exec=$BIN_DIR/hyprpet
Icon=$PROJECT_DIR/assets/icon.png
Terminal=false
Categories=Utility;Amusement;
Keywords=pet;cat;dog;breed;hyprland;gnome;companion;desktop;
EOF

cat > "$APP_DIR/hyprpet-customization.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Pet Customization
GenericName=HyprPet Settings
Comment=Customize your desktop pet: name, breed, coat color, cat or dog, widgets, climbing, layer mode and packs
Exec=$BIN_DIR/hyprpet-settings
Icon=$PROJECT_DIR/assets/icon.png
Terminal=false
Categories=Settings;DesktopSettings;Utility;
Keywords=pet;customization;customize;hyprpet;cat;dog;breed;color;rename;companion;desktop;widgets;climbing;size;settings;gnome;
EOF

# Also add XDG autostart entry for KDE / XFCE (skipped on Hyprland/wlroots and on GNOME where the native Shell Extension runs)
AUTOSTART_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/autostart"
mkdir -p "$AUTOSTART_DIR"
cat > "$AUTOSTART_DIR/hyprpet.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=HyprPet
Comment=Desktop pet companion (KDE / XFCE / XDG autostart)
Exec=$BIN_DIR/hyprpet --backend gnome
Icon=$PROJECT_DIR/assets/icon.png
NotShowIn=Hyprland;sway;niri;river;GNOME;
X-GNOME-Autostart-enabled=true
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APP_DIR" 2>/dev/null || true
fi

INSTALL_GNOME_EXT=false
for arg in "$@"; do
    if [[ "$arg" == "--gnome-extension" ]]; then
        INSTALL_GNOME_EXT=true
    fi
done
if command -v gnome-shell >/dev/null 2>&1; then
    INSTALL_GNOME_EXT=true
fi

if [[ "$INSTALL_GNOME_EXT" == true ]]; then
    EXT_UUID="desktop-pet-companion@sancho-soft.github.io"
    EXT_DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$EXT_UUID"
    mkdir -p "$EXT_DEST/schemas" "$EXT_DEST/assets" "$EXT_DEST/pets/cat/variants" "$EXT_DEST/pets/dog/variants"
    cp "$PROJECT_DIR/gnome-extension/metadata.json" \
       "$PROJECT_DIR/gnome-extension/extension.js" \
       "$PROJECT_DIR/gnome-extension/petCompanion.js" \
       "$PROJECT_DIR/gnome-extension/petPhysics.js" \
       "$PROJECT_DIR/gnome-extension/petEffects.js" \
       "$PROJECT_DIR/gnome-extension/petMenu.js" \
       "$PROJECT_DIR/gnome-extension/spriteView.js" \
       "$PROJECT_DIR/gnome-extension/prefs.js" \
       "$PROJECT_DIR/gnome-extension/petData.js" \
       "$PROJECT_DIR/gnome-extension/stylesheet.css" \
       "$PROJECT_DIR/LICENSE" \
       "$EXT_DEST/"
    cp "$PROJECT_DIR/assets/icon.png" "$EXT_DEST/icon.png"
    cp "$PROJECT_DIR/gnome-extension/schemas/"*.gschema.xml "$EXT_DEST/schemas/"
    cp "$PROJECT_DIR/assets/"{bone,fish,heart,sparkle,zzz}.png "$EXT_DEST/assets/"
    cp "$PROJECT_DIR/pets/cat/variants/"*.png "$EXT_DEST/pets/cat/variants/"
    cp "$PROJECT_DIR/pets/dog/variants/"*.png "$EXT_DEST/pets/dog/variants/"
    if command -v glib-compile-schemas >/dev/null 2>&1; then
        glib-compile-schemas "$EXT_DEST/schemas"
    fi
    echo "Installed GNOME Shell Extension -> $EXT_DEST"
fi

echo "Installed hyprpet -> $BIN_DIR/hyprpet"
echo "Installed hyprpet-settings -> $BIN_DIR/hyprpet-settings"
echo "Installed desktop entries -> $APP_DIR/hyprpet.desktop & $APP_DIR/hyprpet-customization.desktop"
echo "Installed XDG autostart -> $AUTOSTART_DIR/hyprpet.desktop"
echo "Custom sprite packs directory -> $CUSTOM_PACK_DIR"
