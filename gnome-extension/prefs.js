import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';
import Cairo from 'cairo';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    MAX_PETS,
    discoverPacks,
    makeDefaultPet,
    parsePetsConfig,
    serializePetsConfig,
} from './petData.js';

const SIZE_SCALES = [2, 3, 4, 5];

function loadPngSurface(path) {
    if (!path)
        return null;
    try {
        return Cairo.ImageSurface.createFromPNG(path);
    } catch (e) {
        console.error(`Desktop Pet Companion: failed loading preview PNG ${path}: ${e.message}`);
        return null;
    }
}

export default class DesktopPetPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const packs = discoverPacks(this.path);
        let pets = parsePetsConfig(settings.get_string('pets-json'));
        let selectedIndex = 0;
        let previewAnim = 'idle';
        let previewFrame = 0;
        let previewSurface = null;
        let previewTimerId = 0;
        let syncingUi = false;

        const getPack = packId => packs.find(p => p.id === packId) || packs[0] || {
            id: 'cat',
            name: 'Mochi',
            species: 'Cat',
            frameWidth: 32,
            frameHeight: 32,
            canClimb: true,
            defaultBreed: 'ginger',
            breeds: [],
            animations: {
                idle: {row: 0, frames: 4, fps: 4},
                walk: {row: 1, frames: 4, fps: 8},
                sit: {row: 2, frames: 4, fps: 3},
                sleep: {row: 3, frames: 4, fps: 2},
                happy: {row: 4, frames: 4, fps: 8},
                eat: {row: 5, frames: 4, fps: 6},
                drag: {row: 6, frames: 4, fps: 8},
                climb: {row: 7, frames: 4, fps: 7},
                jump: {row: 8, frames: 4, fps: 8},
                fall: {row: 9, frames: 4, fps: 8},
            },
        };

        const getBreed = (pack, breedId) => {
            const breeds = Array.isArray(pack.breeds) ? pack.breeds : [];
            const want = breedId || pack.defaultBreed || '';
            return breeds.find(b => b.id === want) || breeds[0] || {
                id: 'default',
                name: 'Classic',
                spritePath: pack.spritePath,
            };
        };

        const getCanClimb = pack => (
            pack.canClimb !== undefined ? Boolean(pack.canClimb) : pack.id !== 'dog'
        );

        const getAnimOrder = pack => {
            const canClimb = getCanClimb(pack);
            const order = canClimb
                ? ['idle', 'walk', 'sit', 'sleep', 'happy', 'eat', 'jump', 'fall', 'climb', 'drag']
                : ['idle', 'walk', 'sit', 'sleep', 'happy', 'eat', 'jump', 'fall', 'drag'];
            const anims = pack.animations || {};
            return order.filter(name => anims[name] !== undefined || name === 'idle');
        };

        const savePets = () => {
            settings.set_string('pets-json', serializePetsConfig(pets));
        };

        const triggerAction = action => {
            settings.set_string('pending-action', JSON.stringify({
                action,
                petIndex: selectedIndex,
                ts: Date.now(),
            }));
        };

        const page = new Adw.PreferencesPage({
            title: 'Desktop Pet',
            icon_name: 'applications-games-symbolic',
        });
        window.add(page);

        // 1. Live Sprite Preview
        const previewGroup = new Adw.PreferencesGroup({
            title: 'Live Sprite Preview',
            description: 'Preview animations and appearance for the selected companion.',
        });
        page.add(previewGroup);

        const previewBox = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            halign: Gtk.Align.CENTER,
            margin_top: 8,
            margin_bottom: 8,
        });
        const drawingArea = new Gtk.DrawingArea({
            content_width: 96,
            content_height: 96,
            halign: Gtk.Align.CENTER,
            valign: Gtk.Align.CENTER,
        });
        previewBox.append(drawingArea);
        previewGroup.add(previewBox);

        const animRow = new Adw.ComboRow({
            title: 'Preview Animation',
        });
        previewGroup.add(animRow);

        drawingArea.set_draw_func((_area, cr, width, height) => {
            if (!previewSurface)
                return;
            const currentPet = pets[selectedIndex] || makeDefaultPet('cat');
            const pack = getPack(currentPet.packId);
            const fw = pack.frameWidth || 32;
            const fh = pack.frameHeight || 32;
            const anims = pack.animations || {};
            const spec = anims[previewAnim] || anims.idle || {row: 0, frames: 4, fps: 4};
            const row = spec.row !== undefined ? spec.row : 0;
            const scale = Math.min(width / fw, height / fh);

            cr.save();
            cr.scale(scale, scale);
            cr.setSourceSurface(previewSurface, -previewFrame * fw, -row * fh);
            cr.getSource().setFilter(Cairo.Filter.NEAREST);
            cr.rectangle(0, 0, fw, fh);
            cr.fill();
            cr.restore();
        });

        const restartPreviewTimer = () => {
            const currentPet = pets[selectedIndex] || makeDefaultPet('cat');
            const pack = getPack(currentPet.packId);
            const anims = pack.animations || {};
            const spec = anims[previewAnim] || anims.idle || {row: 0, frames: 4, fps: 4};
            const fps = Math.max(1, Number(spec.fps || 4));
            const frames = Math.max(1, Number(spec.frames || 4));
            const intervalMs = Math.max(50, Math.round(1000 / fps));

            if (previewTimerId) {
                GLib.Source.remove(previewTimerId);
                previewTimerId = 0;
            }
            previewTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, intervalMs, () => {
                previewFrame = (previewFrame + 1) % frames;
                drawingArea.queue_draw();
                return GLib.SOURCE_CONTINUE;
            });
            GLib.Source.set_name_by_id(previewTimerId, '[desktop-pet-companion] prefs-preview');
        };

        // 2. Companion & Breed Group
        const companionGroup = new Adw.PreferencesGroup({
            title: 'Companion & Breed',
            description: 'Customize species, coat color, custom name, and active desktop pets.',
        });
        page.add(companionGroup);

        const activePetRow = new Adw.ComboRow({
            title: 'Editing Companion',
        });
        companionGroup.add(activePetRow);

        const speciesRow = new Adw.ComboRow({
            title: 'Species',
        });
        speciesRow.model = Gtk.StringList.new(packs.map(p => p.species || p.name));
        companionGroup.add(speciesRow);

        const breedRow = new Adw.ComboRow({
            title: 'Breed / Coat Color',
        });
        companionGroup.add(breedRow);

        const nameRow = new Adw.EntryRow({
            title: 'Custom Name',
            show_apply_button: true,
        });
        companionGroup.add(nameRow);

        const manageCompanionsRow = new Adw.ActionRow({
            title: 'Multiple Companions',
            subtitle: 'Up to 1 companion per species on your desktop.',
        });
        const addDogOrCatBtn = new Gtk.Button({
            label: '+ Add Companion',
            valign: Gtk.Align.CENTER,
        });
        const removeBtn = new Gtk.Button({
            label: 'Remove',
            valign: Gtk.Align.CENTER,
        });
        removeBtn.add_css_class('destructive-action');
        manageCompanionsRow.add_suffix(addDogOrCatBtn);
        manageCompanionsRow.add_suffix(removeBtn);
        companionGroup.add(manageCompanionsRow);

        // 3. Desktop Layer & Behavior Group
        const behaviorGroup = new Adw.PreferencesGroup({
            title: 'Desktop Layer & Behavior',
        });
        page.add(behaviorGroup);

        const desktopOnlyRow = new Adw.SwitchRow({
            title: 'Stay on Desktop Only (Behind Open Apps)',
            subtitle: 'Keeps your pet on the desktop wallpaper layer behind open windows.',
        });
        behaviorGroup.add(desktopOnlyRow);

        const roamRow = new Adw.SwitchRow({
            title: 'Roam Freely Around Desktop',
            subtitle: 'Turn off to keep your pet sitting peacefully in one spot.',
        });
        behaviorGroup.add(roamRow);

        const jumpWindowsRow = new Adw.SwitchRow({
            title: 'Jump & Perch on Open Windows (Above Apps)',
            subtitle: 'Lets your cat leap onto top window borders when Above Apps mode is enabled.',
        });
        behaviorGroup.add(jumpWindowsRow);

        const climbEdgesRow = new Adw.SwitchRow({
            title: 'Climb Screen Edges',
            subtitle: 'Lets your cat climb paw-over-paw up the left and right edges of your screen.',
        });
        behaviorGroup.add(climbEdgesRow);

        const sizeRow = new Adw.ComboRow({
            title: 'Sprite Size',
        });
        sizeRow.model = Gtk.StringList.new(SIZE_SCALES.map(s => `${s}x (${32 * s}px)`));
        behaviorGroup.add(sizeRow);

        const indicatorRow = new Adw.SwitchRow({
            title: 'Show Top Bar Indicator',
            subtitle: 'Quick care menu icon in the GNOME top panel.',
        });
        settings.bind('show-panel-indicator', indicatorRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(indicatorRow);

        // 4. Live Care & Play Actions Group
        const actionsGroup = new Adw.PreferencesGroup({
            title: 'Live Care & Play Actions',
            description: 'Trigger interactions on the selected desktop pet immediately.',
        });
        page.add(actionsGroup);

        const actionsBox = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            spacing: 8,
            halign: Gtk.Align.CENTER,
            margin_top: 6,
            margin_bottom: 6,
        });
        const petBtn = new Gtk.Button({label: 'Headpats'});
        const feedBtn = new Gtk.Button({label: 'Drop Treat'});
        const sleepBtn = new Gtk.Button({label: 'Nap / Wake'});
        const zoomiesBtn = new Gtk.Button({label: 'Zoomies'});
        const climbBtn = new Gtk.Button({label: 'Jump / Climb'});
        climbBtn.add_css_class('suggested-action');

        actionsBox.append(petBtn);
        actionsBox.append(feedBtn);
        actionsBox.append(sleepBtn);
        actionsBox.append(zoomiesBtn);
        actionsBox.append(climbBtn);
        actionsGroup.add(actionsBox);

        const refreshUi = () => {
            syncingUi = true;
            selectedIndex = Math.max(0, Math.min(pets.length - 1, selectedIndex));
            const pet = pets[selectedIndex];
            const pack = getPack(pet.packId);
            const breed = getBreed(pack, pet.breedId);
            const canClimb = getCanClimb(pack);

            // Active companion selector
            const slotLabels = pets.map(p => {
                const pk = getPack(p.packId);
                const custom = (p.customName || '').trim();
                return custom.length > 0 ? `${custom} (${pk.species})` : `${pk.name} (${pk.species})`;
            });
            activePetRow.model = Gtk.StringList.new(slotLabels);
            activePetRow.selected = selectedIndex;
            activePetRow.visible = pets.length > 1;

            // Species selector
            const speciesIdx = Math.max(0, packs.findIndex(p => p.id === pack.id));
            speciesRow.selected = speciesIdx;

            // Breed selector
            const breeds = Array.isArray(pack.breeds) ? pack.breeds : [];
            breedRow.model = Gtk.StringList.new(breeds.map(b => b.name));
            const breedIdx = Math.max(0, breeds.findIndex(b => b.id === breed.id));
            breedRow.selected = breedIdx;
            breedRow.visible = breeds.length > 1;

            // Name
            if (nameRow.text !== (pet.customName || ''))
                nameRow.text = pet.customName || '';

            // Add / Remove companion buttons
            const nextAvailablePack = packs.find(p => !pets.some(existing => existing.packId === p.id));
            addDogOrCatBtn.visible = Boolean(nextAvailablePack) && pets.length < MAX_PETS;
            if (nextAvailablePack)
                addDogOrCatBtn.label = `+ Add ${nextAvailablePack.species}`;
            removeBtn.visible = pets.length > 1;

            // Toggles & size
            desktopOnlyRow.active = !pet.alwaysOnTop;
            roamRow.active = !pet.stayPut;
            jumpWindowsRow.active = pet.jumpWidgets !== false;
            jumpWindowsRow.visible = canClimb;
            climbEdgesRow.active = pet.climbEdges !== false;
            climbEdgesRow.visible = canClimb;
            climbBtn.visible = canClimb;

            const scaleIdx = Math.max(0, SIZE_SCALES.indexOf(Math.round(pet.spriteScale || 3)));
            sizeRow.selected = scaleIdx;

            // Preview animation options
            const animList = getAnimOrder(pack);
            if (!animList.includes(previewAnim))
                previewAnim = 'idle';
            animRow.model = Gtk.StringList.new(animList);
            animRow.selected = Math.max(0, animList.indexOf(previewAnim));

            previewSurface = loadPngSurface(breed.spritePath || pack.spritePath);
            previewFrame = 0;
            drawingArea.queue_draw();
            restartPreviewTimer();
            syncingUi = false;
        };

        activePetRow.connect('notify::selected', () => {
            if (syncingUi)
                return;
            selectedIndex = activePetRow.selected;
            refreshUi();
        });

        animRow.connect('notify::selected', () => {
            if (syncingUi)
                return;
            const pack = getPack(pets[selectedIndex].packId);
            const animList = getAnimOrder(pack);
            previewAnim = animList[animRow.selected] || 'idle';
            previewFrame = 0;
            drawingArea.queue_draw();
            restartPreviewTimer();
        });

        speciesRow.connect('notify::selected', () => {
            if (syncingUi)
                return;
            const chosenPack = packs[speciesRow.selected];
            if (!chosenPack)
                return;
            const existingIdx = pets.findIndex(p => p.packId === chosenPack.id);
            if (existingIdx !== -1) {
                selectedIndex = existingIdx;
                refreshUi();
                return;
            }
            pets[selectedIndex] = makeDefaultPet(chosenPack.id, {
                ...pets[selectedIndex],
                packId: chosenPack.id,
                breedId: '',
            });
            savePets();
            refreshUi();
        });

        breedRow.connect('notify::selected', () => {
            if (syncingUi)
                return;
            const pack = getPack(pets[selectedIndex].packId);
            const breeds = Array.isArray(pack.breeds) ? pack.breeds : [];
            const chosen = breeds[breedRow.selected];
            if (!chosen)
                return;
            pets[selectedIndex] = makeDefaultPet(pets[selectedIndex].packId, {
                ...pets[selectedIndex],
                breedId: chosen.id,
            });
            savePets();
            refreshUi();
        });

        nameRow.connect('apply', () => {
            if (syncingUi)
                return;
            pets[selectedIndex] = makeDefaultPet(pets[selectedIndex].packId, {
                ...pets[selectedIndex],
                customName: nameRow.text.trim(),
            });
            savePets();
            refreshUi();
        });

        addDogOrCatBtn.connect('clicked', () => {
            const nextPack = packs.find(p => !pets.some(existing => existing.packId === p.id));
            if (!nextPack || pets.length >= MAX_PETS)
                return;
            const base = pets[selectedIndex];
            pets.push(makeDefaultPet(nextPack.id, {
                spriteScale: base.spriteScale,
                alwaysOnTop: base.alwaysOnTop,
            }));
            selectedIndex = pets.length - 1;
            savePets();
            refreshUi();
        });

        removeBtn.connect('clicked', () => {
            if (pets.length <= 1)
                return;
            pets.splice(selectedIndex, 1);
            selectedIndex = Math.max(0, Math.min(selectedIndex, pets.length - 1));
            savePets();
            refreshUi();
        });

        desktopOnlyRow.connect('notify::active', () => {
            if (syncingUi)
                return;
            pets[selectedIndex].alwaysOnTop = !desktopOnlyRow.active;
            savePets();
        });

        roamRow.connect('notify::active', () => {
            if (syncingUi)
                return;
            pets[selectedIndex].stayPut = !roamRow.active;
            savePets();
        });

        jumpWindowsRow.connect('notify::active', () => {
            if (syncingUi)
                return;
            pets[selectedIndex].jumpWidgets = jumpWindowsRow.active;
            savePets();
        });

        climbEdgesRow.connect('notify::active', () => {
            if (syncingUi)
                return;
            pets[selectedIndex].climbEdges = climbEdgesRow.active;
            savePets();
        });

        sizeRow.connect('notify::selected', () => {
            if (syncingUi)
                return;
            pets[selectedIndex].spriteScale = SIZE_SCALES[sizeRow.selected] || 3;
            savePets();
        });

        petBtn.connect('clicked', () => triggerAction('pet'));
        feedBtn.connect('clicked', () => triggerAction('feed'));
        sleepBtn.connect('clicked', () => triggerAction('sleep'));
        zoomiesBtn.connect('clicked', () => triggerAction('zoomies'));
        climbBtn.connect('clicked', () => triggerAction('climb'));

        const settingsChangedId = settings.connect('changed::pets-json', () => {
            pets = parsePetsConfig(settings.get_string('pets-json'));
            refreshUi();
        });

        window.connect('close-request', () => {
            if (previewTimerId) {
                GLib.Source.remove(previewTimerId);
                previewTimerId = 0;
            }
            Gio.Settings.unbind(indicatorRow, 'active');
            settings.disconnect(settingsChangedId);
            previewSurface = null;
            return false;
        });

        refreshUi();
    }
}
