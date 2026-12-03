import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {makeDefaultPet} from './petData.js';
import {SpriteView} from './spriteView.js';
import {PetEffects} from './petEffects.js';
import {PetPhysics, clamp} from './petPhysics.js';
import {PetMenu} from './petMenu.js';

export class PetCompanion {
    constructor(manager, index, config) {
        this._manager = manager;
        this.index = index;
        this._actorsInChrome = new Set();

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

        this._currentAnim = 'idle';
        this._animFrame = 0;
        this._animAccum = 0;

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

        this._view = new SpriteView(this.pack.frameWidth || 32, this.pack.frameHeight || 32, this.spriteScale);
        this._pressId = this._view.actor.connect('button-press-event', (_actor, event) => this._onButtonPress(event));
        this._attachActor(this._view.actor);

        this._physics = new PetPhysics(this, index);
        this._effects = new PetEffects(
            this._manager.extensionPath,
            actor => this._attachActor(actor),
            actor => this._detachActor(actor)
        );
        this._menu = new PetMenu(this, manager, this._view.actor);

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
        return breeds.find(b => b.id === want) || breeds[0] || {
            id: 'default',
            name: p.species || 'Classic',
            swatch: p.accentColor || '#f2994a',
            accentColor: p.accentColor || '#f2994a',
            spritePath: p.spritePath,
        };
    }

    get canClimb() {
        return this.pack.canClimb !== undefined ? Boolean(this.pack.canClimb) : this.packId !== 'dog';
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

    get isSleeping() {
        return this._physics.state === 'sleep';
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
            this._physics.isActivelyMoving() ||
            this._effects.treatActive ||
            this._effects.hasActiveParticles;
    }

    onMonitorsChanged() {
        this._physics.refreshBounds();
        this._syncPositions();
    }

    _attachActor(actor) {
        this._detachActor(actor);
        // Desktop-only mode attaches to Main.layoutManager._backgroundGroup (the same private
        // wallpaper layer used by GNOME's desktop-icons extensions) so the pet stays behind open windows.
        if (!this.alwaysOnTop && Main.layoutManager._backgroundGroup) {
            Main.layoutManager._backgroundGroup.add_child(actor);
        } else {
            Main.layoutManager.addChrome(actor, {
                affectsStruts: false,
                trackFullscreen: true,
            });
            this._actorsInChrome.add(actor);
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
        this._effects.reattachAll();
        this._attachActor(this._view.actor);
        this._attachActor(this._effects.speechLabel);
    }

    _reloadAssets() {
        this._view.loadSprite(this.breed.spritePath || this.pack.spritePath);
        const accent = this.breed.accentColor || this.pack.accentColor || '#f2994a';
        this._effects.setTreatAsset(this.pack.treatPath, this.treatSize, accent);
    }

    _updateActorSizes() {
        this._view.setGeometry(this.pack.frameWidth || 32, this.pack.frameHeight || 32, this.spriteScale);
        this._effects.setTreatAsset(null, this.treatSize, null);
        this._physics.refreshBounds();
    }

    _syncPositions() {
        this._view.actor.set_position(Math.round(this._physics.petX), Math.round(this._physics.petY));
        this._effects.syncPositions(this._physics.petX, this._physics.petY, this.petW, this._physics.bounds);
    }

    _resolveAnimSpec(animName) {
        const anims = this.pack.animations || {};
        if (anims[animName])
            return anims[animName];
        if (animName === 'jump' && anims.happy)
            return anims.happy;
        if (animName === 'fall')
            return anims.jump || anims.drag || anims.idle;
        if (animName === 'climb' && anims.walk)
            return anims.walk;
        return anims.idle || {row: 0, frames: 4, fps: 4};
    }

    _pickPhrase(kind) {
        const phrases = this.pack.phrases && this.pack.phrases[kind];
        if (Array.isArray(phrases) && phrases.length > 0)
            return phrases[Math.floor(Math.random() * phrases.length)];
        return kind;
    }

    showSpeech(text, durationMs = 2200) {
        this._effects.showSpeech(text, this._physics.petX, this._physics.petY, this.petW, this._physics.bounds, durationMs);
    }

    sayPhrase(kind, durationMs = 2200) {
        this.showSpeech(this._pickPhrase(kind), durationMs);
    }

    spawnEffect(kind, offsetX, offsetY) {
        const ox = offsetX !== undefined ? offsetX : (Math.random() * this.petW * 0.6 + this.petW * 0.2);
        const oy = offsetY !== undefined ? offsetY : (this.petH * 0.15);
        this._effects.spawnParticle(kind, this._physics.petX + ox, this._physics.petY + oy, this.spriteScale);
        this._manager.wakeFastTick();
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
        if (cfg.customName !== undefined)
            this.customName = cfg.customName;

        if (cfg.spriteScale !== undefined && Math.abs(cfg.spriteScale - this.spriteScale) > 0.05) {
            this.spriteScale = cfg.spriteScale;
            resize = true;
        }
        if (cfg.stayPut !== undefined) {
            this.stayPut = Boolean(cfg.stayPut);
            if (this.stayPut && ['walk', 'climb', 'seek_widget'].includes(this._physics.state)) {
                this._physics.clearClimbingState();
                this._physics.state = 'sit';
                this._physics.vx = 0;
            }
        }
        if (cfg.alwaysOnTop !== undefined && (cfg.alwaysOnTop === true) !== this.alwaysOnTop) {
            this.alwaysOnTop = cfg.alwaysOnTop === true;
            this._physics.invalidateLedges();
            reattach = true;
        }
        if (cfg.climbEdges !== undefined) {
            this.climbEdges = cfg.climbEdges !== false;
            this._physics.invalidateLedges();
            if (!this.climbEdges && this._physics.state === 'climb')
                this._physics.clearClimbingState();
        }
        if (cfg.jumpWidgets !== undefined) {
            this.jumpWidgets = cfg.jumpWidgets !== false;
            this._physics.invalidateLedges();
            if (!this.jumpWidgets && (this._physics.currentLedge !== null || this._physics.climbingWidget !== null))
                this._physics.clearClimbingState();
        }
        if (!this.canClimb)
            this._physics.clearClimbingState();

        if (reattach)
            this._reattachAllActors();
        if (resize)
            this._updateActorSizes();
        if (reloadAssets)
            this._reloadAssets();
        this._syncPositions();
        this._manager.wakeFastTick();
    }

    selectBreed(breedObj) {
        this.breedId = breedObj.id;
        this._reloadAssets();
        this._physics.state = 'happy';
        this._physics.stateTimeLeft = 1.4;
        this.showSpeech(`${breedObj.name}!`, 1800);
        this._manager.scheduleSave();
    }

    switchSpecies(newPackId) {
        this.applyConfig({packId: newPackId, breedId: ''});
        this._physics.state = 'happy';
        this._physics.stateTimeLeft = 1.6;
        this.showSpeech(`hi! I'm ${this.displayName}!`, 2200);
        this._manager.scheduleSave();
    }

    giveHeadpats() {
        this.sayPhrase(this._physics.state === 'sleep' ? 'wake' : 'pet', 2100);
        this.happiness = clamp(this.happiness + 12, 0, 100);
        this._physics.targetLedge = null;
        if (this._physics.state === 'climb') {
            for (let i = 0; i < 3; i++)
                this.spawnEffect('heart', this.petW * 0.5, this.petH * 0.1);
            this._manager.scheduleSave();
            return;
        }
        this._physics.state = 'happy';
        this._physics.stateTimeLeft = 1.8;
        if (this._physics.onGround) {
            this._physics.vy = -240;
            this._physics.onGround = false;
            this._physics.isJumping = true;
            this._physics.isClimbJump = false;
        }
        for (let i = 0; i < 4; i++)
            this.spawnEffect('heart', this.petW * (0.18 + i * 0.2), this.petH * 0.12 - (i % 2) * 8);
        this._manager.wakeFastTick();
        this._manager.scheduleSave();
    }

    dropTreat() {
        this._effects.dropTreat(
            this._physics.petX,
            this._physics.petY,
            this.petW,
            this._physics.facingLeft,
            this._physics.bounds
        );
        this._physics.targetLedge = null;
        if (this._physics.state === 'climb') {
            this._physics.climbingWidget = null;
            this._physics.onGround = false;
        }
        if (this._physics.currentLedge !== null) {
            this._physics.currentLedge = null;
            this._physics.onGround = false;
            this._physics.vy = -120;
        }
        if (this._physics.state === 'sleep')
            this.sayPhrase('wake', 1600);
        this._physics.state = 'chase_treat';
        this._physics.stateTimeLeft = 12.0;
        this.spawnEffect('sparkle', this.petW * 0.5, 0);
        this._syncPositions();
        this._manager.wakeFastTick();
    }

    onFinishedEating() {
        this.hunger = clamp(this.hunger + 34, 0, 100);
        this.happiness = clamp(this.happiness + 14, 0, 100);
        this.energy = clamp(this.energy + 8, 0, 100);
        this.spawnEffect('heart', this.petW * 0.5, this.petH * 0.15);
        this._manager.scheduleSave();
    }

    toggleSleep() {
        this._physics.targetLedge = null;
        if (this._physics.state === 'sleep') {
            this._physics.state = 'idle';
            this._physics.stateTimeLeft = 3.0;
            this.sayPhrase('wake', 2000);
        } else {
            if (this._physics.state === 'climb') {
                this._physics.climbingWidget = null;
                this._physics.onGround = false;
            }
            this._physics.state = 'sleep';
            this._physics.vx = 0;
            this._physics.stateTimeLeft = 24.0;
            this.sayPhrase('sleep', 2000);
            this.spawnEffect('zzz', this.petW * 0.72, this.petH * 0.15);
        }
        this._manager.scheduleSave();
    }

    startZoomies() {
        if (this.energy < 10) {
            this.showSpeech('too sleepy...', 1800);
            return;
        }
        this._physics.targetLedge = null;
        if (this._physics.state === 'climb') {
            this._physics.leapFromWall();
            this._manager.wakeFastTick();
            return;
        }
        this._physics.state = 'walk';
        this._physics.zoomiesLeft = 4.2;
        this._physics.stateTimeLeft = 4.2;
        this._physics.walkDir = this._physics.facingLeft ? -1 : 1;
        this.happiness = clamp(this.happiness + 8, 0, 100);
        this.energy = clamp(this.energy - 5, 0, 100);
        if (this._physics.onGround) {
            this._physics.vy = -300;
            this._physics.onGround = false;
            this._physics.isJumping = true;
            this._physics.isClimbJump = false;
        }
        this.showSpeech('zoomies!', 1800);
        for (let i = 0; i < 3; i++)
            this.spawnEffect('sparkle', this.petW * (0.2 + i * 0.3), this.petH * 0.2);
        this._manager.wakeFastTick();
        this._manager.scheduleSave();
    }

    startClimbOrJump() {
        if (!this.canClimb) {
            this.startZoomies();
            return;
        }
        if (this._physics.seekRandomWidget()) {
            this._manager.wakeFastTick();
            return;
        }
        if (this.effectiveClimbEdges) {
            const {minX, maxX} = this._physics.bounds;
            const nearRight = (maxX - this._physics.petX) < (this._physics.petX - minX);
            this._physics.startWallClimb(nearRight ? 1 : -1);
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

    step(dt) {
        this._effects.step(dt, this.petW, this._physics.bounds);
        if (!this._dragging)
            this._physics.step(dt, this._effects);

        const animName = this._physics.currentAnimName(this._dragging);
        if (animName !== this._currentAnim) {
            this._currentAnim = animName;
            this._animFrame = 0;
            this._animAccum = 0;
        }
        const spec = this._resolveAnimSpec(animName);
        const fps = Math.max(1, Number(spec.fps || 4));
        const frames = Math.max(1, Number(spec.frames || 4));
        this._animAccum += dt;
        if (this._animAccum >= 1.0 / fps) {
            this._animAccum = 0;
            this._animFrame = (this._animFrame + 1) % frames;
        }

        const row = spec.row !== undefined ? spec.row : 0;
        this._view.setFrame(this._animFrame, row, this._physics.facingLeft);
        this._syncPositions();
    }

    tickCareStats() {
        this.hunger = clamp(this.hunger - 0.55, 0, 100);
        if (this._physics.state === 'sleep') {
            this.energy = clamp(this.energy + 3.2, 0, 100);
            if (this.energy >= 98) {
                this._physics.state = 'idle';
                this._physics.stateTimeLeft = 3.0;
                this.sayPhrase('wake', 2000);
            }
        } else {
            this.energy = clamp(this.energy - 0.35, 0, 100);
        }

        if (this.hunger < 22) {
            this.happiness = clamp(this.happiness - 0.6, 0, 100);
            if (this._physics.state !== 'sleep' && Math.random() < 0.35)
                this.sayPhrase('hungry', 2400);
        } else {
            this.happiness = clamp(this.happiness - 0.18, 0, 100);
        }
    }

    _onButtonPress(event) {
        const button = event.get_button();
        if (button === 3) {
            this._menu.toggle();
            return Clutter.EVENT_STOP;
        }
        if (button === 1) {
            this._menu.close(true);
            const [sx, sy] = event.get_coords();
            this._pointerHeld = true;
            this._dragging = false;
            this._pressX = sx;
            this._pressY = sy;
            this._grabOffsetX = sx - this._physics.petX;
            this._grabOffsetY = sy - this._physics.petY;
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
                if (!this._dragging && Math.hypot(sx - this._pressX, sy - this._pressY) >= 7) {
                    this._dragging = true;
                    this._physics.clearClimbingState();
                    this._physics.isJumping = false;
                    this._physics.state = 'drag';
                    this._physics.vx = 0;
                    this._physics.vy = 0;
                    this._physics.onGround = false;
                    this.sayPhrase('drag', 1600);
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
                        this._physics.facingLeft = instVx < 0;

                    this._physics.petX = clamp(sx - this._grabOffsetX, this._physics.bounds.minX, this._physics.bounds.maxX);
                    this._physics.petY = clamp(sy - this._grabOffsetY, this._physics.bounds.minY, this._physics.bounds.floorY);
                    this._syncPositions();
                    return Clutter.EVENT_STOP;
                }
            } else if (type === Clutter.EventType.BUTTON_RELEASE && event.get_button() === 1) {
                const wasDrag = this._dragging;
                this._pointerHeld = false;
                this._dragging = false;
                this._disconnectStageDrag();

                if (wasDrag)
                    this._finishDrag();
                else
                    this.giveHeadpats();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _finishDrag() {
        const p = this._physics;
        p.lastClimbedWidgetId = '';
        if (this.effectiveClimbEdges && Math.abs(this._dragVx) < 260 && p.petY < p.bounds.floorY - 40) {
            if (p.petX <= p.bounds.minX + 12) {
                p.startWallClimb(-1);
                this._syncPositions();
                return;
            }
            if (p.petX >= p.bounds.maxX - 12) {
                p.startWallClimb(1);
                this._syncPositions();
                return;
            }
            for (const lg of p.getActiveLedges()) {
                if (lg.climbOnly &&
                    Math.abs(p.petX - lg.gripX) <= this.petW * 0.65 &&
                    p.petY >= lg.gripTopY - 12 &&
                    p.petY <= lg.gripBottomY + 24) {
                    p.startWidgetClimb(lg);
                    this._syncPositions();
                    return;
                }
            }
        }
        p.vx = this._dragVx;
        p.vy = this._dragVy;
        p.isJumping = false;
        p.isClimbJump = false;
        p.onGround = p.petY >= p.bounds.floorY - 1 && p.vy >= 0;
        p.state = 'idle';
        p.stateTimeLeft = 1.6;
        this._syncPositions();
    }

    _disconnectStageDrag() {
        if (this._stageCaptureId) {
            global.stage.disconnect(this._stageCaptureId);
            this._stageCaptureId = 0;
        }
    }

    destroy() {
        this._disconnectStageDrag();

        if (this._menu) {
            this._menu.destroy();
            this._menu = null;
        }
        if (this._effects) {
            this._effects.destroy();
            this._effects = null;
        }
        if (this._view) {
            if (this._view.actor) {
                this._view.actor.disconnect(this._pressId);
                this._detachActor(this._view.actor);
            }
            this._view.destroy();
            this._view = null;
        }
        if (this._physics) {
            this._physics.destroy();
            this._physics = null;
        }
        if (this._actorsInChrome) {
            this._actorsInChrome.clear();
            this._actorsInChrome = null;
        }
        this._manager = null;
    }
}
