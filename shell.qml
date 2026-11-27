pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import "./components"

ShellRoot {
    id: root

    readonly property string projectDir: Quickshell.shellDir
    readonly property string assetsDirUrl: "file://" + Quickshell.shellPath("assets")
    readonly property int maxPets: 6

    // CLI / env overrides (set by the `hyprpet` launcher script)
    readonly property string envPet: (Quickshell.env("HYPRPET_PET") || "").trim().toLowerCase()
    readonly property string envBreed: (Quickshell.env("HYPRPET_BREED") || "").trim().toLowerCase()
    readonly property string envName: (Quickshell.env("HYPRPET_NAME") || "").trim()
    readonly property real envScale: {
        const s = parseFloat(Quickshell.env("HYPRPET_SCALE") || "");
        return (!isNaN(s) && s >= 1 && s <= 6) ? s : 0;
    }

    property var availablePacks: [
        {
            id: "cat",
            name: "Mochi",
            species: "Cat",
            spriteUrl: "file://" + Quickshell.shellPath("pets/cat/spritesheet.png"),
            treatUrl: "file://" + Quickshell.shellPath("assets/fish.png"),
            frameWidth: 32,
            frameHeight: 32,
            defaultScale: 3,
            walkSpeed: 95,
            canClimb: true,
            treat: "fish",
            treatLabel: "Fish Treat",
            accentColor: "#f2994a",
            defaultBreed: "ginger",
            breeds: [],
            animations: {
                idle:  { row: 0, frames: 4, fps: 4 },
                walk:  { row: 1, frames: 4, fps: 8 },
                sit:   { row: 2, frames: 4, fps: 3 },
                sleep: { row: 3, frames: 4, fps: 2 },
                happy: { row: 4, frames: 4, fps: 8 },
                eat:   { row: 5, frames: 4, fps: 6 },
                drag:  { row: 6, frames: 4, fps: 8 },
                climb: { row: 7, frames: 4, fps: 7 },
                jump:  { row: 8, frames: 4, fps: 8 },
                fall:  { row: 9, frames: 4, fps: 8 }
            },
            phrases: {
                pet: ["purrr~", "nyaa~", "*kneads paws*"],
                feed: ["munch munch!", "yummy fish!"],
                sleep: ["zzz...", "*soft purr*"],
                wake: ["*big stretch*", "mrrrow?"],
                drag: ["mrooow?!", "wheee~!"],
                climb: ["climbin'~", "high ground!"],
                ledge: ["nice view up here~", "cozy perch!"],
                hungry: ["meow... hungry!"]
            }
        },
        {
            id: "dog",
            name: "Biscuit",
            species: "Dog",
            spriteUrl: "file://" + Quickshell.shellPath("pets/dog/spritesheet.png"),
            treatUrl: "file://" + Quickshell.shellPath("assets/bone.png"),
            frameWidth: 32,
            frameHeight: 32,
            defaultScale: 3,
            walkSpeed: 115,
            canClimb: false,
            treat: "bone",
            treatLabel: "Crunchy Bone",
            accentColor: "#e89e48",
            defaultBreed: "shiba",
            breeds: [],
            animations: {
                idle:  { row: 0, frames: 4, fps: 5 },
                walk:  { row: 1, frames: 4, fps: 9 },
                sit:   { row: 2, frames: 4, fps: 4 },
                sleep: { row: 3, frames: 4, fps: 2 },
                happy: { row: 4, frames: 4, fps: 9 },
                eat:   { row: 5, frames: 4, fps: 7 },
                drag:  { row: 6, frames: 4, fps: 8 },
                jump:  { row: 7, frames: 4, fps: 9 },
                fall:  { row: 8, frames: 4, fps: 8 }
            },
            phrases: {
                pet: ["arf!", "*tail wagging*", "good pup!"],
                feed: ["cronch cronch!", "best treat ever!"],
                sleep: ["zzz...", "*tiny snore*"],
                wake: ["arf! let's play!", "zoomies time!"],
                drag: ["bork?!", "air swimming!"],
                hungry: ["woof... snacks?"]
            }
        }
    ]

    property var desktopWidgets: []
    property var openWindows: []
    property var reservedInsets: [0, 0, 0, 0]

    property var activePetIds: []
    property var petConfigs: ({})
    property int nextPetSeq: 1
    property bool packsLoaded: false
    property bool stateLoaded: false
    property var savedState: ({})
    property double lastSavedAt: 0

    readonly property var activePackIds: {
        const res = [];
        for (let i = 0; i < activePetIds.length; i++) {
            const c = petConfigs[activePetIds[i]];
            if (c && c.packId && res.indexOf(c.packId) === -1) {
                res.push(c.packId);
            }
        }
        return res;
    }

    function makePetConfig(packId, scaleOverride, extra) {
        const cfg = {
            packId: packId || "cat",
            breedId: "",
            customName: "",
            spriteScale: scaleOverride > 0 ? scaleOverride : 3,
            stayPut: false,
            alwaysOnTop: false,
            climbEdges: true,
            jumpWidgets: true,
            hunger: 85,
            happiness: 88,
            energy: 92,
            startXFrac: 0.28 + Math.random() * 0.44
        };
        if (extra) {
            for (const k in extra) {
                if (extra[k] !== undefined) cfg[k] = extra[k];
            }
        }
        return cfg;
    }

    function bootstrapPets() {
        if (!packsLoaded || !stateLoaded) return;
        if (activePetIds.length > 0) return;

        const ids = [];
        const cfgs = {};
        const seenPacks = {};

        if (envPet === "both") {
            ids.push("pet-1", "pet-2");
            cfgs["pet-1"] = makePetConfig("cat", envScale, { startXFrac: 0.34 });
            cfgs["pet-2"] = makePetConfig("dog", envScale, { startXFrac: 0.62 });
            nextPetSeq = 3;
        } else if (envPet.length > 0) {
            ids.push("pet-1");
            cfgs["pet-1"] = makePetConfig(envPet, envScale, {
                breedId: envBreed,
                customName: envName,
                startXFrac: 0.48
            });
            nextPetSeq = 2;
        } else if (savedState && Array.isArray(savedState.pets) && savedState.pets.length > 0) {
            let idx = 1;
            for (let i = 0; i < Math.min(savedState.pets.length, maxPets); i++) {
                const sp = savedState.pets[i];
                const pid = sp.packId || "cat";
                if (seenPacks[pid]) continue;
                seenPacks[pid] = true;
                const id = "pet-" + idx;
                idx += 1;
                ids.push(id);
                cfgs[id] = makePetConfig(pid, envScale > 0 ? envScale : (sp.spriteScale || 3), {
                    breedId: (idx === 2 && envBreed.length > 0) ? envBreed : (sp.breedId || ""),
                    customName: (idx === 2 && envName.length > 0) ? envName : (sp.customName || ""),
                    stayPut: !!sp.stayPut,
                    alwaysOnTop: sp.alwaysOnTop === true,
                    climbEdges: sp.climbEdges !== false,
                    jumpWidgets: sp.jumpWidgets !== false,
                    hunger: sp.hunger !== undefined ? sp.hunger : 84,
                    happiness: sp.happiness !== undefined ? sp.happiness : 88,
                    energy: sp.energy !== undefined ? sp.energy : 92,
                    startXFrac: 0.25 + ((idx - 2) * 0.24) % 0.55
                });
            }
            nextPetSeq = idx;
            if (savedState.updatedAt) lastSavedAt = savedState.updatedAt;
        } else {
            ids.push("pet-1");
            cfgs["pet-1"] = makePetConfig("cat", envScale, {
                breedId: envBreed,
                customName: envName,
                startXFrac: 0.48
            });
            nextPetSeq = 2;
        }

        petConfigs = cfgs;
        activePetIds = ids;
        scheduleSave();
    }

    function applyExternalState(data) {
        if (!data || !Array.isArray(data.pets) || data.pets.length === 0) return;
        const ts = data.updatedAt || 0;
        if (ts <= lastSavedAt) return;
        lastSavedAt = ts;

        const nextIds = [];
        const nextCfgs = {};
        const seen = {};
        const existingInstances = petVariants.instances;

        for (let i = 0; i < Math.min(data.pets.length, maxPets); i++) {
            const sp = data.pets[i];
            const pid = sp.packId || "cat";
            if (seen[pid]) continue;
            seen[pid] = true;

            const reuseId = (i < activePetIds.length) ? activePetIds[i] : ("pet-" + (nextPetSeq++));
            nextIds.push(reuseId);
            nextCfgs[reuseId] = makePetConfig(pid, sp.spriteScale || 3, {
                breedId: sp.breedId || "",
                customName: sp.customName || "",
                stayPut: !!sp.stayPut,
                alwaysOnTop: sp.alwaysOnTop === true,
                climbEdges: sp.climbEdges !== false,
                jumpWidgets: sp.jumpWidgets !== false,
                hunger: sp.hunger !== undefined ? sp.hunger : 84,
                happiness: sp.happiness !== undefined ? sp.happiness : 88,
                energy: sp.energy !== undefined ? sp.energy : 92
            });

            for (let j = 0; j < existingInstances.length; j++) {
                const inst = existingInstances[j];
                if (inst && inst.petInstanceId === reuseId) {
                    inst.applyExternalConfig(nextCfgs[reuseId]);
                    break;
                }
            }
        }

        petConfigs = nextCfgs;
        if (JSON.stringify(nextIds) !== JSON.stringify(activePetIds)) {
            activePetIds = nextIds;
        }
    }

    function dispatchExternalAction(cmd) {
        if (!cmd || !cmd.action) return;
        if (cmd.action === "reload_packs") {
            packScanner.running = true;
            return;
        }
        const instances = petVariants.instances;
        const targetIndex = cmd.petIndex !== undefined ? cmd.petIndex : -1;
        for (let i = 0; i < instances.length; i++) {
            if (targetIndex < 0 || i === targetIndex) {
                if (instances[i] && instances[i].handleExternalAction) {
                    instances[i].handleExternalAction(cmd.action);
                }
            }
        }
    }

    function spawnCompanion(packId) {
        if (activePetIds.length >= maxPets) return;
        if (activePackIds.indexOf(packId) !== -1) return;
        const id = "pet-" + nextPetSeq;
        nextPetSeq += 1;
        const cfgs = Object.assign({}, petConfigs);
        cfgs[id] = makePetConfig(packId, envScale > 0 ? envScale : 3, {
            startXFrac: 0.22 + Math.random() * 0.56
        });
        petConfigs = cfgs;
        activePetIds = activePetIds.concat([id]);
        scheduleSave();
    }

    function dismissCompanion(instanceId) {
        if (activePetIds.length <= 1) return;
        const nextIds = activePetIds.filter(function(x) { return x !== instanceId; });
        const cfgs = Object.assign({}, petConfigs);
        delete cfgs[instanceId];
        petConfigs = cfgs;
        activePetIds = nextIds;
        scheduleSave();
    }

    function updateSnapshot(instanceId, snapshot) {
        if (!petConfigs[instanceId]) return;
        const cfgs = Object.assign({}, petConfigs);
        cfgs[instanceId] = Object.assign({}, cfgs[instanceId], snapshot);
        petConfigs = cfgs;
        scheduleSave();
    }

    function openCustomizationApp() {
        Quickshell.execDetached([Quickshell.shellPath("hyprpet-settings")]);
    }

    function scheduleSave() {
        saveDebounce.restart();
    }

    Process {
        id: packScanner
        command: ["python3", Quickshell.shellPath("scripts/discover_packs.py")]
        running: true
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const parsed = JSON.parse(this.text);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        root.availablePacks = parsed;
                    }
                } catch (e) {
                    console.warn("HyprPet: failed to parse pack list:", e);
                }
                root.packsLoaded = true;
                root.bootstrapPets();
            }
        }
    }

    Process {
        id: stateLoader
        command: ["python3", Quickshell.shellPath("scripts/state_store.py"), "load"]
        running: true
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    root.savedState = JSON.parse(this.text || "{}");
                } catch (e) {
                    root.savedState = {};
                }
                root.stateLoaded = true;
                root.bootstrapPets();
            }
        }
    }

    Process {
        id: surfacePoller
        command: [
            "python3",
            Quickshell.shellPath("scripts/hypr_surfaces.py"),
            Quickshell.screens.length > 0 ? Quickshell.screens[0].name : ""
        ]
        running: true
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const data = JSON.parse(this.text || "{}");
                    if (Array.isArray(data.reserved)) root.reservedInsets = data.reserved;
                    if (Array.isArray(data.widgets)) root.desktopWidgets = data.widgets;
                    if (Array.isArray(data.windows)) root.openWindows = data.windows;
                } catch (e) {}
            }
        }
    }

    Timer {
        interval: 1500
        running: true
        repeat: true
        onTriggered: {
            if (!surfacePoller.running) {
                surfacePoller.running = true;
            }
        }
    }

    Process {
        id: externalSyncPoller
        command: ["python3", Quickshell.shellPath("scripts/state_store.py"), "load"]
        running: false
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const data = JSON.parse(this.text || "{}");
                    root.applyExternalState(data);
                } catch (e) {}
            }
        }
    }

    Process {
        id: actionConsumer
        command: ["python3", Quickshell.shellPath("scripts/state_store.py"), "consume_action"]
        running: false
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const cmd = JSON.parse(this.text || "{}");
                    root.dispatchExternalAction(cmd);
                } catch (e) {}
            }
        }
    }

    Timer {
        interval: 750
        running: root.stateLoaded
        repeat: true
        onTriggered: {
            if (!externalSyncPoller.running && !saveDebounce.running && !stateSaver.running) {
                externalSyncPoller.running = true;
            }
            if (!actionConsumer.running) {
                actionConsumer.running = true;
            }
        }
    }

    Timer {
        id: saveDebounce
        interval: 500
        repeat: false
        onTriggered: {
            const petsArr = [];
            for (let i = 0; i < root.activePetIds.length; i++) {
                const id = root.activePetIds[i];
                const c = root.petConfigs[id];
                if (c) {
                    petsArr.push({
                        packId: c.packId,
                        breedId: c.breedId || "",
                        customName: c.customName || "",
                        spriteScale: c.spriteScale,
                        stayPut: c.stayPut,
                        alwaysOnTop: c.alwaysOnTop === true,
                        climbEdges: c.climbEdges !== false,
                        jumpWidgets: c.jumpWidgets !== false,
                        hunger: c.hunger,
                        happiness: c.happiness,
                        energy: c.energy
                    });
                }
            }
            root.lastSavedAt = Date.now() + 250;
            const payload = JSON.stringify({ version: 1, pets: petsArr });
            stateSaver.command = ["python3", Quickshell.shellPath("scripts/state_store.py"), "save", payload];
            stateSaver.running = true;
        }
    }

    Process {
        id: stateSaver
        running: false
    }

    Variants {
        id: petVariants
        model: root.activePetIds

        PetOverlay {
            required property string modelData

            screen: Quickshell.screens.length > 0 ? Quickshell.screens[0] : null
            petInstanceId: modelData
            initialConfig: root.petConfigs[modelData] || ({})
            availablePacks: root.availablePacks
            activePackIds: root.activePackIds
            desktopWidgets: root.desktopWidgets
            openWindows: root.openWindows
            reservedInsets: root.reservedInsets
            totalPets: root.activePetIds.length
            maxPets: root.maxPets
            assetsDirUrl: root.assetsDirUrl

            onStateChangedPersist: function(id, snapshot) {
                root.updateSnapshot(id, snapshot);
            }
            onSpawnPackRequested: function(packId) {
                root.spawnCompanion(packId);
            }
            onReloadPacksRequested: {
                packScanner.running = true;
            }
            onOpenCustomizationRequested: {
                root.openCustomizationApp();
            }
            onDismissRequested: function(id) {
                root.dismissCompanion(id);
            }
            onQuitRequested: {
                Qt.quit();
            }
        }
    }
}
