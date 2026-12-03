import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import Cogl from 'gi://Cogl';
import Graphene from 'gi://Graphene';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

export class SpriteView {
    constructor(frameWidth = 32, frameHeight = 32, scale = 3) {
        this._frameW = frameWidth;
        this._frameH = frameHeight;
        this._scale = scale;
        this._currentFrame = 0;
        this._currentRow = 0;
        this._facingLeft = false;
        this._rawPixbuf = null;
        this._cancellable = null;

        this.actor = new St.Widget({
            reactive: true,
            track_hover: true,
            clip_to_allocation: true,
        });
        this._flipActor = new Clutter.Actor({
            pivot_point: new Graphene.Point({x: 0.5, y: 0.5}),
        });
        this._sheetActor = new Clutter.Actor();
        this._flipActor.add_child(this._sheetActor);
        this.actor.add_child(this._flipActor);
        this._applyGeometry();
    }

    get petW() {
        return Math.round(this._frameW * this._scale);
    }

    get petH() {
        return Math.round(this._frameH * this._scale);
    }

    setGeometry(frameWidth, frameHeight, scale) {
        const changedScale = Math.abs(this._scale - scale) > 0.05;
        this._frameW = frameWidth;
        this._frameH = frameHeight;
        this._scale = scale;
        this._applyGeometry();
        if (changedScale && this._rawPixbuf)
            this._rebuildTexture();
        this._updateTransform();
    }

    setFrame(frame, row, facingLeft) {
        this._currentFrame = frame;
        this._currentRow = row;
        this._facingLeft = facingLeft;
        this._updateTransform();
    }

    _applyGeometry() {
        const w = this.petW;
        const h = this.petH;
        this.actor.set_size(w, h);
        this._flipActor.set_size(w, h);
    }

    _updateTransform() {
        this._flipActor.scale_x = this._facingLeft ? -1 : 1;
        this._sheetActor.set_position(
            -Math.round(this._currentFrame * this.petW),
            -Math.round(this._currentRow * this.petH)
        );
    }

    loadSprite(path) {
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (!path)
            return;

        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        const file = Gio.File.new_for_path(path);

        file.read_async(GLib.PRIORITY_DEFAULT, cancellable, (src, res) => {
            let stream;
            try {
                stream = src.read_finish(res);
            } catch (e) {
                if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    console.error(`Desktop Pet Companion: failed opening ${path}: ${e.message}`);
                return;
            }

            GdkPixbuf.Pixbuf.new_from_stream_async(stream, cancellable, (_obj, pixRes) => {
                let pixbuf = null;
                try {
                    pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(pixRes);
                } catch (e) {
                    if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        console.error(`Desktop Pet Companion: failed decoding ${path}: ${e.message}`);
                }
                stream.close_async(GLib.PRIORITY_DEFAULT, null, null);

                if (cancellable.is_cancelled() || !pixbuf)
                    return;

                this._rawPixbuf = pixbuf;
                this._rebuildTexture();
                this._updateTransform();
            });
        });
    }

    _rebuildTexture() {
        if (!this._rawPixbuf || !this._sheetActor)
            return;
        const sw = Math.max(1, Math.round(this._rawPixbuf.get_width() * this._scale));
        const sh = Math.max(1, Math.round(this._rawPixbuf.get_height() * this._scale));
        const scaled = this._rawPixbuf.scale_simple(sw, sh, GdkPixbuf.InterpType.NEAREST);
        if (!scaled)
            return;

        const bytes = scaled.read_pixel_bytes();
        const format = scaled.get_has_alpha()
            ? Cogl.PixelFormat.RGBA_8888
            : Cogl.PixelFormat.RGB_888;
        const content = St.ImageContent.new_with_preferred_size(sw, sh);

        if (content.set_bytes.length === 6) {
            const coglContext = global.stage.context.get_backend().get_cogl_context();
            content.set_bytes(coglContext, bytes, format, sw, sh, scaled.get_rowstride());
        } else {
            content.set_bytes(bytes, format, sw, sh, scaled.get_rowstride());
        }

        this._sheetActor.set_content(content);
        this._sheetActor.set_size(sw, sh);
    }

    destroy() {
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this.actor) {
            this.actor.destroy();
            this.actor = null;
        }
        this._flipActor = null;
        this._sheetActor = null;
        this._rawPixbuf = null;
    }
}
