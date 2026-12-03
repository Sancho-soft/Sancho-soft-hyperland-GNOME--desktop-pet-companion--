import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';

const GRAVITY = 1480.0;
const MAX_PARTICLES = 12;

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

export class PetEffects {
    constructor(extensionPath, attachActor, detachActor) {
        this._extensionPath = extensionPath;
        this._attachActor = attachActor;
        this._detachActor = detachActor;
        this._particles = [];
        this._speechTimeoutId = 0;

        this.treatActive = false;
        this.treatX = 0;
        this.treatY = 0;
        this.treatVx = 0;
        this.treatVy = 0;
        this._treatSize = 36;

        this.treatActor = new St.Icon({
            reactive: false,
            visible: false,
            icon_size: this._treatSize,
        });
        this.speechLabel = new St.Label({
            style_class: 'desktop-pet-companion-speech-bubble',
            reactive: false,
            visible: false,
        });

        this._attachActor(this.treatActor);
        this._attachActor(this.speechLabel);
    }

    get hasActiveParticles() {
        return this._particles.length > 0;
    }

    setTreatAsset(treatPath, treatSize, accentColor) {
        this._treatSize = treatSize;
        this.treatActor.set_icon_size(treatSize);
        this.treatActor.set_size(treatSize, treatSize);
        if (treatPath)
            this.treatActor.gicon = Gio.FileIcon.new(Gio.File.new_for_path(treatPath));
        if (accentColor)
            this.speechLabel.set_style(`border-color: ${accentColor};`);
    }

    reattachAll() {
        this._attachActor(this.treatActor);
        for (const p of this._particles)
            this._attachActor(p.actor);
        this._attachActor(this.speechLabel);
    }

    showSpeech(text, petX, petY, petW, bounds, durationMs = 2200) {
        this.speechLabel.set_text(text);
        this.speechLabel.visible = true;
        this.syncPositions(petX, petY, petW, bounds);

        if (this._speechTimeoutId) {
            GLib.Source.remove(this._speechTimeoutId);
            this._speechTimeoutId = 0;
        }
        this._speechTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, durationMs, () => {
            this._speechTimeoutId = 0;
            if (this.speechLabel)
                this.speechLabel.visible = false;
            return GLib.SOURCE_REMOVE;
        });
        GLib.Source.set_name_by_id(this._speechTimeoutId, '[desktop-pet-companion] speech');
    }

    spawnParticle(kind, x, y, spriteScale) {
        if (this._particles.length >= MAX_PARTICLES) {
            const oldest = this._particles.shift();
            this._detachActor(oldest.actor);
            oldest.actor.destroy();
        }

        const size = Math.round(16 * Math.max(1.5, spriteScale * 0.65));
        const iconPath = GLib.build_filenamev([this._extensionPath, 'assets', `${kind}.png`]);
        const actor = new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(iconPath)),
            icon_size: size,
            width: size,
            height: size,
            reactive: false,
        });

        const baseX = x - size * 0.5;
        const py = y - size * 0.5;
        actor.set_position(Math.round(baseX), Math.round(py));
        this._attachActor(actor);

        this._particles.push({
            actor,
            baseX,
            py,
            age: 0,
            maxAge: kind === 'zzz' ? 1.8 : 1.15,
            speedY: kind === 'zzz' ? 32 : (48 + Math.random() * 24),
            phase: Math.random() * 6.28,
        });
    }

    dropTreat(petX, petY, petW, facingLeft, bounds) {
        const dir = facingLeft ? -1 : 1;
        const dist = 110 + Math.random() * 70;
        let tx = petX + petW * 0.5 + dir * dist;
        if (tx < bounds.minX + 40 || tx > bounds.maxX - 40)
            tx = petX + petW * 0.5 - dir * dist;

        this.treatX = clamp(tx, bounds.minX + 24, bounds.maxX + petW - this._treatSize - 24);
        this.treatY = Math.max(bounds.minY + 40, petY - 110);
        this.treatVx = dir * 35;
        this.treatVy = -90;
        this.treatActive = true;
        this.treatActor.visible = true;
        this.treatActor.set_position(Math.round(this.treatX), Math.round(this.treatY));
    }

    clearTreat() {
        this.treatActive = false;
        this.treatActor.visible = false;
    }

    step(dt, petW, bounds) {
        for (let i = this._particles.length - 1; i >= 0; i--) {
            const p = this._particles[i];
            p.age += dt;
            if (p.age >= p.maxAge) {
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

        if (this.treatActive) {
            const treatFloor = Math.max(
                bounds.minY,
                bounds.floorY + bounds.petH - this._treatSize - 4
            );
            this.treatVy += GRAVITY * 0.85 * dt;
            this.treatX += this.treatVx * dt;
            this.treatY += this.treatVy * dt;

            if (this.treatX < bounds.minX + 12) {
                this.treatX = bounds.minX + 12;
                this.treatVx = Math.abs(this.treatVx) * 0.5;
            } else if (this.treatX > bounds.maxX + petW - this._treatSize - 12) {
                this.treatX = bounds.maxX + petW - this._treatSize - 12;
                this.treatVx = -Math.abs(this.treatVx) * 0.5;
            }

            if (this.treatY >= treatFloor) {
                this.treatY = treatFloor;
                if (Math.abs(this.treatVy) > 90) {
                    this.treatVy = -this.treatVy * 0.35;
                    this.treatVx *= 0.7;
                } else {
                    this.treatVy = 0;
                    this.treatVx *= 0.8;
                }
            }
        }
    }

    syncPositions(petX, petY, petW, bounds) {
        if (this.treatActive)
            this.treatActor.set_position(Math.round(this.treatX), Math.round(this.treatY));
        if (this.speechLabel.visible) {
            const bw = this.speechLabel.width || 90;
            const bh = this.speechLabel.height || 26;
            const bx = clamp(
                petX + petW * 0.5 - bw * 0.5,
                bounds.minX + 8,
                bounds.minX + bounds.width - bw - 10
            );
            const by = Math.max(bounds.minY + 8, petY - bh - 8);
            this.speechLabel.set_position(Math.round(bx), Math.round(by));
        }
    }

    destroy() {
        if (this._speechTimeoutId) {
            GLib.Source.remove(this._speechTimeoutId);
            this._speechTimeoutId = 0;
        }
        if (this._particles) {
            for (const p of this._particles) {
                this._detachActor(p.actor);
                p.actor.destroy();
            }
            this._particles = null;
        }
        if (this.treatActor) {
            this._detachActor(this.treatActor);
            this.treatActor.destroy();
            this.treatActor = null;
        }
        if (this.speechLabel) {
            this._detachActor(this.speechLabel);
            this.speechLabel.destroy();
            this.speechLabel = null;
        }
        this._attachActor = null;
        this._detachActor = null;
    }
}
