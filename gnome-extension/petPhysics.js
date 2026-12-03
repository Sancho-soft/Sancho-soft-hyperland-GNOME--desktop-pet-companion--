import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const GRAVITY = 1480.0;
const CLIMB_SPEED = 96.0;
const LEDGE_CACHE_TTL_US = 1_000_000;

export function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

export class PetPhysics {
    constructor(owner, index) {
        this._owner = owner;
        this.bounds = this.computeBounds();

        const frac = 0.25 + ((index * 0.23) % 0.5);
        this.petX = clamp(
            this.bounds.minX + (this.bounds.maxX - this.bounds.minX) * frac,
            this.bounds.minX,
            this.bounds.maxX
        );
        this.petY = Math.max(this.bounds.minY + 40, this.bounds.floorY * 0.5);
        this.vx = (Math.random() < 0.5 ? -1 : 1) * 45;
        this.vy = 0;
        this.facingLeft = this.vx < 0;
        this.onGround = false;
        this.isJumping = false;
        this.isClimbJump = false;

        this.state = 'idle';
        this.stateTimeLeft = 2.0;
        this.walkDir = 1;
        this.zoomiesLeft = 0;
        this.climbSide = 1;
        this.climbTargetY = 220;
        this.currentLedge = null;
        this.targetLedge = null;
        this.climbingWidget = null;
        this.lastClimbedWidgetId = '';
        this.climbForTarget = false;
        this._cachedLedges = [];
        this._ledgesCacheUs = 0;
    }

    computeBounds() {
        const idx = Main.layoutManager.primaryIndex;
        const wa = Main.layoutManager.getWorkAreaForMonitor(idx);
        const petW = this._owner.petW;
        const petH = this._owner.petH;
        const minX = wa.x;
        const minY = wa.y;
        const maxX = Math.max(minX, wa.x + wa.width - petW);
        const floorY = Math.max(minY, wa.y + wa.height - petH);
        return {minX, minY, maxX, floorY, width: wa.width, height: wa.height, petW, petH};
    }

    invalidateLedges() {
        this._ledgesCacheUs = 0;
        this._cachedLedges = [];
    }

    refreshBounds() {
        this.bounds = this.computeBounds();
        this._ledgesCacheUs = 0;
        this.petX = clamp(this.petX, this.bounds.minX, this.bounds.maxX);
        this.petY = clamp(this.petY, this.bounds.minY, this.bounds.floorY);
    }

    clearClimbingState() {
        this.currentLedge = null;
        this.targetLedge = null;
        this.climbingWidget = null;
        this.climbForTarget = false;
        this.isClimbJump = false;
        this.invalidateLedges();
        if (this.state === 'climb' || this.state === 'seek_widget') {
            this.state = 'idle';
            this.onGround = false;
        }
    }

    isActivelyMoving() {
        return !this.onGround ||
            this.state === 'walk' ||
            this.state === 'climb' ||
            this.state === 'seek_widget' ||
            this.state === 'chase_treat' ||
            this.state === 'happy' ||
            this.state === 'eat' ||
            Math.abs(this.vx) > 6;
    }

    currentAnimName(dragging) {
        if (dragging || this.state === 'drag')
            return 'drag';
        if (this.state === 'climb')
            return 'climb';
        if (!this.onGround) {
            if (this.isClimbJump)
                return 'jump';
            if ((this.isJumping && this.vy <= 140) || this.vy < -40)
                return 'jump';
            return 'fall';
        }
        if (this.state === 'chase_treat' || this.state === 'seek_widget')
            return 'walk';
        return this.state;
    }

    getActiveLedges() {
        if (!this._owner.effectiveJumpWidgets || !this._owner.alwaysOnTop)
            return [];

        const nowUs = GLib.get_monotonic_time();
        if (nowUs - this._ledgesCacheUs < LEDGE_CACHE_TTL_US)
            return this._cachedLedges;

        this._ledgesCacheUs = nowUs;
        const list = [];
        const activeWs = global.workspace_manager.get_active_workspace();
        const primary = Main.layoutManager.primaryIndex;
        const {minY, floorY, minX, maxX, petW, petH} = this.bounds;

        for (const actor of global.get_window_actors()) {
            const win = actor.meta_window;
            if (!win || win.minimized || win.is_hidden() || win.is_skip_taskbar() || win.is_fullscreen())
                continue;
            if (win.get_monitor() !== primary)
                continue;
            if (win.get_workspace() && win.get_workspace() !== activeWs)
                continue;

            const rect = win.get_frame_rect();
            if (!rect || rect.width < petW * 0.8 || rect.height < 40)
                continue;

            const winId = `${win.get_stable_sequence()}`;
            const title = win.get_title() || win.get_wm_class() || 'window';

            if (rect.y >= minY + petH * 0.55) {
                list.push({
                    id: `${winId}:top`,
                    name: title,
                    climbOnly: false,
                    x: rect.x,
                    y: rect.y,
                    w: rect.width,
                    h: rect.height,
                    standY: Math.max(minY, rect.y - petH + Math.round(petH * 0.12)),
                });
            } else if (this._owner.effectiveClimbEdges) {
                const bottomY = rect.y + rect.height;
                if (bottomY < floorY - petH * 0.6) {
                    const leftGripX = rect.x - Math.round(petW * 0.78);
                    const rightGripX = rect.x + rect.width - Math.round(petW * 0.22);
                    const canLeft = leftGripX >= minX;
                    const canRight = rightGripX <= maxX;
                    if (!canLeft && !canRight)
                        continue;

                    const midX = (minX + maxX) * 0.5;
                    const useRight = (canLeft && canRight)
                        ? Math.abs(rightGripX - midX) < Math.abs(leftGripX - midX)
                        : canRight;
                    const gripX = useRight ? rightGripX : leftGripX;
                    const gripTopY = Math.max(minY + 4, rect.y - Math.round(petH * 0.10));
                    const gripBottomY = Math.max(
                        gripTopY + 24,
                        Math.min(floorY - petH, bottomY - Math.round(petH * 0.78))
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

    launchJumpOnto(target) {
        if (!this._owner.canClimb)
            return;
        const petW = this._owner.petW;
        const petH = this._owner.petH;
        const targetX = target.climbOnly
            ? target.gripX
            : (target.x + Math.min(target.w - petW, Math.max(0, target.w * 0.3 + Math.random() * target.w * 0.4)));
        const targetY = target.climbOnly ? target.gripBottomY : target.standY;
        const dx = targetX - this.petX;
        const dy = this.petY - targetY;
        const headroom = Math.max(12, Math.min(this.petY, targetY) - this.bounds.minY - 4);
        const rise = Math.max(24, dy + Math.min(80, headroom));
        const jumpVy = -Math.sqrt(2 * GRAVITY * rise);
        const tUp = -jumpVy / GRAVITY;
        const tDown = Math.sqrt(2 * Math.max(10, rise - dy) / GRAVITY);
        const totalT = Math.max(0.32, tUp + tDown);

        this.currentLedge = null;
        this.climbingWidget = null;
        this.targetLedge = null;
        this.climbForTarget = false;
        this.onGround = false;
        this.isJumping = true;
        this.isClimbJump = true;
        this.vx = clamp(dx / totalT, -760, 760);
        this.vy = jumpVy;
        this.facingLeft = this.vx < 0;
        this.state = 'idle';
        this.stateTimeLeft = 1.6;
        this._owner.showSpeech('hop!', 1400);
        this._owner.spawnEffect('sparkle', petW * 0.5, petH * 0.8);
    }

    startWidgetClimb(lg) {
        if (!this._owner.effectiveClimbEdges || !lg || !lg.climbOnly)
            return false;
        this.currentLedge = null;
        this.targetLedge = null;
        this.climbingWidget = lg;
        this.lastClimbedWidgetId = lg.id;
        this.climbSide = lg.gripFacingLeft ? -1 : 1;
        this.petX = lg.gripX;
        this.petY = clamp(this.petY, lg.gripTopY, lg.gripBottomY);
        this.facingLeft = lg.gripFacingLeft;
        this.state = 'climb';
        this.vx = 0;
        this.vy = 0;
        this.onGround = false;
        this.isJumping = false;
        this.isClimbJump = false;
        this.climbTargetY = lg.gripTopY;
        this.stateTimeLeft = 9.0;
        this._owner.sayPhrase('climb', 1800);
        this._owner.spawnEffect('sparkle', this._owner.petW * 0.5, this._owner.petH * 0.2);
        return true;
    }

    startWallClimb(side, explicitTargetY) {
        if (!this._owner.effectiveClimbEdges)
            return false;
        this.currentLedge = null;
        this.climbingWidget = null;
        this.climbSide = side;
        this.petX = side < 0 ? this.bounds.minX : this.bounds.maxX;
        this.facingLeft = side < 0;
        this.state = 'climb';
        this.vx = 0;
        this.vy = 0;
        this.onGround = false;
        this.isJumping = false;
        this.isClimbJump = false;

        let targetY = explicitTargetY !== undefined
            ? explicitTargetY
            : (this.bounds.minY + (this.bounds.floorY - this.bounds.minY) * (0.18 + Math.random() * 0.45));

        if (explicitTargetY === undefined) {
            for (const lg of this.getActiveLedges()) {
                const nearRight = side > 0 && (lg.x + lg.w > this.bounds.minX + this.bounds.width * 0.55);
                const nearLeft = side < 0 && (lg.x < this.bounds.minX + this.bounds.width * 0.45);
                if (nearRight || nearLeft) {
                    targetY = Math.max(this.bounds.minY + 12, lg.standY - 30);
                    break;
                }
            }
        }

        this.climbTargetY = clamp(targetY, this.bounds.minY + 12, this.bounds.floorY - this._owner.petH * 0.85);
        this.stateTimeLeft = 9.0;
        this._owner.sayPhrase('climb', 1800);
        this._owner.spawnEffect('sparkle', this._owner.petW * 0.5, this._owner.petH * 0.2);
        return true;
    }

    leapFromWall() {
        const wasWidgetId = this.climbingWidget ? this.climbingWidget.id : '';
        const awayDir = -this.climbSide;
        this.facingLeft = awayDir < 0;
        this.state = 'idle';
        this.currentLedge = null;
        this.climbingWidget = null;
        this.onGround = false;

        if (this.targetLedge !== null && this.targetLedge.id !== wasWidgetId) {
            this.launchJumpOnto(this.targetLedge);
            return;
        }

        const petW = this._owner.petW;
        for (const lg of this.getActiveLedges()) {
            if (lg.id === wasWidgetId)
                continue;
            const lgCenter = lg.climbOnly ? (lg.gripX + petW * 0.5) : (lg.x + lg.w * 0.5);
            const dx = lgCenter - (this.petX + petW * 0.5);
            const sameDir = (awayDir > 0 && dx > 10) || (awayDir < 0 && dx < -10);
            if (sameDir && Math.abs(dx) < 560 && lg.standY >= this.petY - 140) {
                this.launchJumpOnto(lg);
                return;
            }
        }

        this.vx = awayDir * (220 + Math.random() * 140);
        this.vy = -300 - Math.random() * 100;
        this.isJumping = true;
        this.isClimbJump = false;
        this.stateTimeLeft = 2.0;
    }

    seekRandomWidget() {
        const ledges = this.getActiveLedges();
        if (!this._owner.effectiveJumpWidgets || ledges.length === 0)
            return false;

        const candidates = ledges.filter(lg => !this.currentLedge || lg.id !== this.currentLedge.id);
        if (candidates.length === 0)
            return false;

        const picked = candidates[Math.floor(Math.random() * candidates.length)];
        const dy = this.petY - picked.standY;

        if (this.currentLedge !== null) {
            this.currentLedge = null;
            this.onGround = false;
            this.isJumping = true;
            this.isClimbJump = false;
            this.vy = -160;
        }

        this.targetLedge = picked;
        this.climbForTarget = dy > 380 && this._owner.effectiveClimbEdges;
        this.state = 'seek_widget';
        this.stateTimeLeft = 14.0;
        this._owner.showSpeech(`heading to ${picked.name}!`, 1600);
        return true;
    }

    chooseNextBehavior(treatActive) {
        if (treatActive) {
            this.state = 'chase_treat';
            this.stateTimeLeft = 10.0;
            return;
        }
        if (this._owner.energy < 18) {
            this.state = 'sleep';
            this.targetLedge = null;
            this.vx = 0;
            this.stateTimeLeft = 14.0 + Math.random() * 10.0;
            this._owner.sayPhrase('sleep', 2000);
            return;
        }
        if (this._owner.stayPut) {
            const r = Math.random();
            this.state = r < 0.45 ? 'sit' : (r < 0.8 ? 'idle' : 'sleep');
            this.stateTimeLeft = this.state === 'sleep' ? (8.0 + Math.random() * 8.0) : (3.0 + Math.random() * 5.0);
            this.vx = 0;
            return;
        }
        if (this.currentLedge !== null && Math.random() < 0.30) {
            const hopDir = this.petX > this.bounds.minX + this.bounds.width * 0.5 ? -1 : 1;
            this.currentLedge = null;
            this.onGround = false;
            this.isJumping = true;
            this.isClimbJump = false;
            this.vx = hopDir * (160 + Math.random() * 90);
            this.vy = -220;
            this.facingLeft = hopDir < 0;
            this.state = 'idle';
            this.stateTimeLeft = 1.8;
            return;
        }
        if (this._owner.effectiveJumpWidgets && Math.random() < 0.35 && this.seekRandomWidget())
            return;

        const r = Math.random();
        if (r < 0.50) {
            this.state = 'walk';
            if (this.currentLedge !== null) {
                const lxMin = this.currentLedge.x;
                const lxMax = Math.max(lxMin, this.currentLedge.x + this.currentLedge.w - this._owner.petW);
                this.walkDir = this.petX <= lxMin + 12 ? 1 : (this.petX >= lxMax - 12 ? -1 : (Math.random() < 0.5 ? -1 : 1));
            } else {
                this.walkDir = this.petX < this.bounds.minX + 100 ? 1 : (this.petX > this.bounds.maxX - 100 ? -1 : (Math.random() < 0.5 ? -1 : 1));
            }
            this.facingLeft = this.walkDir < 0;
            this.stateTimeLeft = 2.5 + Math.random() * 4.5;
        } else if (r < 0.72) {
            this.state = 'sit';
            this.vx = 0;
            this.stateTimeLeft = 3.0 + Math.random() * 4.5;
        } else if (r < 0.88) {
            this.state = 'idle';
            this.vx = 0;
            this.stateTimeLeft = 2.5 + Math.random() * 3.5;
        } else {
            this.state = 'sleep';
            this.vx = 0;
            this.stateTimeLeft = 8.0 + Math.random() * 10.0;
            this._owner.sayPhrase('sleep', 1800);
        }
    }

    step(dt, effects) {
        const ledges = this.getActiveLedges();
        if (this.currentLedge !== null) {
            const stillThere = ledges.find(lg => lg.id === this.currentLedge.id) || null;
            if (!stillThere) {
                this.currentLedge = null;
                this.onGround = false;
            } else {
                this.currentLedge = stillThere;
                if (this.onGround)
                    this.petY = stillThere.standY;
            }
        }

        if (this.state === 'climb') {
            if (!this._owner.canClimb) {
                this.climbingWidget = null;
                this.state = 'idle';
                this.onGround = false;
                return;
            }
            if (this.climbingWidget !== null) {
                const stillWidget = ledges.find(lg => lg.id === this.climbingWidget.id && lg.climbOnly) || null;
                if (!stillWidget) {
                    this.climbingWidget = null;
                    this.state = 'idle';
                    this.onGround = false;
                    return;
                }
                this.climbingWidget = stillWidget;
                this.petX = stillWidget.gripX;
                this.facingLeft = stillWidget.gripFacingLeft;
                this.climbTargetY = stillWidget.gripTopY;
            } else {
                this.petX = this.climbSide < 0 ? this.bounds.minX : this.bounds.maxX;
                this.facingLeft = this.climbSide < 0;
            }

            if (this.petY > this.climbTargetY + 4) {
                this.petY = Math.max(this.bounds.minY, this.petY - CLIMB_SPEED * dt);
            } else {
                this.stateTimeLeft -= dt;
                if (this.stateTimeLeft <= 8.1)
                    this.leapFromWall();
            }
            return;
        }

        if (this.zoomiesLeft > 0) {
            this.zoomiesLeft = Math.max(0, this.zoomiesLeft - dt);
            if (this.onGround && Math.random() < 0.04) {
                this.currentLedge = null;
                this.vy = -260;
                this.onGround = false;
                this.isJumping = true;
                this.isClimbJump = false;
            }
        }

        if (!this.onGround) {
            this._stepAirborne(dt, ledges, effects.treatActive);
            return;
        }

        const baseSpeed = this._owner.pack.walkSpeed || 100;
        const petW = this._owner.petW;
        const petH = this._owner.petH;

        if (this.state === 'seek_widget' && this.targetLedge !== null) {
            const tg = this.targetLedge;
            if (this.climbForTarget) {
                const wantSide = (tg.x + tg.w * 0.5) >= (this.bounds.minX + this.bounds.maxX) * 0.5 ? 1 : -1;
                const dxWall = (wantSide > 0 ? this.bounds.maxX : this.bounds.minX) - this.petX;
                if (Math.abs(dxWall) <= 10) {
                    this.startWallClimb(wantSide, Math.max(this.bounds.minY + 12, tg.standY - 36));
                    return;
                }
                const dir = dxWall > 0 ? 1 : -1;
                this.facingLeft = dir < 0;
                this.petX += dir * baseSpeed * 1.35 * dt;
            } else {
                const dx = (tg.x + tg.w * 0.5) - (this.petX + petW * 0.5);
                if (Math.abs(dx) <= 280) {
                    this.launchJumpOnto(tg);
                    return;
                }
                const dir = dx > 0 ? 1 : -1;
                this.facingLeft = dir < 0;
                this.petX += dir * baseSpeed * 1.3 * dt;
            }
            this.stateTimeLeft -= dt;
            if (this.stateTimeLeft <= 0) {
                this.targetLedge = null;
                this.chooseNextBehavior(effects.treatActive);
            }
        } else if (this.state === 'chase_treat' && effects.treatActive) {
            const dx = (effects.treatX + this._owner.treatSize * 0.5) - (this.petX + petW * 0.5);
            if (Math.abs(dx) <= petW * 0.42) {
                this.vx = 0;
                this.facingLeft = dx < 0;
                this.state = 'eat';
                this.stateTimeLeft = 2.6;
                this._owner.sayPhrase('feed', 2400);
                this._owner.spawnEffect('sparkle', petW * 0.65, petH * 0.4);
            } else {
                const dir = dx > 0 ? 1 : -1;
                this.facingLeft = dir < 0;
                this.petX += dir * baseSpeed * 1.45 * dt;
            }
        } else if (this.state === 'eat') {
            this.stateTimeLeft -= dt;
            if (Math.random() < 0.05)
                this._owner.spawnEffect('sparkle', petW * (this.facingLeft ? 0.2 : 0.8), petH * 0.45);
            if (this.stateTimeLeft <= 0) {
                effects.clearTreat();
                this._owner.onFinishedEating();
                this.state = 'happy';
                this.stateTimeLeft = 1.6;
                this.vy = -210;
                this.onGround = false;
                this.isJumping = true;
                this.isClimbJump = false;
            }
        } else if (this.state === 'walk') {
            const mult = this.zoomiesLeft > 0 ? 2.15 : 1.0;
            this.petX += this.walkDir * baseSpeed * mult * dt;
            this.facingLeft = this.walkDir < 0;
            this._handleWalkEdges();
            this.stateTimeLeft -= dt;
            if (this.stateTimeLeft <= 0)
                this.chooseNextBehavior(effects.treatActive);
        } else {
            if (this.state === 'sleep' && Math.random() < 0.08)
                this._owner.spawnEffect('zzz', petW * (this.facingLeft ? 0.25 : 0.75), petH * 0.22);
            if (Math.abs(this.vx) > 6) {
                this.petX = clamp(this.petX + this.vx * dt, this.bounds.minX, this.bounds.maxX);
                this.vx *= 0.86;
            } else {
                this.vx = 0;
            }
            this.stateTimeLeft -= dt;
            if (this.stateTimeLeft <= 0)
                this.chooseNextBehavior(effects.treatActive);
        }
    }

    _stepAirborne(dt, ledges, treatActive) {
        const prevY = this.petY;
        const petW = this._owner.petW;
        const petH = this._owner.petH;

        this.vy += GRAVITY * dt;
        this.petY += this.vy * dt;
        this.petX += this.vx * dt;

        if (this.petX < this.bounds.minX) {
            this.petX = this.bounds.minX;
            if (this._owner.effectiveClimbEdges && this.petY < this.bounds.floorY - 70 && Math.abs(this.vx) < 260 && Math.random() < 0.35) {
                this.startWallClimb(-1);
                return;
            }
            this.vx = Math.abs(this.vx) * 0.55;
            this.facingLeft = false;
        } else if (this.petX > this.bounds.maxX) {
            this.petX = this.bounds.maxX;
            if (this._owner.effectiveClimbEdges && this.petY < this.bounds.floorY - 70 && Math.abs(this.vx) < 260 && Math.random() < 0.35) {
                this.startWallClimb(1);
                return;
            }
            this.vx = -Math.abs(this.vx) * 0.55;
            this.facingLeft = true;
        }

        if (this.petY < this.bounds.minY) {
            this.petY = this.bounds.minY;
            this.vy = Math.abs(this.vy) * 0.4;
        }

        if (this.vy > 0 && this._owner.effectiveJumpWidgets && !treatActive) {
            const petCenterX = this.petX + petW * 0.5;
            for (const lg of ledges) {
                if (lg.climbOnly) {
                    if (lg.id === this.lastClimbedWidgetId)
                        continue;
                    if (Math.abs(this.petX - lg.gripX) <= petW * 0.65 &&
                        this.petY >= lg.gripTopY - 8 &&
                        this.petY <= lg.gripBottomY + 24) {
                        this.startWidgetClimb(lg);
                        return;
                    }
                } else if (petCenterX >= lg.x + 8 && petCenterX <= lg.x + lg.w - 8) {
                    if (prevY <= lg.standY + 18 && this.petY >= lg.standY) {
                        this.petY = lg.standY;
                        this.vy = 0;
                        this.vx *= 0.45;
                        this.onGround = true;
                        this.isJumping = false;
                        this.isClimbJump = false;
                        this.lastClimbedWidgetId = '';
                        this.currentLedge = lg;
                        this.state = 'sit';
                        this.stateTimeLeft = 3.0 + Math.random() * 4.0;
                        this._owner.sayPhrase('ledge', 1800);
                        this._owner.spawnEffect('sparkle', petW * 0.5, petH * 0.85);
                        return;
                    }
                }
            }
        }

        if (this.petY >= this.bounds.floorY) {
            this.petY = this.bounds.floorY;
            this.currentLedge = null;
            this.lastClimbedWidgetId = '';
            if (Math.abs(this.vy) > 220) {
                this.vy = -this.vy * 0.34;
                this.vx *= 0.72;
                this.isClimbJump = false;
                this.isJumping = true;
            } else {
                this.vy = 0;
                this.onGround = true;
                this.isJumping = false;
                this.isClimbJump = false;
            }
        }
    }

    _handleWalkEdges() {
        if (this.currentLedge !== null) {
            const lxMin = Math.max(this.bounds.minX, this.currentLedge.x);
            const lxMax = Math.min(this.bounds.maxX, this.currentLedge.x + this.currentLedge.w - this._owner.petW);
            if (this.petX <= lxMin) {
                this.petX = lxMin;
                this.walkDir = 1;
                this.facingLeft = false;
            } else if (this.petX >= lxMax) {
                this.petX = lxMax;
                this.walkDir = -1;
                this.facingLeft = true;
            }
            return;
        }

        if (this.petX <= this.bounds.minX + 4) {
            this.petX = this.bounds.minX + 4;
            if (this._owner.effectiveClimbEdges && !this._owner.stayPut && Math.random() < 0.45) {
                this.startWallClimb(-1);
                return;
            }
            this.walkDir = 1;
            this.facingLeft = false;
        } else if (this.petX >= this.bounds.maxX - 4) {
            this.petX = this.bounds.maxX - 4;
            if (this._owner.effectiveClimbEdges && !this._owner.stayPut && Math.random() < 0.45) {
                this.startWallClimb(1);
                return;
            }
            this.walkDir = -1;
            this.facingLeft = true;
        }
    }

    destroy() {
        this.currentLedge = null;
        this.targetLedge = null;
        this.climbingWidget = null;
        this._cachedLedges = null;
        this.bounds = null;
        this._owner = null;
    }
}
