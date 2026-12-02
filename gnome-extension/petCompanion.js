import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Cairo from 'cairo';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {MAX_PETS, makeDefaultPet} from './petData.js';

const GRAVITY = 1480.0;
const CLIMB_SPEED = 96.0;
const MAX_PARTICLES = 12;
const LEDGE_CACHE_TTL_US = 1_000_000;

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function loadPngSurface(path) {
    if (!path)
        return null;
    try {
        return Cairo.ImageSurface.createFromPNG(path);
    } catch (e) {
        console.error(`Desktop Pet Companion: failed loading PNG ${path}: ${e.message}`);
        return null;
    }
}

export class PetCompanion {
    constructor(manager, index, config) {
        this._manager = manager;
        this._index = index;
        this._actorsInChrome = new Set();
        this._particles = [];

        this.packId = config.packId || 'cat';
        this.breedId = config.breedId || '';
        this.customName = config.customName || '';
        this.spriteScale = config.spriteScale || 3;
        this.stayPut = Boolean(config.stayPut);
        this.alwaysOnTop = config.alwaysOnTop === true;
        this.climbEdges = config.climbEdges !== false;
        this.jumpWidgets = config.jumpWidgets !== false;
        this.hunger = config.hunger !== undefined ? config.hunger : 85;
        this.happiness = config.happiness !== undefined ? config.happiness : 88;
        this.energy = config.energy !== undefined ? config.energy : 92;

        // Animation state
        this._currentAnim = 'idle';
        this._animFrame = 0;
        this._animAccum = 0;
        this._sheetSurface = null;
        this._treatSurface = null;
        this._particleSurfaces = new Map();

        // Physics & AI state
        this._bounds = this._computeBounds();
        const frac = 0.25 + ((index * 0.23) % 0.5);
        this.petX = clamp(
            this._bounds.minX + (this._bounds.maxX - this._bounds.minX) * frac,
            this._bounds.minX,
            this._bounds.maxX
        );
        this.petY = Math.max(this._bounds.minY + 40, this._bounds.floorY * 0.5);
        this.vx = (Math.random() < 0.5 ? -1 : 1) * 45;
        this.vy = 0;
        this.facingLeft = this.vx < 0;
        this.onGround = false;
        this._isJumping = false;
        this._isClimbJump = false;

        this.state = 'idle';
        this._stateTimeLeft = 2.0;
        this._walkDir = 1;
        this._zoomiesLeft = 0;
        this._climbSide = 1;
        this._climbTargetY = 220;
        this._currentLedge = null;
        this._targetLedge = null;
        this._climbingWidget = null;
        this._lastClimbedWidgetId = '';
        this._climbForTarget = false;
        this._cachedLedges = [];
        this._ledgesCacheUs = 0;

        // Treat drop state
        this._treatActive = false;
        this._treatX = 0;
        this._treatY = 0;
        this._treatVx = 0;
        this._treatVy = 0;

        // Pointer / drag state
        this._pointerHeld = false;
        this._dragging = false;
        this._pressX = 0;
        this._pressY = 0;
        this._grabOffsetX = 0;
        this._grabOffsetY = 0;
        this._lastDragX = 0;
        this._lastDragY = 0;
        this._lastDragUs = 0;
        this._dragVx = 0;
        this._dragVy = 0;
        this._stageCaptureId = 0;
        this._speechTimeoutId = 0;

        // Actors
        this._hitActor = new St.DrawingArea({
            reactive: true,
            track_hover: true,
        });
        this._hitRepaintId = this._hitActor.connect('repaint', area => this._paintSprite(area));
        this._hitPressId = this._hitActor.connect('button-press-event', (_actor, event) => this._onButtonPress(event));

        this._treatActor = new St.DrawingArea({
            reactive: false,
            visible: false,
        });
        this._treatRepaintId = this._treatActor.connect('repaint', area => this._paintTreat(area));

        this._speechLabel = new St.Label({
            style_class: 'desktop-pet-companion-speech-bubble',
            reactive: false,
            visible: false,
        });

        this._menu = new PopupMenu.PopupMenu(this._hitActor, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(this._menu.actor);
        this._menu.actor.hide();
        this._menuManager = new PopupMenu.PopupMenuManager(this._hitActor);
        this._menuManager.addMenu(this._menu);

        this._attachActor(this._treatActor);
        this._attachActor(this._hitActor);
        this._attachActor(this._speechLabel);

        this._reloadAssets();
        this._updateActorSizes();
        this._syncPositions();
    }

    get pack() {
        return this._manager.getPack(this.packId);
    }

    get breed() {
        const p = this.pack;
        const breeds = Array.isArray(p.breeds) ? p.breeds : [];
        const want = this.breedId || p.defaultBreed || '';
        for (const b of breeds) {
            if (b.id === want)
                return b;
        }
        return breeds[0] || {
            id: 'default',
            name: p.species || 'Classic',
            swatch: p.accentColor || '#f2994a',
            accentColor: p.accentColor || '#f2994a',
            spritePath: p.spritePath,
        };
    }

    get canClimb() {
        const p = this.pack;
        return p.canClimb !== undefined ? Boolean(p.canClimb) : this.packId !== 'dog';
    }

    get effectiveClimbEdges() {
        return this.canClimb && this.climbEdges;
    }

    get effectiveJumpWidgets() {
        return this.canClimb && this.jumpWidgets;
    }

    get displayName() {
        const trimmed = (this.customName || '').trim();
        return trimmed.length > 0 ? trimmed : (this.pack.name || 'Companion');
    }

    get petW() {
        return Math.round((this.pack.frameWidth || 32) * this.spriteScale);
    }

    get petH() {
        return Math.round((this.pack.frameHeight || 32) * this.spriteScale);
    }

    get treatSize() {
        return Math.round(16 * Math.max(2, this.spriteScale * 0.75));
    }

    isActivelyMoving() {
        return this._dragging ||
            !this.onGround ||
            this.state === 'walk' ||
            this.state === 'climb' ||
            this.state === 'seek_widget' ||
            this.state === 'chase_treat' ||
            this.state === 'happy' ||
            this.state === 'eat' ||
            Math.abs(this.vx) > 6 ||
            this._treatActive ||
            this._particles.length > 0;
    }

    _computeBounds() {
        const idx = Main.layoutManager.primaryIndex;
        const wa = Main.layoutManager.getWorkAreaForMonitor(idx);
        const minX = wa.x;
        const minY = wa.y;
        const maxX = Math.max(minX, wa.x + wa.width - this.petW);
        const floorY = Math.max(minY, wa.y + wa.height - this.petH);
        return {minX, minY, maxX, floorY, width: wa.width, height: wa.height};
    }

    onMonitorsChanged() {
        this._bounds = this._computeBounds();
        this._ledgesCacheUs = 0;
        this.petX = clamp(this.petX, this._bounds.minX, this._bounds.maxX);
        this.petY = clamp(this.petY, this._bounds.minY, this._bounds.floorY);
        this._syncPositions();
    }

    _attachActor(actor) {
        this._detachActor(actor);
        if (this.alwaysOnTop) {
            Main.layoutManager.addChrome(actor, {
                affectsStruts: false,
                trackFullscreen: true,
            });
            this._actorsInChrome.add(actor);
        } else {
            Main.layoutManager._backgroundGroup.add_child(actor);
        }
    }

    _detachActor(actor) {
        if (!actor)
            return;
        if (this._actorsInChrome.has(actor)) {
            Main.layoutManager.removeChrome(actor);
            this._actorsInChrome.delete(actor);
        } else {
            const parent = actor.get_parent();
            if (parent)
                parent.remove_child(actor);
        }
    }

    _reattachAllActors() {
        this._attachActor(this._treatActor);
        this._attachActor(this._hitActor);
        for (const p of this._particles)
            this._attachActor(p.actor);
        this._attachActor(this._speechLabel);
    }

    _reloadAssets() {
        this._sheetSurface = loadPngSurface(this.breed.spritePath || this.pack.spritePath);
        this._treatSurface = loadPngSurface(this.pack.treatPath);
        const accent = this.breed.accentColor || this.pack.accentColor || '#f2994a';
        this._speechLabel.set_style(`border-color: ${accent};`);
        this._hitActor.queue_repaint();
        this._treatActor.queue_repaint();
    }

    _updateActorSizes() {
        this._hitActor.set_size(this.petW, this.petH);
        this._treatActor.set_size(this.treatSize, this.treatSize);
        this._bounds = this._computeBounds();
        this._ledgesCacheUs = 0;
        this.petX = clamp(this.petX, this._bounds.minX, this._bounds.maxX);
        if (this.petY > this._bounds.floorY)
            this.petY = this._bounds.floorY;
    }

    _syncPositions() {
        this._hitActor.set_position(Math.round(this.petX), Math.round(this.petY));
        if (this._treatActive)
            this._treatActor.set_position(Math.round(this._treatX), Math.round(this._treatY));
        if (this._speechLabel.visible) {
            const bw = this._speechLabel.width || 90;
            const bh = this._speechLabel.height || 26;
            const bx = clamp(
                this.petX + this.petW * 0.5 - bw * 0.5,
                this._bounds.minX + 8,
                this._bounds.minX + this._bounds.width - bw - 10
            );
            const by = Math.max(this._bounds.minY + 8, this.petY - bh - 8);
            this._speechLabel.set_position(Math.round(bx), Math.round(by));
        }
    }

    _resolveAnimSpec(animName) {
        const anims = this.pack.animations || {};
        if (anims[animName])
            return anims[animName];
        if (animName === 'jump' && anims.happy)
            return anims.happy;
        if (animName === 'fall') {
            if (anims.jump)
                return anims.jump;
            if (anims.drag)
                return anims.drag;
        }
        if (animName === 'climb' && anims.walk)
            return anims.walk;
        return anims.idle || {row: 0, frames: 4, fps: 4};
    }

    _paintSprite(area) {
        const [w] = area.get_surface_size();
        const cr = area.get_context();
        cr.setOperator(Cairo.Operator.CLEAR);
        cr.paint();
        cr.setOperator(Cairo.Operator.OVER);

        if (this._sheetSurface) {
            const fw = this.pack.frameWidth || 32;
            const fh = this.pack.frameHeight || 32;
            const spec = this._resolveAnimSpec(this._currentAnim);
            const row = spec.row !== undefined ? spec.row : 0;

            if (this.facingLeft) {
                cr.translate(w, 0);
                cr.scale(-1, 1);
            }
            cr.scale(this.spriteScale, this.spriteScale);
            cr.setSourceSurface(this._sheetSurface, -this._animFrame * fw, -row * fh);
            cr.getSource().setFilter(Cairo.Filter.NEAREST);
            cr.rectangle(0, 0, fw, fh);
            cr.fill();
        }

        cr.$dispose();
    }

    _paintTreat(area) {
        const [w, h] = area.get_surface_size();
        const cr = area.get_context();
        cr.setOperator(Cairo.Operator.CLEAR);
        cr.paint();
        cr.setOperator(Cairo.Operator.OVER);

        if (this._treatSurface) {
            const sw = this._treatSurface.getWidth();
            const sh = this._treatSurface.getHeight();
            if (sw > 0 && sh > 0) {
                cr.scale(w / sw, h / sh);
                cr.setSourceSurface(this._treatSurface, 0, 0);
                cr.getSource().setFilter(Cairo.Filter.NEAREST);
                cr.rectangle(0, 0, sw, sh);
                cr.fill();
            }
        }

        cr.$dispose();
    }

    _paintParticle(area, surface) {
        const [w, h] = area.get_surface_size();
        const cr = area.get_context();
        cr.setOperator(Cairo.Operator.CLEAR);
        cr.paint();
        cr.setOperator(Cairo.Operator.OVER);

        if (surface) {
            const sw = surface.getWidth();
            const sh = surface.getHeight();
            if (sw > 0 && sh > 0) {
                cr.scale(w / sw, h / sh);
                cr.setSourceSurface(surface, 0, 0);
                cr.getSource().setFilter(Cairo.Filter.NEAREST);
                cr.rectangle(0, 0, sw, sh);
                cr.fill();
            }
        }

        cr.$dispose();
    }

    _getParticleSurface(kind) {
        if (!this._particleSurfaces.has(kind)) {
            const path = GLib.build_filenamev([this._manager.extensionPath, 'assets', `${kind}.png`]);
            this._particleSurfaces.set(kind, loadPngSurface(path));
        }
        return this._particleSurfaces.get(kind);
    }

    _spawnParticle(kind, offsetX, offsetY) {
        if (this._particles.length >= MAX_PARTICLES) {
            const oldest = this._particles.shift();
            oldest.actor.disconnect(oldest.repaintId);
            this._detachActor(oldest.actor);
            oldest.actor.destroy();
        }

        const size = Math.round(16 * Math.max(1.5, this.spriteScale * 0.65));
        const ox = offsetX !== undefined ? offsetX : (Math.random() * this.petW * 0.6 + this.petW * 0.2);
        const oy = offsetY !== undefined ? offsetY : (this.petH * 0.15);
        const surface = this._getParticleSurface(kind);

        const actor = new St.DrawingArea({
            reactive: false,
            width: size,
            height: size,
        });
        const repaintId = actor.connect('repaint', area => this._paintParticle(area, surface));
        const baseX = this.petX + ox - size * 0.5;
        const py = this.petY + oy - size * 0.5;
        actor.set_position(Math.round(baseX), Math.round(py));
        this._attachActor(actor);
        actor.queue_repaint();

        this._particles.push({
            actor,
            repaintId,
            baseX,
            py,
            age: 0,
            maxAge: kind === 'zzz' ? 1.8 : 1.15,
            speedY: kind === 'zzz' ? 32 : (48 + Math.random() * 24),
            phase: Math.random() * 6.28,
        });
        this._manager.wakeFastTick();
    }

    _pickPhrase(kind) {
        const phrases = this.pack.phrases && this.pack.phrases[kind];
        if (Array.isArray(phrases) && phrases.length > 0)
            return phrases[Math.floor(Math.random() * phrases.length)];
        const fallback = {
            pet: ['happy~', 'purr~'],
            feed: ['yum!', 'nom nom!'],
            sleep: ['zzz...'],
            wake: ['ready!'],
            drag: ['whoa!'],
            climb: ['climbin\'~', 'up we go!'],
            ledge: ['nice view~', 'cozy perch!'],
            hungry: ['hungry...'],
        };
        const arr = fallback[kind] || ['...'];
        return arr[Math.floor(Math.random() * arr.length)];
    }

    showSpeech(text, durationMs = 2200) {
        this._speechLabel.set_text(text);
        this._speechLabel.visible = true;
        this._syncPositions();

        if (this._speechTimeoutId) {
            GLib.Source.remove(this._speechTimeoutId);
            this._speechTimeoutId = 0;
        }
        this._speechTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, durationMs, () => {
            this._speechTimeoutId = 0;
            this._speechLabel.visible = false;
            return GLib.SOURCE_REMOVE;
        });
        GLib.Source.set_name_by_id(this._speechTimeoutId, '[desktop-pet-companion] speech');
    }

    snapshot() {
        return makeDefaultPet(this.packId, {
            breedId: this.breed.id || this.breedId,
            customName: this.customName,
            spriteScale: this.spriteScale,
            stayPut: this.stayPut,
            alwaysOnTop: this.alwaysOnTop,
            climbEdges: this.climbEdges,
            jumpWidgets: this.jumpWidgets,
            hunger: Math.round(this.hunger * 10) / 10,
            happiness: Math.round(this.happiness * 10) / 10,
            energy: Math.round(this.energy * 10) / 10,
        });
    }

    applyConfig(cfg) {
        if (!cfg)
            return;

        let reloadAssets = false;
        let resize = false;
        let reattach = false;

        if (cfg.packId && cfg.packId !== this.packId) {
            this.packId = cfg.packId;
            reloadAssets = true;
            resize = true;
        }
        if (cfg.breedId !== undefined && cfg.breedId !== this.breedId) {
            this.breedId = cfg.breedId;
            reloadAssets = true;
        }
        if (cfg.customName !== undefined && cfg.customName !== this.customName)
            this.customName = cfg.customName;

        if (cfg.spriteScale !== undefined && Math.abs(cfg.spriteScale - this.spriteScale) > 0.05) {
            this.spriteScale = cfg.spriteScale;
            resize = true;
        }

        if (cfg.stayPut !== undefined) {
            this.stayPut = Boolean(cfg.stayPut);
            if (this.stayPut && (this.state === 'walk' || this.state === 'climb' || this.state === 'seek_widget')) {
                this.state = 'sit';
                this._targetLedge = null;
                this._climbingWidget = null;
                this.vx = 0;
            }
        }

        if (cfg.alwaysOnTop !== undefined && (cfg.alwaysOnTop === true) !== this.alwaysOnTop) {
            this.alwaysOnTop = cfg.alwaysOnTop === true;
            this._ledgesCacheUs = 0;
            reattach = true;
        }

        if (cfg.climbEdges !== undefined) {
            this.climbEdges = cfg.climbEdges !== false;
            this._ledgesCacheUs = 0;
            if (!this.climbEdges && this.state === 'climb') {
                this._climbingWidget = null;
                this.state = 'idle';
                this.onGround = false;
            }
        }

        if (cfg.jumpWidgets !== undefined) {
            this.jumpWidgets = cfg.jumpWidgets !== false;
            this._ledgesCacheUs = 0;
            if (!this.jumpWidgets && (this._currentLedge !== null || this._climbingWidget !== null)) {
                this._currentLedge = null;
                this._targetLedge = null;
                this._climbingWidget = null;
                if (this.state === 'climb')
                    this.state = 'idle';
                this.onGround = false;
            }
        }

        if (!this.canClimb) {
            this._currentLedge = null;
            this._targetLedge = null;
            this._climbingWidget = null;
            this._climbForTarget = false;
            this._isClimbJump = false;
            this._cachedLedges = [];
            this._ledgesCacheUs = 0;
            if (this.state === 'climb' || this.state === 'seek_widget') {
                this.state = 'idle';
                this.onGround = false;
            }
        }

        if (reattach)
            this._reattachAllActors();
        if (resize)
            this._updateActorSizes();
        if (reloadAssets)
            this._reloadAssets();
        this._syncPositions();
        this._manager.wakeFastTick();
    }

    _activeLedges() {
        if (!this.effectiveJumpWidgets || !this.alwaysOnTop)
            return [];

        const nowUs = GLib.get_monotonic_time();
        if (nowUs - this._ledgesCacheUs < LEDGE_CACHE_TTL_US)
            return this._cachedLedges;

        this._ledgesCacheUs = nowUs;
        const list = [];
        const activeWs = global.workspace_manager.get_active_workspace();
        const primary = Main.layoutManager.primaryIndex;
        const {minY, floorY, minX, maxX} = this._bounds;

        for (const actor of global.get_window_actors()) {
            const win = actor.meta_window;
            if (!win || win.minimized || win.is_hidden() || win.is_skip_taskbar() || win.is_fullscreen())
                continue;
            if (win.get_monitor() !== primary)
                continue;
            if (win.get_workspace() && win.get_workspace() !== activeWs)
                continue;

            const rect = win.get_frame_rect();
            if (!rect || rect.width < this.petW * 0.8 || rect.height < 40)
                continue;

            const winId = `${win.get_stable_sequence()}`;
            const title = win.get_title() || win.get_wm_class() || 'window';

            if (rect.y >= minY + this.petH * 0.55) {
                list.push({
                    id: `${winId}:top`,
                    name: title,
                    climbOnly: false,
                    x: rect.x,
                    y: rect.y,
                    w: rect.width,
                    h: rect.height,
                    standY: Math.max(minY, rect.y - this.petH + Math.round(this.petH * 0.12)),
                });
            } else if (this.effectiveClimbEdges) {
                const bottomY = rect.y + rect.height;
                if (bottomY < floorY - this.petH * 0.6) {
                    const leftGripX = rect.x - Math.round(this.petW * 0.78);
                    const rightGripX = rect.x + rect.width - Math.round(this.petW * 0.22);
                    const canLeft = leftGripX >= minX;
                    const canRight = rightGripX <= maxX;
                    if (!canLeft && !canRight)
                        continue;

                    const midX = (minX + maxX) * 0.5;
                    const useRight = (canLeft && canRight)
                        ? Math.abs(rightGripX - midX) < Math.abs(leftGripX - midX)
                        : canRight;
                    const gripX = useRight ? rightGripX : leftGripX;
                    const gripTopY = Math.max(minY + 4, rect.y - Math.round(this.petH * 0.10));
                    const gripBottomY = Math.max(
                        gripTopY + 24,
                        Math.min(floorY - this.petH, bottomY - Math.round(this.petH * 0.78))
                    );

                    list.push({
                        id: `${winId}:side`,
                        name: title,
                        climbOnly: true,
                        x: rect.x,
                        y: rect.y,
                        w: rect.width,
                        h: rect.height,
                        gripX,
                        gripFacingLeft: useRight,
                        gripTopY,
                        gripBottomY,
                        standY: gripBottomY,
                    });
                }
            }
        }

        this._cachedLedges = list;
        return list;
    }

    giveHeadpats() {
        if (this.state === 'sleep')
            this.showSpeech(this._pickPhrase('wake'), 2000);
        else
            this.showSpeech(this._pickPhrase('pet'), 2100);

        this.happiness = clamp(this.happiness + 12, 0, 100);
        this._targetLedge = null;
        if (this.state === 'climb') {
            for (let i = 0; i < 3; i++)
                this._spawnParticle('heart', this.petW * 0.5, this.petH * 0.1);
            this._manager.scheduleSave();
            return;
        }
        this.state = 'happy';
        this._stateTimeLeft = 1.8;
        if (this.onGround) {
            this.vy = -240;
            this.onGround = false;
            this._isJumping = true;
            this._isClimbJump = false;
        }
        for (let i = 0; i < 4; i++)
            this._spawnParticle('heart', this.petW * (0.18 + i * 0.2), this.petH * 0.12 - (i % 2) * 8);
        this._manager.wakeFastTick();
        this._manager.scheduleSave();
    }

    dropTreat() {
        const dir = this.facingLeft ? -1 : 1;
        const dist = 110 + Math.random() * 70;
        let tx = this.petX + this.petW * 0.5 + dir * dist;
        if (tx < this._bounds.minX + 40 || tx > this._bounds.maxX - 40)
            tx = this.petX + this.petW * 0.5 - dir * dist;

        this._treatX = clamp(
            tx,
            this._bounds.minX + 24,
            this._bounds.maxX + this.petW - this.treatSize - 24
        );
        this._treatY = Math.max(this._bounds.minY + 40, this.petY - 110);
        this._treatVx = dir * 35;
        this._treatVy = -90;
        this._treatActive = true;
        this._treatActor.visible = true;
        this._targetLedge = null;

        if (this.state === 'climb') {
            this._climbingWidget = null;
            this.onGround = false;
        }
        if (this._currentLedge !== null) {
            this._currentLedge = null;
            this.onGround = false;
            this.vy = -120;
        }
        if (this.state === 'sleep')
            this.showSpeech(this._pickPhrase('wake'), 1600);

        this.state = 'chase_treat';
        this._stateTimeLeft = 12.0;
        this._spawnParticle('sparkle', this.petW * 0.5, 0);
        this._syncPositions();
        this._manager.wakeFastTick();
    }

    toggleSleep() {
        this._targetLedge = null;
        if (this.state === 'sleep') {
            this.state = 'idle';
            this._stateTimeLeft = 3.0;
            this.showSpeech(this._pickPhrase('wake'), 2000);
        } else {
            if (this.state === 'climb') {
                this._climbingWidget = null;
                this.onGround = false;
            }
            this.state = 'sleep';
            this.vx = 0;
            this._stateTimeLeft = 24.0;
            this.showSpeech(this._pickPhrase('sleep'), 2000);
            this._spawnParticle('zzz', this.petW * 0.72, this.petH * 0.15);
        }
        this._manager.scheduleSave();
    }

    startZoomies() {
        if (this.energy < 10) {
            this.showSpeech('too sleepy...', 1800);
            return;
        }
        this._targetLedge = null;
        if (this.state === 'climb') {
            this._leapFromWall();
            this._manager.wakeFastTick();
            return;
        }
        this.state = 'walk';
        this._zoomiesLeft = 4.2;
        this._stateTimeLeft = 4.2;
        this._walkDir = this.facingLeft ? -1 : 1;
        this.happiness = clamp(this.happiness + 8, 0, 100);
        this.energy = clamp(this.energy - 5, 0, 100);
        if (this.onGround) {
            this.vy = -300;
            this.onGround = false;
            this._isJumping = true;
            this._isClimbJump = false;
        }
        this.showSpeech('zoomies!', 1800);
        for (let i = 0; i < 3; i++)
            this._spawnParticle('sparkle', this.petW * (0.2 + i * 0.3), this.petH * 0.2);
        this._manager.wakeFastTick();
        this._manager.scheduleSave();
    }

    _launchJumpOnto(target) {
        if (!this.canClimb)
            return;
        const targetX = target.climbOnly
            ? target.gripX
            : (target.x + Math.min(target.w - this.petW, Math.max(0, target.w * 0.3 + Math.random() * target.w * 0.4)));
        const targetY = target.climbOnly ? target.gripBottomY : target.standY;
        const dx = targetX - this.petX;
        const dy = this.petY - targetY;
        const headroom = Math.max(12, Math.min(this.petY, targetY) - this._bounds.minY - 4);
        const apexExtra = Math.min(80, headroom);
        const rise = Math.max(24, dy + apexExtra);
        const jumpVy = -Math.sqrt(2 * GRAVITY * rise);
        const tUp = -jumpVy / GRAVITY;
        const tDown = Math.sqrt(2 * Math.max(10, rise - dy) / GRAVITY);
        const totalT = Math.max(0.32, tUp + tDown);

        this._currentLedge = null;
        this._climbingWidget = null;
        this._targetLedge = null;
        this._climbForTarget = false;
        this.onGround = false;
        this._isJumping = true;
        this._isClimbJump = true;
        this.vx = clamp(dx / totalT, -760, 760);
        this.vy = jumpVy;
        this.facingLeft = this.vx < 0;
        this.state = 'idle';
        this._stateTimeLeft = 1.6;
        this.showSpeech('hop!', 1400);
        this._spawnParticle('sparkle', this.petW * 0.5, this.petH * 0.8);
    }

    _startWidgetClimb(lg) {
        if (!this.effectiveClimbEdges || !lg || !lg.climbOnly)
            return false;
        this._currentLedge = null;
        this._targetLedge = null;
        this._climbingWidget = lg;
        this._lastClimbedWidgetId = lg.id;
        this._climbSide = lg.gripFacingLeft ? -1 : 1;
        this.petX = lg.gripX;
        this.petY = clamp(this.petY, lg.gripTopY, lg.gripBottomY);
        this.facingLeft = lg.gripFacingLeft;
        this.state = 'climb';
        this.vx = 0;
        this.vy = 0;
        this.onGround = false;
        this._isJumping = false;
        this._isClimbJump = false;
        this._climbTargetY = lg.gripTopY;
        this._stateTimeLeft = 9.0;
        this.showSpeech(this._pickPhrase('climb'), 1800);
        this._spawnParticle('sparkle', this.petW * 0.5, this.petH * 0.2);
        return true;
    }

    _startWallClimb(side, explicitTargetY) {
        if (!this.effectiveClimbEdges)
            return false;
        this._currentLedge = null;
        this._climbingWidget = null;
        this._climbSide = side;
        this.petX = side < 0 ? this._bounds.minX : this._bounds.maxX;
        this.facingLeft = side < 0;
        this.state = 'climb';
        this.vx = 0;
        this.vy = 0;
        this.onGround = false;
        this._isJumping = false;
        this._isClimbJump = false;

        let targetY = explicitTargetY !== undefined
            ? explicitTargetY
            : (this._bounds.minY + (this._bounds.floorY - this._bounds.minY) * (0.18 + Math.random() * 0.45));

        if (explicitTargetY === undefined) {
            const ledges = this._activeLedges();
            for (const lg of ledges) {
                const nearRight = side > 0 && (lg.x + lg.w > this._bounds.minX + this._bounds.width * 0.55);
                const nearLeft = side < 0 && (lg.x < this._bounds.minX + this._bounds.width * 0.45);
                if (nearRight || nearLeft) {
                    targetY = Math.max(this._bounds.minY + 12, lg.standY - 30);
                    break;
                }
            }
        }

        this._climbTargetY = clamp(
            targetY,
            this._bounds.minY + 12,
            this._bounds.floorY - this.petH * 0.85
        );
        this._stateTimeLeft = 9.0;
        this.showSpeech(this._pickPhrase('climb'), 1800);
        this._spawnParticle('sparkle', this.petW * 0.5, this.petH * 0.2);
        return true;
    }

    _leapFromWall() {
        const wasWidgetId = this._climbingWidget ? this._climbingWidget.id : '';
        const awayDir = -this._climbSide;
        this.facingLeft = awayDir < 0;
        this.state = 'idle';
        this._currentLedge = null;
        this._climbingWidget = null;
        this.onGround = false;

        if (this._targetLedge !== null && this._targetLedge.id !== wasWidgetId) {
            this._launchJumpOnto(this._targetLedge);
            return;
        }

        const ledges = this._activeLedges();
        for (const lg of ledges) {
            if (lg.id === wasWidgetId)
                continue;
            const lgCenter = lg.climbOnly ? (lg.gripX + this.petW * 0.5) : (lg.x + lg.w * 0.5);
            const dx = lgCenter - (this.petX + this.petW * 0.5);
            const sameDir = (awayDir > 0 && dx > 10) || (awayDir < 0 && dx < -10);
            if (sameDir && Math.abs(dx) < 560 && lg.standY >= this.petY - 140) {
                this._launchJumpOnto(lg);
                return;
            }
        }

        this.vx = awayDir * (220 + Math.random() * 140);
        this.vy = -300 - Math.random() * 100;
        this._isJumping = true;
        this._isClimbJump = false;
        this._stateTimeLeft = 2.0;
    }

    _seekRandomWidget() {
        const ledges = this._activeLedges();
        if (!this.effectiveJumpWidgets || ledges.length === 0)
            return false;

        const candidates = ledges.filter(lg => !this._currentLedge || lg.id !== this._currentLedge.id);
        if (candidates.length === 0)
            return false;

        const picked = candidates[Math.floor(Math.random() * candidates.length)];
        const dy = this.petY - picked.standY;

        if (this._currentLedge !== null) {
            this._currentLedge = null;
            this.onGround = false;
            this._isJumping = true;
            this._isClimbJump = false;
            this.vy = -160;
        }

        this._targetLedge = picked;
        this._climbForTarget = dy > 380 && this.effectiveClimbEdges;
        this.state = 'seek_widget';
        this._stateTimeLeft = 14.0;
        this.showSpeech(`heading to ${picked.name}!`, 1600);
        return true;
    }

    startClimbOrJump() {
        if (!this.canClimb) {
            this.startZoomies();
            return;
        }
        if (this._seekRandomWidget()) {
            this._manager.wakeFastTick();
            return;
        }
        if (this.effectiveClimbEdges) {
            const nearRight = (this._bounds.maxX - this.petX) < (this.petX - this._bounds.minX);
            this._startWallClimb(nearRight ? 1 : -1);
            this._manager.wakeFastTick();
            return;
        }
        this.startZoomies();
    }

    handleAction(actionName) {
        if (actionName === 'pet')
            this.giveHeadpats();
        else if (actionName === 'feed')
            this.dropTreat();
        else if (actionName === 'sleep')
            this.toggleSleep();
        else if (actionName === 'zoomies')
            this.startZoomies();
        else if (actionName === 'climb')
            this.startClimbOrJump();
    }

    _chooseNextBehavior() {
        if (this._treatActive) {
            this.state = 'chase_treat';
            this._stateTimeLeft = 10.0;
            return;
        }
        if (this.energy < 18) {
            this.state = 'sleep';
            this._targetLedge = null;
            this.vx = 0;
            this._stateTimeLeft = 14.0 + Math.random() * 10.0;
            this.showSpeech(this._pickPhrase('sleep'), 2000);
            return;
        }
        if (this.stayPut) {
            const r = Math.random();
            if (r < 0.45) {
                this.state = 'sit';
                this._stateTimeLeft = 4.0 + Math.random() * 5.0;
            } else if (r < 0.8) {
                this.state = 'idle';
                this._stateTimeLeft = 3.0 + Math.random() * 4.0;
            } else {
                this.state = 'sleep';
                this._stateTimeLeft = 8.0 + Math.random() * 8.0;
            }
            this.vx = 0;
            return;
        }

        if (this._currentLedge !== null && Math.random() < 0.30) {
            const hopDir = this.petX > this._bounds.minX + this._bounds.width * 0.5 ? -1 : 1;
            this._currentLedge = null;
            this.onGround = false;
            this._isJumping = true;
            this._isClimbJump = false;
            this.vx = hopDir * (160 + Math.random() * 90);
            this.vy = -220;
            this.facingLeft = hopDir < 0;
            this.state = 'idle';
            this._stateTimeLeft = 1.8;
            return;
        }

        if (this.effectiveJumpWidgets && Math.random() < 0.35) {
            if (this._seekRandomWidget())
                return;
        }

        const r = Math.random();
        if (r < 0.50) {
            this.state = 'walk';
            if (this._currentLedge !== null) {
                const lxMin = this._currentLedge.x;
                const lxMax = Math.max(lxMin, this._currentLedge.x + this._currentLedge.w - this.petW);
                if (this.petX <= lxMin + 12)
                    this._walkDir = 1;
                else if (this.petX >= lxMax - 12)
                    this._walkDir = -1;
                else
                    this._walkDir = Math.random() < 0.5 ? -1 : 1;
            } else if (this.petX < this._bounds.minX + 100) {
                this._walkDir = 1;
            } else if (this.petX > this._bounds.maxX - 100) {
                this._walkDir = -1;
            } else {
                this._walkDir = Math.random() < 0.5 ? -1 : 1;
            }
            this.facingLeft = this._walkDir < 0;
            this._stateTimeLeft = 2.5 + Math.random() * 4.5;
        } else if (r < 0.72) {
            this.state = 'sit';
            this.vx = 0;
            this._stateTimeLeft = 3.0 + Math.random() * 4.5;
        } else if (r < 0.88) {
            this.state = 'idle';
            this.vx = 0;
            this._stateTimeLeft = 2.5 + Math.random() * 3.5;
        } else {
            this.state = 'sleep';
            this.vx = 0;
            this._stateTimeLeft = 8.0 + Math.random() * 10.0;
            this.showSpeech(this._pickPhrase('sleep'), 1800);
        }
    }

    _currentAnimName() {
        if (this._dragging || this.state === 'drag')
            return 'drag';
        if (this.state === 'climb')
            return 'climb';
        if (!this.onGround) {
            if (this._isClimbJump)
                return 'jump';
            if ((this._isJumping && this.vy <= 140) || this.vy < -40)
                return 'jump';
            return 'fall';
        }
        if (this.state === 'chase_treat' || this.state === 'seek_widget')
            return 'walk';
        return this.state;
    }

    step(dt) {
        // 1. Update particles
        for (let i = this._particles.length - 1; i >= 0; i--) {
            const p = this._particles[i];
            p.age += dt;
            if (p.age >= p.maxAge) {
                p.actor.disconnect(p.repaintId);
                this._detachActor(p.actor);
                p.actor.destroy();
                this._particles.splice(i, 1);
            } else {
                const sway = Math.sin(p.age * 5.0 + p.phase) * 7.0;
                p.py -= p.speedY * dt;
                p.actor.set_position(Math.round(p.baseX + sway), Math.round(p.py));
                const t = p.age / p.maxAge;
                p.actor.opacity = Math.round(Math.max(0, 255 * (1.0 - t * t)));
            }
        }

        // 2. Update dropped treat physics
        if (this._treatActive) {
            const treatFloor = Math.max(
                this._bounds.minY,
                this._bounds.floorY + this.petH - this.treatSize - 4
            );
            this._treatVy += GRAVITY * 0.85 * dt;
            this._treatX += this._treatVx * dt;
            this._treatY += this._treatVy * dt;

            if (this._treatX < this._bounds.minX + 12) {
                this._treatX = this._bounds.minX + 12;
                this._treatVx = Math.abs(this._treatVx) * 0.5;
            } else if (this._treatX > this._bounds.maxX + this.petW - this.treatSize - 12) {
                this._treatX = this._bounds.maxX + this.petW - this.treatSize - 12;
                this._treatVx = -Math.abs(this._treatVx) * 0.5;
            }

            if (this._treatY >= treatFloor) {
                this._treatY = treatFloor;
                if (Math.abs(this._treatVy) > 90) {
                    this._treatVy = -this._treatVy * 0.35;
                    this._treatVx *= 0.7;
                } else {
                    this._treatVy = 0;
                    this._treatVx *= 0.8;
                }
            }
        }

        // 3. Advance sprite animation frames
        const animName = this._currentAnimName();
        if (animName !== this._currentAnim) {
            this._currentAnim = animName;
            this._animFrame = 0;
            this._animAccum = 0;
            this._hitActor.queue_repaint();
        }
        const spec = this._resolveAnimSpec(animName);
        const fps = Math.max(1, Number(spec.fps || 4));
        const frames = Math.max(1, Number(spec.frames || 4));
        this._animAccum += dt;
        if (this._animAccum >= 1.0 / fps) {
            this._animAccum = 0;
            this._animFrame = (this._animFrame + 1) % frames;
            this._hitActor.queue_repaint();
        }

        if (this._dragging) {
            this._syncPositions();
            return;
        }

        // 4. Keep perched ledge synced
        const ledges = this._activeLedges();
        if (this._currentLedge !== null) {
            const stillThere = ledges.find(lg => lg.id === this._currentLedge.id) || null;
            if (!stillThere) {
                this._currentLedge = null;
                this.onGround = false;
            } else {
                this._currentLedge = stillThere;
                if (this.onGround)
                    this.petY = stillThere.standY;
            }
        }

        // 5. Climbing state (cat-only)
        if (this.state === 'climb') {
            if (!this.canClimb) {
                this._climbingWidget = null;
                this.state = 'idle';
                this.onGround = false;
                this._syncPositions();
                return;
            }
            if (this._climbingWidget !== null) {
                const stillWidget = ledges.find(lg => lg.id === this._climbingWidget.id && lg.climbOnly) || null;
                if (!stillWidget) {
                    this._climbingWidget = null;
                    this.state = 'idle';
                    this.onGround = false;
                    this._syncPositions();
                    return;
                }
                this._climbingWidget = stillWidget;
                this.petX = stillWidget.gripX;
                this.facingLeft = stillWidget.gripFacingLeft;
                this._climbTargetY = stillWidget.gripTopY;
            } else {
                this.petX = this._climbSide < 0 ? this._bounds.minX : this._bounds.maxX;
                this.facingLeft = this._climbSide < 0;
            }

            if (this.petY > this._climbTargetY + 4) {
                this.petY = Math.max(this._bounds.minY, this.petY - CLIMB_SPEED * dt);
            } else {
                this._stateTimeLeft -= dt;
                if (this._stateTimeLeft <= 8.1)
                    this._leapFromWall();
            }
            this._syncPositions();
            return;
        }

        if (this._zoomiesLeft > 0) {
            this._zoomiesLeft = Math.max(0, this._zoomiesLeft - dt);
            if (this.onGround && Math.random() < 0.04) {
                this._currentLedge = null;
                this.vy = -260;
                this.onGround = false;
                this._isJumping = true;
                this._isClimbJump = false;
            }
        }

        // 6. Airborne physics
        if (!this.onGround) {
            const prevY = this.petY;
            this.vy += GRAVITY * dt;
            this.petY += this.vy * dt;
            this.petX += this.vx * dt;

            if (this.petX < this._bounds.minX) {
                this.petX = this._bounds.minX;
                if (this.effectiveClimbEdges && this.petY < this._bounds.floorY - 70 && Math.abs(this.vx) < 260 && Math.random() < 0.35) {
                    this._startWallClimb(-1);
                    this._syncPositions();
                    return;
                }
                this.vx = Math.abs(this.vx) * 0.55;
                this.facingLeft = false;
            } else if (this.petX > this._bounds.maxX) {
                this.petX = this._bounds.maxX;
                if (this.effectiveClimbEdges && this.petY < this._bounds.floorY - 70 && Math.abs(this.vx) < 260 && Math.random() < 0.35) {
                    this._startWallClimb(1);
                    this._syncPositions();
                    return;
                }
                this.vx = -Math.abs(this.vx) * 0.55;
                this.facingLeft = true;
            }

            if (this.petY < this._bounds.minY) {
                this.petY = this._bounds.minY;
                this.vy = Math.abs(this.vy) * 0.4;
            }

            if (this.vy > 0 && this.effectiveJumpWidgets && !this._treatActive) {
                const petCenterX = this.petX + this.petW * 0.5;
                for (const lg of ledges) {
                    if (lg.climbOnly) {
                        if (lg.id === this._lastClimbedWidgetId)
                            continue;
                        if (Math.abs(this.petX - lg.gripX) <= this.petW * 0.65 &&
                            this.petY >= lg.gripTopY - 8 &&
                            this.petY <= lg.gripBottomY + 24) {
                            this._startWidgetClimb(lg);
                            this._syncPositions();
                            return;
                        }
                    } else if (petCenterX >= lg.x + 8 && petCenterX <= lg.x + lg.w - 8) {
                        if (prevY <= lg.standY + 18 && this.petY >= lg.standY) {
                            this.petY = lg.standY;
                            this.vy = 0;
                            this.vx *= 0.45;
                            this.onGround = true;
                            this._isJumping = false;
                            this._isClimbJump = false;
                            this._lastClimbedWidgetId = '';
                            this._currentLedge = lg;
                            this.state = 'sit';
                            this._stateTimeLeft = 3.0 + Math.random() * 4.0;
                            this.showSpeech(this._pickPhrase('ledge'), 1800);
                            this._spawnParticle('sparkle', this.petW * 0.5, this.petH * 0.85);
                            this._syncPositions();
                            return;
                        }
                    }
                }
            }

            if (this.petY >= this._bounds.floorY) {
                this.petY = this._bounds.floorY;
                this._currentLedge = null;
                this._lastClimbedWidgetId = '';
                if (Math.abs(this.vy) > 220) {
                    this.vy = -this.vy * 0.34;
                    this.vx *= 0.72;
                    this._isClimbJump = false;
                    this._isJumping = true;
                } else {
                    this.vy = 0;
                    this.onGround = true;
                    this._isJumping = false;
                    this._isClimbJump = false;
                }
            }

            this._syncPositions();
            return;
        }

        // 7. Ground / perched behavior
        const baseSpeed = this.pack.walkSpeed || 100;
        if (this.state === 'seek_widget' && this._targetLedge !== null) {
            const tg = this._targetLedge;
            if (this._climbForTarget) {
                const tgCenter = tg.x + tg.w * 0.5;
                const wantSide = tgCenter >= (this._bounds.minX + this._bounds.maxX) * 0.5 ? 1 : -1;
                const wallX = wantSide > 0 ? this._bounds.maxX : this._bounds.minX;
                const dxWall = wallX - this.petX;
                if (Math.abs(dxWall) <= 10) {
                    this._startWallClimb(wantSide, Math.max(this._bounds.minY + 12, tg.standY - 36));
                    this._syncPositions();
                    return;
                }
                const dir = dxWall > 0 ? 1 : -1;
                this.facingLeft = dir < 0;
                this.petX += dir * baseSpeed * 1.35 * dt;
            } else {
                const tgCenter = tg.x + tg.w * 0.5;
                const petCenter = this.petX + this.petW * 0.5;
                const dx = tgCenter - petCenter;
                if (Math.abs(dx) <= 280) {
                    this._launchJumpOnto(tg);
                    this._syncPositions();
                    return;
                }
                const dir = dx > 0 ? 1 : -1;
                this.facingLeft = dir < 0;
                this.petX += dir * baseSpeed * 1.3 * dt;
            }
            this._stateTimeLeft -= dt;
            if (this._stateTimeLeft <= 0) {
                this._targetLedge = null;
                this._chooseNextBehavior();
            }
        } else if (this.state === 'chase_treat' && this._treatActive) {
            const petCenter = this.petX + this.petW * 0.5;
            const treatCenter = this._treatX + this.treatSize * 0.5;
            const dx = treatCenter - petCenter;
            if (Math.abs(dx) <= this.petW * 0.42) {
                this.vx = 0;
                this.facingLeft = dx < 0;
                this.state = 'eat';
                this._stateTimeLeft = 2.6;
                this.showSpeech(this._pickPhrase('feed'), 2400);
                this._spawnParticle('sparkle', this.petW * 0.65, this.petH * 0.4);
            } else {
                const dir = dx > 0 ? 1 : -1;
                this.facingLeft = dir < 0;
                this.petX += dir * baseSpeed * 1.45 * dt;
            }
        } else if (this.state === 'eat') {
            this._stateTimeLeft -= dt;
            if (Math.random() < 0.05)
                this._spawnParticle('sparkle', this.petW * (this.facingLeft ? 0.2 : 0.8), this.petH * 0.45);
            if (this._stateTimeLeft <= 0) {
                this._treatActive = false;
                this._treatActor.visible = false;
                this.hunger = clamp(this.hunger + 34, 0, 100);
                this.happiness = clamp(this.happiness + 14, 0, 100);
                this.energy = clamp(this.energy + 8, 0, 100);
                this.state = 'happy';
                this._stateTimeLeft = 1.6;
                this.vy = -210;
                this.onGround = false;
                this._isJumping = true;
                this._isClimbJump = false;
                this._spawnParticle('heart', this.petW * 0.5, this.petH * 0.15);
                this._manager.scheduleSave();
            }
        } else if (this.state === 'walk') {
            const speedMult = this._zoomiesLeft > 0 ? 2.15 : 1.0;
            this.petX += this._walkDir * baseSpeed * speedMult * dt;
            this.facingLeft = this._walkDir < 0;

            if (this._currentLedge !== null) {
                const lxMin = Math.max(this._bounds.minX, this._currentLedge.x);
                const lxMax = Math.min(this._bounds.maxX, this._currentLedge.x + this._currentLedge.w - this.petW);
                if (this.petX <= lxMin) {
                    this.petX = lxMin;
                    this._walkDir = 1;
                    this.facingLeft = false;
                } else if (this.petX >= lxMax) {
                    this.petX = lxMax;
                    this._walkDir = -1;
                    this.facingLeft = true;
                }
            } else if (this.petX <= this._bounds.minX + 4) {
                this.petX = this._bounds.minX + 4;
                if (this.effectiveClimbEdges && !this.stayPut && Math.random() < 0.45) {
                    this._startWallClimb(-1);
                    this._syncPositions();
                    return;
                }
                this._walkDir = 1;
                this.facingLeft = false;
            } else if (this.petX >= this._bounds.maxX - 4) {
                this.petX = this._bounds.maxX - 4;
                if (this.effectiveClimbEdges && !this.stayPut && Math.random() < 0.45) {
                    this._startWallClimb(1);
                    this._syncPositions();
                    return;
                }
                this._walkDir = -1;
                this.facingLeft = true;
            }

            this._stateTimeLeft -= dt;
            if (this._stateTimeLeft <= 0)
                this._chooseNextBehavior();
        } else {
            if (this.state === 'sleep' && Math.random() < 0.08)
                this._spawnParticle('zzz', this.petW * (this.facingLeft ? 0.25 : 0.75), this.petH * 0.22);

            if (Math.abs(this.vx) > 6) {
                this.petX = clamp(this.petX + this.vx * dt, this._bounds.minX, this._bounds.maxX);
                this.vx *= 0.86;
            } else {
                this.vx = 0;
            }

            this._stateTimeLeft -= dt;
            if (this._stateTimeLeft <= 0)
                this._chooseNextBehavior();
        }

        this._syncPositions();
    }

    tickCareStats() {
        this.hunger = clamp(this.hunger - 0.55, 0, 100);
        if (this.state === 'sleep') {
            this.energy = clamp(this.energy + 3.2, 0, 100);
            if (this.energy >= 98) {
                this.state = 'idle';
                this._stateTimeLeft = 3.0;
                this.showSpeech(this._pickPhrase('wake'), 2000);
            }
        } else {
            this.energy = clamp(this.energy - 0.35, 0, 100);
        }

        if (this.hunger < 22) {
            this.happiness = clamp(this.happiness - 0.6, 0, 100);
            if (this.state !== 'sleep' && Math.random() < 0.35)
                this.showSpeech(this._pickPhrase('hungry'), 2400);
        } else {
            this.happiness = clamp(this.happiness - 0.18, 0, 100);
        }
    }

    _onButtonPress(event) {
        const button = event.get_button();
        if (button === 3) {
            if (this._menu.isOpen) {
                this._menu.close(true);
            } else {
                this._rebuildContextMenu();
                this._menu.open(true);
            }
            return Clutter.EVENT_STOP;
        }
        if (button === 1) {
            if (this._menu.isOpen)
                this._menu.close(true);
            const [sx, sy] = event.get_coords();
            this._pointerHeld = true;
            this._dragging = false;
            this._pressX = sx;
            this._pressY = sy;
            this._grabOffsetX = sx - this.petX;
            this._grabOffsetY = sy - this.petY;
            this._lastDragX = sx;
            this._lastDragY = sy;
            this._lastDragUs = GLib.get_monotonic_time();
            this._dragVx = 0;
            this._dragVy = 0;
            this._manager.wakeFastTick();
            this._connectStageDrag();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _connectStageDrag() {
        this._disconnectStageDrag();
        this._stageCaptureId = global.stage.connect('captured-event', (_stage, event) => {
            if (!this._pointerHeld)
                return Clutter.EVENT_PROPAGATE;

            const type = event.type();
            if (type === Clutter.EventType.MOTION) {
                const [sx, sy] = event.get_coords();
                const dist = Math.hypot(sx - this._pressX, sy - this._pressY);
                if (!this._dragging && dist >= 7) {
                    this._dragging = true;
                    this._currentLedge = null;
                    this._targetLedge = null;
                    this._climbingWidget = null;
                    this._isJumping = false;
                    this._isClimbJump = false;
                    this.state = 'drag';
                    this.vx = 0;
                    this.vy = 0;
                    this.onGround = false;
                    this.showSpeech(this._pickPhrase('drag'), 1600);
                }

                if (this._dragging) {
                    const nowUs = GLib.get_monotonic_time();
                    const dt = Math.max(0.004, (nowUs - this._lastDragUs) / 1000000.0);
                    const instVx = (sx - this._lastDragX) / dt;
                    const instVy = (sy - this._lastDragY) / dt;
                    this._dragVx = clamp(this._dragVx * 0.55 + instVx * 0.45, -1350, 1350);
                    this._dragVy = clamp(this._dragVy * 0.55 + instVy * 0.45, -1350, 1350);
                    this._lastDragX = sx;
                    this._lastDragY = sy;
                    this._lastDragUs = nowUs;

                    if (Math.abs(instVx) > 25)
                        this.facingLeft = instVx < 0;

                    this.petX = clamp(sx - this._grabOffsetX, this._bounds.minX, this._bounds.maxX);
                    this.petY = clamp(sy - this._grabOffsetY, this._bounds.minY, this._bounds.floorY);
                    this._syncPositions();
                    return Clutter.EVENT_STOP;
                }
            } else if (type === Clutter.EventType.BUTTON_RELEASE && event.get_button() === 1) {
                const wasDrag = this._dragging;
                this._pointerHeld = false;
                this._dragging = false;
                this._disconnectStageDrag();

                if (wasDrag) {
                    this._lastClimbedWidgetId = '';
                    if (this.effectiveClimbEdges && Math.abs(this._dragVx) < 260 && this.petY < this._bounds.floorY - 40) {
                        if (this.petX <= this._bounds.minX + 12) {
                            this._startWallClimb(-1);
                            this._syncPositions();
                            return Clutter.EVENT_STOP;
                        }
                        if (this.petX >= this._bounds.maxX - 12) {
                            this._startWallClimb(1);
                            this._syncPositions();
                            return Clutter.EVENT_STOP;
                        }
                        for (const lg of this._activeLedges()) {
                            if (lg.climbOnly &&
                                Math.abs(this.petX - lg.gripX) <= this.petW * 0.65 &&
                                this.petY >= lg.gripTopY - 12 &&
                                this.petY <= lg.gripBottomY + 24) {
                                this._startWidgetClimb(lg);
                                this._syncPositions();
                                return Clutter.EVENT_STOP;
                            }
                        }
                    }
                    this.vx = this._dragVx;
                    this.vy = this._dragVy;
                    this._isJumping = false;
                    this._isClimbJump = false;
                    this.onGround = this.petY >= this._bounds.floorY - 1 && this.vy >= 0;
                    this.state = 'idle';
                    this._stateTimeLeft = 1.6;
                    this._syncPositions();
                } else {
                    this.giveHeadpats();
                }
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _disconnectStageDrag() {
        if (this._stageCaptureId) {
            global.stage.disconnect(this._stageCaptureId);
            this._stageCaptureId = 0;
        }
    }

    _rebuildContextMenu() {
        this._menu.removeAll();

        const header = new PopupMenu.PopupMenuItem(
            `${this.displayName} (${this.breed.name})`,
            {reactive: false}
        );
        this._menu.addMenuItem(header);

        const statsItem = new PopupMenu.PopupMenuItem(
            `Hunger ${Math.round(this.hunger)}%  |  Happy ${Math.round(this.happiness)}%  |  Energy ${Math.round(this.energy)}%`,
            {reactive: false}
        );
        this._menu.addMenuItem(statsItem);
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._menu.addAction('Headpats', () => this.giveHeadpats());
        this._menu.addAction('Feed Treat', () => this.dropTreat());
        this._menu.addAction(this.state === 'sleep' ? 'Wake Up' : 'Nap', () => this.toggleSleep());
        this._menu.addAction('Zoomies', () => this.startZoomies());
        if (this.canClimb)
            this._menu.addAction('Jump to Window / Climb', () => this.startClimbOrJump());

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const breeds = Array.isArray(this.pack.breeds) ? this.pack.breeds : [];
        if (breeds.length > 1) {
            const breedSub = new PopupMenu.PopupSubMenuMenuItem('Breed / Coat Color');
            for (const b of breeds) {
                const item = new PopupMenu.PopupMenuItem(b.name);
                item.setOrnament(b.id === this.breed.id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
                item.connect('activate', () => {
                    this.breedId = b.id;
                    this._reloadAssets();
                    this.state = 'happy';
                    this._stateTimeLeft = 1.4;
                    this.showSpeech(`${b.name}!`, 1800);
                    this._manager.scheduleSave();
                });
                breedSub.menu.addMenuItem(item);
            }
            this._menu.addMenuItem(breedSub);
        }

        const speciesSub = new PopupMenu.PopupSubMenuMenuItem('Switch / Add Companion');
        for (const p of this._manager.packs) {
            const activeElsewhere = p.id !== this.packId && this._manager.hasPack(p.id);
            const switchItem = new PopupMenu.PopupMenuItem(
                activeElsewhere ? `${p.species} (Already on desktop)` : `Switch to ${p.species}`
            );
            switchItem.setOrnament(p.id === this.packId ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
            switchItem.sensitive = !activeElsewhere && p.id !== this.packId;
            switchItem.connect('activate', () => {
                this.applyConfig({packId: p.id, breedId: ''});
                this.state = 'happy';
                this._stateTimeLeft = 1.6;
                this.showSpeech(`hi! I'm ${this.displayName}!`, 2200);
                this._manager.scheduleSave();
            });
            speciesSub.menu.addMenuItem(switchItem);

            if (!this._manager.hasPack(p.id) && this._manager.petCount < MAX_PETS) {
                const addItem = new PopupMenu.PopupMenuItem(`+ Add ${p.species} Companion`);
                addItem.connect('activate', () => this._manager.spawnCompanion(p.id));
                speciesSub.menu.addMenuItem(addItem);
            }
        }
        this._menu.addMenuItem(speciesSub);

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const layerSwitch = new PopupMenu.PopupSwitchMenuItem('Above Open Windows', this.alwaysOnTop);
        layerSwitch.connect('toggled', (_item, state) => {
            this.applyConfig({alwaysOnTop: state});
            this.showSpeech(state ? 'above windows!' : 'chilling on desktop~', 1800);
            this._manager.scheduleSave();
        });
        this._menu.addMenuItem(layerSwitch);

        const roamSwitch = new PopupMenu.PopupSwitchMenuItem('Roam Freely', !this.stayPut);
        roamSwitch.connect('toggled', (_item, state) => {
            this.applyConfig({stayPut: !state});
            this._manager.scheduleSave();
        });
        this._menu.addMenuItem(roamSwitch);

        if (this.canClimb) {
            const climbSwitch = new PopupMenu.PopupSwitchMenuItem('Climb Screen Edges', this.climbEdges);
            climbSwitch.connect('toggled', (_item, state) => {
                this.applyConfig({climbEdges: state});
                this._manager.scheduleSave();
            });
            this._menu.addMenuItem(climbSwitch);

            const jumpSwitch = new PopupMenu.PopupSwitchMenuItem('Jump onto Windows (Above Apps)', this.jumpWidgets);
            jumpSwitch.connect('toggled', (_item, state) => {
                this.applyConfig({jumpWidgets: state});
                this._manager.scheduleSave();
            });
            this._menu.addMenuItem(jumpSwitch);
        }

        const sizeSub = new PopupMenu.PopupSubMenuMenuItem(`Size (${this.spriteScale}x)`);
        for (const sc of [2, 3, 4, 5]) {
            const scItem = new PopupMenu.PopupMenuItem(`${sc}x (${32 * sc}px)`);
            scItem.setOrnament(Math.abs(this.spriteScale - sc) < 0.1 ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
            scItem.connect('activate', () => {
                this.applyConfig({spriteScale: sc});
                this._manager.scheduleSave();
            });
            sizeSub.menu.addMenuItem(scItem);
        }
        this._menu.addMenuItem(sizeSub);

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._menu.addAction('Preferences...', () => this._manager.openPreferences());
        if (this._manager.petCount > 1)
            this._menu.addAction('Send Home', () => this._manager.dismissCompanion(this._index));
    }

    destroy() {
        if (this._speechTimeoutId) {
            GLib.Source.remove(this._speechTimeoutId);
            this._speechTimeoutId = 0;
        }
        this._disconnectStageDrag();

        if (this._menuManager && this._menu)
            this._menuManager.removeMenu(this._menu);
        if (this._menu) {
            this._menu.close(false);
            this._menu.destroy();
            this._menu = null;
        }
        this._menuManager = null;

        if (this._particles) {
            for (const p of this._particles) {
                p.actor.disconnect(p.repaintId);
                this._detachActor(p.actor);
                p.actor.destroy();
            }
            this._particles = null;
        }

        if (this._hitActor) {
            this._hitActor.disconnect(this._hitRepaintId);
            this._hitActor.disconnect(this._hitPressId);
            this._detachActor(this._hitActor);
            this._hitActor.destroy();
            this._hitActor = null;
        }

        if (this._treatActor) {
            this._treatActor.disconnect(this._treatRepaintId);
            this._detachActor(this._treatActor);
            this._treatActor.destroy();
            this._treatActor = null;
        }

        if (this._speechLabel) {
            this._detachActor(this._speechLabel);
            this._speechLabel.destroy();
            this._speechLabel = null;
        }

        if (this._actorsInChrome) {
            this._actorsInChrome.clear();
            this._actorsInChrome = null;
        }
        if (this._particleSurfaces) {
            this._particleSurfaces.clear();
            this._particleSurfaces = null;
        }
        this._sheetSurface = null;
        this._treatSurface = null;
        this._currentLedge = null;
        this._targetLedge = null;
        this._climbingWidget = null;
        this._cachedLedges = null;
        this._bounds = null;
        this._manager = null;
    }
}
