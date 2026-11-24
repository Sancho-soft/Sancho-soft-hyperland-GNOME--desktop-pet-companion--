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
    "$PROJECT_DIR/scripts/state_store.py"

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

# Also add XDG autostart entry for GNOME / KDE / XFCE (ignored on Hyprland where hypr-user.lua starts it)
AUTOSTART_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/autostart"
mkdir -p "$AUTOSTART_DIR"
cat > "$AUTOSTART_DIR/hyprpet.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=HyprPet
Comment=Desktop pet companion (GNOME / XDG autostart)
Exec=$BIN_DIR/hyprpet --backend gnome
Icon=$PROJECT_DIR/assets/icon.png
NotShowIn=Hyprland;sway;niri;river;
X-GNOME-Autostart-enabled=true
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APP_DIR" 2>/dev/null || true
fi

echo "Installed hyprpet -> $BIN_DIR/hyprpet"
echo "Installed hyprpet-settings -> $BIN_DIR/hyprpet-settings"
echo "Installed desktop entries -> $APP_DIR/hyprpet.desktop & $APP_DIR/hyprpet-customization.desktop"
echo "Installed GNOME XDG autostart -> $AUTOSTART_DIR/hyprpet.desktop"
echo "Custom sprite packs directory -> $CUSTOM_PACK_DIR"
