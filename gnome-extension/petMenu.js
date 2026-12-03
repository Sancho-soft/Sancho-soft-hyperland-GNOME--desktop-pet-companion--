import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {MAX_PETS} from './petData.js';

export class PetMenu {
    constructor(companion, manager, sourceActor) {
        this._companion = companion;
        this._manager = manager;

        this._menu = new PopupMenu.PopupMenu(sourceActor, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(this._menu.actor);
        this._menu.actor.hide();
        this._menuManager = new PopupMenu.PopupMenuManager(sourceActor);
        this._menuManager.addMenu(this._menu);
    }

    get isOpen() {
        return Boolean(this._menu && this._menu.isOpen);
    }

    close(animate = true) {
        if (this._menu && this._menu.isOpen)
            this._menu.close(animate);
    }

    toggle() {
        if (!this._menu)
            return;
        if (this._menu.isOpen) {
            this._menu.close(true);
        } else {
            this._rebuild();
            this._menu.open(true);
        }
    }

    _rebuild() {
        const c = this._companion;
        this._menu.removeAll();

        this._menu.addMenuItem(new PopupMenu.PopupMenuItem(
            `${c.displayName} (${c.breed.name})`,
            {reactive: false}
        ));
        this._menu.addMenuItem(new PopupMenu.PopupMenuItem(
            `Hunger ${Math.round(c.hunger)}%  |  Happy ${Math.round(c.happiness)}%  |  Energy ${Math.round(c.energy)}%`,
            {reactive: false}
        ));
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._menu.addAction('Headpats', () => c.giveHeadpats());
        this._menu.addAction('Feed Treat', () => c.dropTreat());
        this._menu.addAction(c.isSleeping ? 'Wake Up' : 'Nap', () => c.toggleSleep());
        this._menu.addAction('Zoomies', () => c.startZoomies());
        if (c.canClimb)
            this._menu.addAction('Jump to Window / Climb', () => c.startClimbOrJump());

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const breeds = Array.isArray(c.pack.breeds) ? c.pack.breeds : [];
        if (breeds.length > 1) {
            const breedSub = new PopupMenu.PopupSubMenuMenuItem('Breed / Coat Color');
            for (const b of breeds) {
                const item = new PopupMenu.PopupMenuItem(b.name);
                item.setOrnament(b.id === c.breed.id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
                item.connect('activate', () => c.selectBreed(b));
                breedSub.menu.addMenuItem(item);
            }
            this._menu.addMenuItem(breedSub);
        }

        const speciesSub = new PopupMenu.PopupSubMenuMenuItem('Switch / Add Companion');
        for (const p of this._manager.packs) {
            const activeElsewhere = p.id !== c.packId && this._manager.hasPack(p.id);
            const switchItem = new PopupMenu.PopupMenuItem(
                activeElsewhere ? `${p.species} (Already on desktop)` : `Switch to ${p.species}`
            );
            switchItem.setOrnament(p.id === c.packId ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
            switchItem.sensitive = !activeElsewhere && p.id !== c.packId;
            switchItem.connect('activate', () => c.switchSpecies(p.id));
            speciesSub.menu.addMenuItem(switchItem);

            if (!this._manager.hasPack(p.id) && this._manager.petCount < MAX_PETS) {
                const addItem = new PopupMenu.PopupMenuItem(`+ Add ${p.species} Companion`);
                addItem.connect('activate', () => this._manager.spawnCompanion(p.id));
                speciesSub.menu.addMenuItem(addItem);
            }
        }
        this._menu.addMenuItem(speciesSub);

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const layerSwitch = new PopupMenu.PopupSwitchMenuItem('Above Open Windows', c.alwaysOnTop);
        layerSwitch.connect('toggled', (_item, state) => {
            c.applyConfig({alwaysOnTop: state});
            c.showSpeech(state ? 'above windows!' : 'chilling on desktop~', 1800);
            this._manager.scheduleSave();
        });
        this._menu.addMenuItem(layerSwitch);

        const roamSwitch = new PopupMenu.PopupSwitchMenuItem('Roam Freely', !c.stayPut);
        roamSwitch.connect('toggled', (_item, state) => {
            c.applyConfig({stayPut: !state});
            this._manager.scheduleSave();
        });
        this._menu.addMenuItem(roamSwitch);

        if (c.canClimb) {
            const climbSwitch = new PopupMenu.PopupSwitchMenuItem('Climb Screen Edges', c.climbEdges);
            climbSwitch.connect('toggled', (_item, state) => {
                c.applyConfig({climbEdges: state});
                this._manager.scheduleSave();
            });
            this._menu.addMenuItem(climbSwitch);

            const jumpSwitch = new PopupMenu.PopupSwitchMenuItem('Jump onto Windows (Above Apps)', c.jumpWidgets);
            jumpSwitch.connect('toggled', (_item, state) => {
                c.applyConfig({jumpWidgets: state});
                this._manager.scheduleSave();
            });
            this._menu.addMenuItem(jumpSwitch);
        }

        const sizeSub = new PopupMenu.PopupSubMenuMenuItem(`Size (${c.spriteScale}x)`);
        for (const sc of [2, 3, 4, 5]) {
            const scItem = new PopupMenu.PopupMenuItem(`${sc}x (${32 * sc}px)`);
            scItem.setOrnament(Math.abs(c.spriteScale - sc) < 0.1 ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
            scItem.connect('activate', () => {
                c.applyConfig({spriteScale: sc});
                this._manager.scheduleSave();
            });
            sizeSub.menu.addMenuItem(scItem);
        }
        this._menu.addMenuItem(sizeSub);

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._menu.addAction('Preferences...', () => this._manager.openPreferences());
        if (this._manager.petCount > 1)
            this._menu.addAction('Send Home', () => this._manager.dismissCompanion(c.index));
    }

    destroy() {
        if (this._menuManager && this._menu)
            this._menuManager.removeMenu(this._menu);
        if (this._menu) {
            this._menu.close(false);
            this._menu.destroy();
            this._menu = null;
        }
        this._menuManager = null;
        this._companion = null;
        this._manager = null;
    }
}
