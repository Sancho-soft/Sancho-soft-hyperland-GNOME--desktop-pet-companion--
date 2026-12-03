import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {
    MAX_PETS,
    discoverPacks,
    makeDefaultPet,
    parsePetsConfig,
    serializePetsConfig,
} from './petData.js';
import {PetCompanion} from './petCompanion.js';

const FAST_TICK_MS = 33;
const IDLE_TICK_MS = 200;

export default class DesktopPetExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._packs = discoverPacks(this.path);
        this._pets = [];
        this._indicator = null;
        this._tickTimeoutId = 0;
        this._tickFast = true;
        this._statTimeoutId = 0;
        this._statTicks = 0;
        this._statsDirty = false;
        this._saveTimeoutId = 0;
        this._lastSavedJson = '';

        const configs = parsePetsConfig(this._settings.get_string('pets-json'));
        this._syncPetsFromConfigs(configs);
        this._syncIndicator();

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => {
            for (const pet of this._pets)
                pet.onMonitorsChanged();
        });

        this._petsChangedId = this._settings.connect('changed::pets-json', () => {
            const raw = this._settings.get_string('pets-json');
            if (raw === this._lastSavedJson)
                return;
            this._syncPetsFromConfigs(parsePetsConfig(raw));
            this._rebuildIndicatorMenu();
        });

        this._indicatorChangedId = this._settings.connect('changed::show-panel-indicator', () => {
            this._syncIndicator();
        });

        this._actionChangedId = this._settings.connect('changed::pending-action', () => {
            this._consumePendingAction();
        });

        this._scheduleTick(true);

        if (this._statTimeoutId) {
            GLib.Source.remove(this._statTimeoutId);
            this._statTimeoutId = 0;
        }
        this._statTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 12, () => {
            for (const pet of this._pets)
                pet.tickCareStats();
            this._statsDirty = true;
            this._statTicks += 1;
            if (this._statTicks % 25 === 0)
                this.scheduleSave();
            return GLib.SOURCE_CONTINUE;
        });
        GLib.Source.set_name_by_id(this._statTimeoutId, '[desktop-pet-companion] care-stats');
    }

    disable() {
        if (this._tickTimeoutId) {
            GLib.Source.remove(this._tickTimeoutId);
            this._tickTimeoutId = 0;
        }
        if (this._statTimeoutId) {
            GLib.Source.remove(this._statTimeoutId);
            this._statTimeoutId = 0;
        }
        if (this._saveTimeoutId) {
            GLib.Source.remove(this._saveTimeoutId);
            this._saveTimeoutId = 0;
            this._statsDirty = true;
        }

        if (this._statsDirty && this._settings && this._pets && this._pets.length > 0) {
            const payload = serializePetsConfig(this._pets.map(p => p.snapshot()));
            this._lastSavedJson = payload;
            this._settings.set_string('pets-json', payload);
            this._statsDirty = false;
        }

        if (this._monitorsChangedId) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = 0;
        }
        if (this._petsChangedId && this._settings) {
            this._settings.disconnect(this._petsChangedId);
            this._petsChangedId = 0;
        }
        if (this._indicatorChangedId && this._settings) {
            this._settings.disconnect(this._indicatorChangedId);
            this._indicatorChangedId = 0;
        }
        if (this._actionChangedId && this._settings) {
            this._settings.disconnect(this._actionChangedId);
            this._actionChangedId = 0;
        }

        if (this._pets) {
            for (const pet of this._pets)
                pet.destroy();
            this._pets = null;
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        this._packs = null;
        this._settings = null;
        this._lastSavedJson = null;
    }

    get extensionPath() {
        return this.path;
    }

    get packs() {
        return this._packs || [];
    }

    get petCount() {
        return this._pets ? this._pets.length : 0;
    }

    getPack(packId) {
        for (const p of this.packs) {
            if (p.id === packId)
                return p;
        }
        return this.packs[0];
    }

    hasPack(packId) {
        return this._pets ? this._pets.some(p => p.packId === packId) : false;
    }

    wakeFastTick() {
        if (!this._tickFast && this._pets)
            this._scheduleTick(true);
    }

    _scheduleTick(fast) {
        this._tickFast = fast;
        const intervalMs = fast ? FAST_TICK_MS : IDLE_TICK_MS;
        const dt = intervalMs / 1000.0;

        if (this._tickTimeoutId) {
            GLib.Source.remove(this._tickTimeoutId);
            this._tickTimeoutId = 0;
        }
        this._tickTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, intervalMs, () => {
            for (const pet of this._pets)
                pet.step(dt);

            const needFast = this._pets.some(pet => pet.isActivelyMoving());
            if (needFast !== this._tickFast) {
                this._scheduleTick(needFast);
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
        GLib.Source.set_name_by_id(
            this._tickTimeoutId,
            fast ? '[desktop-pet-companion] physics-fast' : '[desktop-pet-companion] physics-idle'
        );
    }

    _syncPetsFromConfigs(configs) {
        for (let i = 0; i < configs.length; i++) {
            if (i < this._pets.length)
                this._pets[i].applyConfig(configs[i]);
            else
                this._pets.push(new PetCompanion(this, i, configs[i]));
        }
        while (this._pets.length > configs.length) {
            const extra = this._pets.pop();
            extra.destroy();
        }
        this.wakeFastTick();
    }

    spawnCompanion(packId) {
        if (this._pets.length >= MAX_PETS || this.hasPack(packId))
            return;
        const cfg = makeDefaultPet(packId);
        this._pets.push(new PetCompanion(this, this._pets.length, cfg));
        this.wakeFastTick();
        this.scheduleSave();
        this._rebuildIndicatorMenu();
    }

    dismissCompanion(index) {
        if (this._pets.length <= 1 || index < 0 || index >= this._pets.length)
            return;
        const [removed] = this._pets.splice(index, 1);
        removed.destroy();
        for (let i = 0; i < this._pets.length; i++)
            this._pets[i].index = i;
        this.scheduleSave();
        this._rebuildIndicatorMenu();
    }

    scheduleSave() {
        if (!this._settings)
            return;
        if (this._saveTimeoutId) {
            GLib.Source.remove(this._saveTimeoutId);
            this._saveTimeoutId = 0;
        }
        this._saveTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
            this._saveTimeoutId = 0;
            if (this._settings && this._pets && this._pets.length > 0) {
                const payload = serializePetsConfig(this._pets.map(p => p.snapshot()));
                this._lastSavedJson = payload;
                this._settings.set_string('pets-json', payload);
                this._statsDirty = false;
            }
            return GLib.SOURCE_REMOVE;
        });
        GLib.Source.set_name_by_id(this._saveTimeoutId, '[desktop-pet-companion] save-debounce');
    }

    _consumePendingAction() {
        if (!this._settings)
            return;
        const raw = this._settings.get_string('pending-action');
        if (!raw)
            return;
        this._settings.set_string('pending-action', '');

        try {
            const cmd = JSON.parse(raw);
            if (!cmd || !cmd.action)
                return;
            const idx = cmd.petIndex !== undefined ? Number(cmd.petIndex) : -1;
            for (let i = 0; i < this._pets.length; i++) {
                if (idx < 0 || i === idx)
                    this._pets[i].handleAction(cmd.action);
            }
        } catch (e) {
            console.error(`Desktop Pet Companion: invalid pending-action: ${e.message}`);
        }
    }

    _syncIndicator() {
        const show = this._settings.get_boolean('show-panel-indicator');
        if (show && !this._indicator) {
            this._indicator = new PanelMenu.Button(0.0, this.metadata.name, false);
            const iconPath = GLib.build_filenamev([this.path, 'icon.png']);
            this._indicator.add_child(new St.Icon({
                style_class: 'system-status-icon',
                gicon: Gio.FileIcon.new(Gio.File.new_for_path(iconPath)),
            }));
            Main.panel.addToStatusArea(this.uuid, this._indicator);
            this._rebuildIndicatorMenu();
        } else if (!show && this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
    }

    _rebuildIndicatorMenu() {
        if (!this._indicator)
            return;
        this._indicator.menu.removeAll();

        this._indicator.menu.addAction('Headpats All', () => {
            for (const pet of this._pets)
                pet.giveHeadpats();
        });
        this._indicator.menu.addAction('Drop Treats', () => {
            for (const pet of this._pets)
                pet.dropTreat();
        });
        this._indicator.menu.addAction('Zoomies!', () => {
            for (const pet of this._pets)
                pet.startZoomies();
        });
        this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._indicator.menu.addAction('Preferences...', () => this.openPreferences());
    }
}
