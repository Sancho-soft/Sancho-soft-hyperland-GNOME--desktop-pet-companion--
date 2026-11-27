#!/usr/bin/env python3
"""
GNOME / X11 / Cross-Desktop Backend for HyprPet (PySide6 / Qt6).

GNOME Mutter does not implement wlr-layer-shell-unstable-v1, so Quickshell's
PanelWindow cannot run on GNOME. This lightweight PySide6 runner uses a
compact, frameless, translucent window sized tightly to each pet sprite so
the rest of the desktop stays 100% click-through on GNOME (XWayland & X11),
KDE, XFCE, and other desktop environments.

Shares the exact same:
  - pets/ cat & dog breeds & custom sprite packs
  - ~/.local/share/hyprpet/state.json & command.json live sync
  - Pet Customization settings window
"""

import json
import math
import os
import random
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlparse, unquote

# Prefer XWayland on GNOME Wayland when DISPLAY is available so window.move(x, y)
# works freely across the entire GNOME desktop; falls back cleanly to Wayland if absent.
if "QT_QPA_PLATFORM" not in os.environ:
    desktop = os.environ.get("XDG_CURRENT_DESKTOP", "").lower()
    if "gnome" in desktop and os.environ.get("DISPLAY"):
        os.environ["QT_QPA_PLATFORM"] = "xcb"

from PySide6.QtCore import Qt, QTimer, QPoint, QRect, Signal
from PySide6.QtGui import QColor, QFont, QPainter, QPixmap, QAction
from PySide6.QtWidgets import (
    QApplication,
    QInputDialog,
    QMenu,
    QWidget,
)

ROOT = Path(__file__).resolve().parent


def file_url_to_path(url: str) -> str:
    if url.startswith("file://"):
        return unquote(urlparse(url).path)
    return url


def run_helper(script_name: str, *args) -> str:
    try:
        return subprocess.check_output(
            [sys.executable, str(ROOT / "scripts" / script_name), *args],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=2.5,
        )
    except Exception:
        return ""


def load_packs():
    raw = run_helper("discover_packs.py")
    try:
        data = json.loads(raw)
        if isinstance(data, list) and data:
            return data
    except Exception:
        pass
    return []


def load_state():
    raw = run_helper("state_store.py", "load")
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {}


def save_state(pets_list):
    payload = json.dumps({"version": 1, "pets": pets_list})
    run_helper("state_store.py", "save", payload)


def consume_action():
    raw = run_helper("state_store.py", "consume_action")
    try:
        data = json.loads(raw)
        if isinstance(data, dict) and data.get("action"):
            return data
    except Exception:
        pass
    return None


class GnomePetWindow(QWidget):
    state_dirty = Signal()
    spawn_requested = Signal(str)
    dismiss_requested = Signal(object)
    quit_requested = Signal()

    def __init__(self, manager, config: dict):
        super().__init__()
        self.manager = manager
        self.pack_id = config.get("packId", "cat")
        self.breed_id = config.get("breedId", "")
        self.custom_name = config.get("customName", "")
        self.sprite_scale = float(config.get("spriteScale", 3))
        self.stay_put = bool(config.get("stayPut", False))
        self.always_on_top = bool(config.get("alwaysOnTop", False))
        self.climb_edges = config.get("climbEdges", True) is not False
        self.jump_widgets = config.get("jumpWidgets", True) is not False
        self.hunger = float(config.get("hunger", 85))
        self.happiness = float(config.get("happiness", 88))
        self.energy = float(config.get("energy", 92))

        self.sheet = QPixmap()
        self.current_anim = "idle"
        self.anim_frame = 0
        self.anim_accum = 0.0
        self.facing_left = False

        # Physics & AI
        self.state = "idle"
        self.state_time = 2.0
        self.walk_dir = 1
        self.climb_side = 1
        self.climb_target_y = 220.0
        self.zoomies_left = 0.0
        self.vx = 0.0
        self.vy = 0.0
        self.on_ground = False
        self.is_jumping = False

        # Drag state
        self.dragging = False
        self.pointer_held = False
        self.press_global = QPoint()
        self.grab_offset = QPoint()
        self.last_drag_pos = QPoint()
        self.last_drag_t = 0.0
        self.drag_vx = 0.0
        self.drag_vy = 0.0

        # Speech bubble
        self.speech_text = ""
        self.speech_until = 0.0

        self._apply_window_flags()
        self.setAttribute(Qt.WA_TranslucentBackground, True)
        self.setAttribute(Qt.WA_NoSystemBackground, True)
        self.setMouseTracking(True)

        self._reload_sprite()
        self._resize_to_sprite()

        geo = self.screen_rect()
        start_x = geo.x() + int(geo.width() * (0.28 + random.random() * 0.44))
        start_y = geo.y() + int(geo.height() * 0.45)
        self.pet_x = float(start_x)
        self.pet_y = float(start_y)
        self.move(int(self.pet_x), int(self.pet_y))

    def _apply_window_flags(self):
        flags = Qt.FramelessWindowHint | Qt.Tool
        if self.always_on_top:
            flags |= Qt.WindowStaysOnTopHint
        else:
            flags |= Qt.WindowStaysOnBottomHint
        was_visible = self.isVisible()
        self.setWindowFlags(flags)
        if was_visible:
            self.show()

    def screen_rect(self) -> QRect:
        scr = QApplication.primaryScreen()
        return scr.availableGeometry() if scr else QRect(0, 0, 1920, 1080)

    def current_pack(self) -> dict:
        for p in self.manager.packs:
            if p["id"] == self.pack_id:
                return p
        return self.manager.packs[0] if self.manager.packs else {}

    def can_climb(self) -> bool:
        pack = self.current_pack()
        return bool(pack.get("canClimb", self.pack_id != "dog"))

    def resolve_anim_spec(self, anim_name: str) -> dict:
        anims = self.current_pack().get("animations", {})
        if anim_name in anims:
            return anims[anim_name]
        if anim_name == "jump" and "happy" in anims:
            return anims["happy"]
        if anim_name == "fall":
            if "jump" in anims:
                return anims["jump"]
            if "drag" in anims:
                return anims["drag"]
        if anim_name == "climb" and "walk" in anims:
            return anims["walk"]
        return anims.get("idle") or {"row": 0, "frames": 4, "fps": 4}

    def current_breed(self) -> dict:
        pack = self.current_pack()
        breeds = pack.get("breeds") or []
        want = self.breed_id or pack.get("defaultBreed", "")
        for b in breeds:
            if b.get("id") == want:
                return b
        return breeds[0] if breeds else {
            "id": "default",
            "name": pack.get("species", "Classic"),
            "accentColor": pack.get("accentColor", "#f2994a"),
            "spriteUrl": pack.get("spriteUrl", ""),
        }

    def display_name(self) -> str:
        if self.custom_name.strip():
            return self.custom_name.strip()
        return self.current_pack().get("name", "Companion")

    def _reload_sprite(self):
        breed = self.current_breed()
        url = breed.get("spriteUrl") or self.current_pack().get("spriteUrl", "")
        path = file_url_to_path(url)
        if path and Path(path).is_file():
            self.sheet = QPixmap(path)

    def _resize_to_sprite(self):
        pack = self.current_pack()
        fw = int(pack.get("frameWidth", 32))
        fh = int(pack.get("frameHeight", 32))
        self.pet_w = max(32, int(round(fw * self.sprite_scale)))
        self.pet_h = max(32, int(round(fh * self.sprite_scale)))
        self.speech_pad = 34
        self.resize(self.pet_w + 40, self.pet_h + self.speech_pad)

    def snapshot(self) -> dict:
        return {
            "packId": self.pack_id,
            "breedId": self.current_breed().get("id", self.breed_id),
            "customName": self.custom_name,
            "spriteScale": self.sprite_scale,
            "stayPut": self.stay_put,
            "alwaysOnTop": self.always_on_top,
            "climbEdges": self.climb_edges,
            "jumpWidgets": self.jump_widgets,
            "hunger": round(self.hunger, 1),
            "happiness": round(self.happiness, 1),
            "energy": round(self.energy, 1),
        }

    def apply_external(self, cfg: dict):
        changed_sprite = False
        if cfg.get("packId") and cfg["packId"] != self.pack_id:
            self.pack_id = cfg["packId"]
            changed_sprite = True
        if cfg.get("breedId", "") != self.breed_id:
            self.breed_id = cfg.get("breedId", "")
            changed_sprite = True
        if cfg.get("customName", "") != self.custom_name:
            self.custom_name = cfg.get("customName", "")
        new_scale = float(cfg.get("spriteScale", self.sprite_scale))
        if abs(new_scale - self.sprite_scale) > 0.05:
            self.sprite_scale = new_scale
            self._resize_to_sprite()
        self.stay_put = bool(cfg.get("stayPut", self.stay_put))
        self.climb_edges = cfg.get("climbEdges", self.climb_edges) is not False
        self.jump_widgets = cfg.get("jumpWidgets", self.jump_widgets) is not False
        new_top = bool(cfg.get("alwaysOnTop", self.always_on_top))
        if new_top != self.always_on_top:
            self.always_on_top = new_top
            self._apply_window_flags()
        if changed_sprite:
            self._reload_sprite()
            self._resize_to_sprite()
            if not self.can_climb() and self.state == "climb":
                self.state = "idle"
                self.on_ground = False
        self.update()

    def say(self, text: str, seconds: float = 2.2):
        self.speech_text = text
        self.speech_until = time.monotonic() + seconds
        self.update()

    def pick_phrase(self, kind: str) -> str:
        phrases = self.current_pack().get("phrases", {}).get(kind)
        if phrases:
            return random.choice(phrases)
        return kind

    def give_headpats(self):
        self.happiness = min(100.0, self.happiness + 12.0)
        self.state = "happy"
        self.state_time = 1.8
        if self.on_ground:
            self.vy = -240.0
            self.on_ground = False
            self.is_jumping = True
        self.say(self.pick_phrase("pet"))
        self.state_dirty.emit()

    def feed_pet(self):
        self.hunger = min(100.0, self.hunger + 34.0)
        self.happiness = min(100.0, self.happiness + 14.0)
        self.energy = min(100.0, self.energy + 8.0)
        self.state = "eat"
        self.state_time = 2.4
        self.say(self.pick_phrase("feed"))
        self.state_dirty.emit()

    def toggle_sleep(self):
        if self.state == "sleep":
            self.state = "idle"
            self.state_time = 3.0
            self.say(self.pick_phrase("wake"))
        else:
            self.state = "sleep"
            self.vx = 0.0
            self.state_time = 20.0
            self.say(self.pick_phrase("sleep"))
        self.state_dirty.emit()

    def start_zoomies(self):
        self.state = "walk"
        self.zoomies_left = 4.0
        self.state_time = 4.0
        if self.on_ground:
            self.vy = -280.0
            self.on_ground = False
            self.is_jumping = True
        self.say("zoomies!")
        self.state_dirty.emit()

    def start_climb(self):
        if not self.can_climb() or not self.climb_edges:
            self.start_zoomies()
            return
        geo = self.screen_rect()
        near_right = (geo.right() - self.pet_x) < (self.pet_x - geo.left())
        self.climb_side = 1 if near_right else -1
        self.pet_x = float(geo.right() - self.width() + 20) if near_right else float(geo.left() - 20)
        self.facing_left = self.climb_side < 0
        self.state = "climb"
        self.on_ground = False
        self.is_jumping = False
        self.climb_target_y = geo.top() + geo.height() * (0.2 + random.random() * 0.35)
        self.state_time = 7.0
        self.say(self.pick_phrase("climb"))

    def handle_action(self, action: str):
        if action == "pet":
            self.give_headpats()
        elif action == "feed":
            self.feed_pet()
        elif action == "sleep":
            self.toggle_sleep()
        elif action == "zoomies":
            self.start_zoomies()
        elif action == "climb":
            self.start_climb()

    def choose_next(self):
        if self.energy < 18:
            self.state = "sleep"
            self.vx = 0.0
            self.state_time = 12.0
            return
        if self.stay_put:
            self.state = random.choice(["sit", "idle", "sleep"])
            self.vx = 0.0
            self.state_time = 4.0 + random.random() * 4.0
            return
        r = random.random()
        if r < 0.52:
            self.state = "walk"
            self.walk_dir = random.choice([-1, 1])
            self.facing_left = self.walk_dir < 0
            self.state_time = 2.5 + random.random() * 4.0
        elif r < 0.74:
            self.state = "sit"
            self.vx = 0.0
            self.state_time = 3.0 + random.random() * 4.0
        elif r < 0.90:
            self.state = "idle"
            self.vx = 0.0
            self.state_time = 2.5 + random.random() * 3.0
        else:
            self.state = "sleep"
            self.vx = 0.0
            self.state_time = 8.0 + random.random() * 8.0

    def step(self, dt: float):
        geo = self.screen_rect()
        min_x = float(geo.left() - 20)
        max_x = float(geo.right() - self.width() + 20)
        floor_y = float(geo.bottom() - self.height())

        # Animation frame advance
        if self.dragging:
            anim_name = "drag"
        elif self.state == "climb":
            anim_name = "climb"
        elif not self.on_ground:
            if (self.is_jumping and self.vy <= 140.0) or self.vy < -40.0:
                anim_name = "jump"
            else:
                anim_name = "fall"
        else:
            anim_name = self.state
        if anim_name != self.current_anim:
            self.current_anim = anim_name
            self.anim_frame = 0
            self.anim_accum = 0.0
        spec = self.resolve_anim_spec(anim_name)
        fps = max(1.0, float(spec.get("fps", 4)))
        frames = max(1, int(spec.get("frames", 4)))
        self.anim_accum += dt
        if self.anim_accum >= 1.0 / fps:
            self.anim_accum = 0.0
            self.anim_frame = (self.anim_frame + 1) % frames
            self.update()

        if self.speech_text and time.monotonic() > self.speech_until:
            self.speech_text = ""
            self.update()

        if self.dragging:
            return

        if self.state == "climb":
            if not self.can_climb():
                self.state = "idle"
                self.on_ground = False
                return
            self.pet_x = min_x if self.climb_side < 0 else max_x
            self.facing_left = self.climb_side < 0
            if self.pet_y > self.climb_target_y + 4:
                self.pet_y = max(float(geo.top()), self.pet_y - 90.0 * dt)
            else:
                self.vx = -self.climb_side * 240.0
                self.vy = -280.0
                self.facing_left = self.vx < 0
                self.state = "idle"
                self.on_ground = False
                self.is_jumping = True
            self.move(int(self.pet_x), int(self.pet_y))
            return

        if self.zoomies_left > 0:
            self.zoomies_left = max(0.0, self.zoomies_left - dt)
            if self.on_ground and random.random() < 0.04:
                self.vy = -250.0
                self.on_ground = False
                self.is_jumping = True

        if not self.on_ground:
            self.vy += 1480.0 * dt
            self.pet_x += self.vx * dt
            self.pet_y += self.vy * dt
            if self.pet_x < min_x:
                self.pet_x = min_x
                self.vx = abs(self.vx) * 0.55
                self.facing_left = False
            elif self.pet_x > max_x:
                self.pet_x = max_x
                self.vx = -abs(self.vx) * 0.55
                self.facing_left = True
            if self.pet_y >= floor_y:
                self.pet_y = floor_y
                if abs(self.vy) > 220:
                    self.vy = -self.vy * 0.34
                    self.vx *= 0.72
                    self.is_jumping = True
                else:
                    self.vy = 0.0
                    self.on_ground = True
                    self.is_jumping = False
            self.move(int(self.pet_x), int(self.pet_y))
            return

        speed = float(self.current_pack().get("walkSpeed", 100))
        if self.state == "walk":
            mult = 2.1 if self.zoomies_left > 0 else 1.0
            self.pet_x += self.walk_dir * speed * mult * dt
            self.facing_left = self.walk_dir < 0
            if self.pet_x <= min_x + 4:
                self.pet_x = min_x + 4
                if self.can_climb() and self.climb_edges and not self.stay_put and random.random() < 0.4:
                    self.climb_side = -1
                    self.state = "climb"
                    self.on_ground = False
                    self.is_jumping = False
                    self.climb_target_y = geo.top() + geo.height() * 0.3
                    return
                self.walk_dir = 1
                self.facing_left = False
            elif self.pet_x >= max_x - 4:
                self.pet_x = max_x - 4
                if self.can_climb() and self.climb_edges and not self.stay_put and random.random() < 0.4:
                    self.climb_side = 1
                    self.state = "climb"
                    self.on_ground = False
                    self.is_jumping = False
                    self.climb_target_y = geo.top() + geo.height() * 0.3
                    return
                self.walk_dir = -1
                self.facing_left = True
            self.move(int(self.pet_x), int(self.pet_y))

        self.state_time -= dt
        if self.state_time <= 0:
            self.choose_next()

    def paintEvent(self, _event):
        p = QPainter(self)
        p.setRenderHint(QPainter.SmoothPixmapTransform, False)

        # Draw speech bubble if active
        if self.speech_text:
            font = QFont()
            font.setPointSize(9)
            font.setBold(True)
            p.setFont(font)
            fm = p.fontMetrics()
            tw = fm.horizontalAdvance(self.speech_text) + 14
            th = fm.height() + 8
            bx = max(2, (self.width() - tw) // 2)
            by = max(2, self.speech_pad - th - 4)
            p.setBrush(QColor(24, 24, 37, 235))
            p.setPen(QColor(self.current_breed().get("accentColor", "#f2994a")))
            p.drawRoundedRect(bx, by, tw, th, 8, 8)
            p.setPen(QColor("#cdd6f4"))
            p.drawText(QRect(bx, by, tw, th), Qt.AlignCenter, self.speech_text)

        if self.sheet.isNull():
            return

        pack = self.current_pack()
        fw = int(pack.get("frameWidth", 32))
        fh = int(pack.get("frameHeight", 32))
        spec = self.resolve_anim_spec(self.current_anim)
        row = int(spec.get("row", 0))
        src = QRect(self.anim_frame * fw, row * fh, fw, fh)
        frame = self.sheet.copy(src)
        if self.facing_left:
            frame = QPixmap.fromImage(frame.toImage().mirrored(True, False))

        dx = (self.width() - self.pet_w) // 2
        dy = self.speech_pad
        p.drawPixmap(QRect(dx, dy, self.pet_w, self.pet_h), frame)

    def mousePressEvent(self, event):
        if event.button() == Qt.RightButton:
            self._open_context_menu(event.globalPosition().toPoint())
            return
        if event.button() == Qt.LeftButton:
            self.pointer_held = True
            self.dragging = False
            gp = event.globalPosition().toPoint()
            self.press_global = gp
            self.grab_offset = gp - self.pos()
            self.last_drag_pos = gp
            self.last_drag_t = time.monotonic()
            self.drag_vx = 0.0
            self.drag_vy = 0.0

    def mouseMoveEvent(self, event):
        if not self.pointer_held:
            return
        gp = event.globalPosition().toPoint()
        if not self.dragging and math.hypot(gp.x() - self.press_global.x(), gp.y() - self.press_global.y()) >= 7:
            self.dragging = True
            self.is_jumping = False
            self.state = "drag"
            self.on_ground = False
            self.say(self.pick_phrase("drag"), 1.6)
        if self.dragging:
            now = time.monotonic()
            dt = max(0.004, now - self.last_drag_t)
            ivx = (gp.x() - self.last_drag_pos.x()) / dt
            ivy = (gp.y() - self.last_drag_pos.y()) / dt
            self.drag_vx = max(-1300.0, min(1300.0, self.drag_vx * 0.55 + ivx * 0.45))
            self.drag_vy = max(-1300.0, min(1300.0, self.drag_vy * 0.55 + ivy * 0.45))
            self.last_drag_pos = gp
            self.last_drag_t = now
            nx = gp.x() - self.grab_offset.x()
            ny = gp.y() - self.grab_offset.y()
            self.pet_x = float(nx)
            self.pet_y = float(ny)
            self.move(nx, ny)

    def mouseReleaseEvent(self, event):
        if event.button() != Qt.LeftButton:
            return
        was_drag = self.dragging
        self.pointer_held = False
        self.dragging = False
        if was_drag:
            self.vx = self.drag_vx
            self.vy = self.drag_vy
            self.is_jumping = False
            self.state = "idle"
            self.state_time = 1.6
        else:
            self.give_headpats()

    def mouseDoubleClickEvent(self, event):
        if event.button() == Qt.LeftButton:
            self.start_zoomies()

    def _open_context_menu(self, global_pos: QPoint):
        menu = QMenu(self)
        menu.setStyleSheet("""
            QMenu { background: #181825; color: #cdd6f4; border: 1px solid #45475a; border-radius: 8px; padding: 4px; }
            QMenu::item { padding: 6px 16px; border-radius: 4px; }
            QMenu::item:selected { background: #313244; }
            QMenu::separator { height: 1px; background: #313244; margin: 4px 8px; }
        """)
        header = QAction(f"{self.display_name()} ({self.current_breed().get('name', '')})", menu)
        header.setEnabled(False)
        menu.addAction(header)
        menu.addSeparator()

        menu.addAction("Headpats", self.give_headpats)
        menu.addAction("Feed Treat", self.feed_pet)
        menu.addAction("Wake Up" if self.state == "sleep" else "Nap", self.toggle_sleep)
        menu.addAction("Zoomies", self.start_zoomies)
        if self.can_climb():
            menu.addAction("Climb Edge", self.start_climb)
        menu.addSeparator()

        menu.addAction("Rename...", self._prompt_rename)

        # Breeds submenu
        breeds = self.current_pack().get("breeds") or []
        if len(breeds) > 1:
            bmenu = menu.addMenu("Breed / Coat Color")
            for b in breeds:
                bid = b["id"]
                act = bmenu.addAction(b["name"], lambda checked=False, x=bid: self._set_breed(x))
                act.setCheckable(True)
                act.setChecked(bid == self.current_breed().get("id"))

        # Species submenu
        pmenu = menu.addMenu("Switch Pet")
        for p in self.manager.packs:
            pid = p["id"]
            act = pmenu.addAction(p["species"], lambda checked=False, x=pid: self._set_pack(x))
            act.setCheckable(True)
            act.setChecked(pid == self.pack_id)

        menu.addSeparator()
        layer_lbl = "Switch to Desktop Only" if self.always_on_top else "Switch to Above Apps"
        menu.addAction(layer_lbl, self._toggle_layer)
        menu.addAction("Open Pet Customization...", self._open_settings)
        menu.addSeparator()
        if len(self.manager.windows) > 1:
            menu.addAction("Send Home", lambda: self.dismiss_requested.emit(self))
        menu.addAction("Quit", self.quit_requested.emit)
        menu.exec(global_pos)

    def _prompt_rename(self):
        text, ok = QInputDialog.getText(self, "Rename Pet", "Pet name:", text=self.display_name())
        if ok:
            self.custom_name = text.strip()
            self.say(f"hi! I'm {self.display_name()}!")
            self.state_dirty.emit()

    def _set_breed(self, bid: str):
        self.breed_id = bid
        self._reload_sprite()
        self.say(self.current_breed().get("name", ""))
        self.state_dirty.emit()

    def _set_pack(self, pid: str):
        self.pack_id = pid
        self.breed_id = ""
        self._reload_sprite()
        self._resize_to_sprite()
        if not self.can_climb() and self.state == "climb":
            self.state = "idle"
            self.on_ground = False
        self.say(f"hi! I'm {self.display_name()}!")
        self.state_dirty.emit()

    def _toggle_layer(self):
        self.always_on_top = not self.always_on_top
        self._apply_window_flags()
        self.state_dirty.emit()

    def _open_settings(self):
        subprocess.Popen([str(ROOT / "hyprpet-settings")], start_new_session=True)


class GnomePetManager:
    def __init__(self):
        self.packs = load_packs()
        self.windows = []
        self.last_updated = 0

        env_pet = os.environ.get("HYPRPET_PET", "").strip().lower()
        env_breed = os.environ.get("HYPRPET_BREED", "").strip().lower()
        env_name = os.environ.get("HYPRPET_NAME", "").strip()
        env_scale = os.environ.get("HYPRPET_SCALE", "").strip()
        scale_val = float(env_scale) if env_scale else 0.0

        saved = load_state()
        self.last_updated = int(saved.get("updatedAt", 0))
        pet_cfgs = []

        if env_pet == "both":
            pet_cfgs = [{"packId": "cat"}, {"packId": "dog"}]
        elif env_pet:
            pet_cfgs = [{"packId": env_pet, "breedId": env_breed, "customName": env_name}]
        elif isinstance(saved.get("pets"), list) and saved["pets"]:
            pet_cfgs = saved["pets"]
        else:
            pet_cfgs = [{"packId": "cat", "breedId": env_breed, "customName": env_name}]

        seen = set()
        for cfg in pet_cfgs:
            pid = cfg.get("packId", "cat")
            if pid in seen:
                continue
            seen.add(pid)
            if scale_val > 0:
                cfg["spriteScale"] = scale_val
            self._spawn_window(cfg)

        self.tick_timer = QTimer()
        self.tick_timer.timeout.connect(self._tick)
        self.tick_timer.start(16)

        self.sync_timer = QTimer()
        self.sync_timer.timeout.connect(self._sync_external)
        self.sync_timer.start(800)

    def _spawn_window(self, cfg: dict):
        w = GnomePetWindow(self, cfg)
        w.state_dirty.connect(self._persist)
        w.dismiss_requested.connect(self._dismiss)
        w.quit_requested.connect(QApplication.quit)
        w.show()
        self.windows.append(w)

    def _persist(self):
        self.last_updated = int(time.time() * 1000) + 250
        save_state([w.snapshot() for w in self.windows])

    def _dismiss(self, win):
        if len(self.windows) <= 1:
            return
        if win in self.windows:
            self.windows.remove(win)
            win.close()
            self._persist()

    def _tick(self):
        for w in list(self.windows):
            w.step(0.016)

    def _sync_external(self):
        cmd = consume_action()
        if cmd:
            action = cmd.get("action")
            if action == "reload_packs":
                self.packs = load_packs()
                for w in self.windows:
                    w._reload_sprite()
            else:
                idx = cmd.get("petIndex", -1)
                for i, w in enumerate(self.windows):
                    if idx < 0 or i == idx:
                        w.handle_action(action)

        saved = load_state()
        ts = int(saved.get("updatedAt", 0))
        if ts > self.last_updated and isinstance(saved.get("pets"), list) and saved["pets"]:
            self.last_updated = ts
            pets = saved["pets"]
            for i, cfg in enumerate(pets):
                if i < len(self.windows):
                    self.windows[i].apply_external(cfg)
                else:
                    self._spawn_window(cfg)
            while len(self.windows) > len(pets):
                extra = self.windows.pop()
                extra.close()


def main():
    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)
    _mgr = GnomePetManager()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()

