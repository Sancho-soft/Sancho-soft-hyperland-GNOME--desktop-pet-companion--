pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland

PanelWindow {
    id: overlay

    // Bound from shell.qml
    property string petInstanceId: "pet-1"
    property var initialConfig: ({})
    property var availablePacks: []
    property var activePackIds: []
    property var desktopWidgets: []
    property var openWindows: []
    property var reservedInsets: [0, 0, 0, 0]
    property int totalPets: 1
    property int maxPets: 6
    property string assetsDirUrl: ""

    signal stateChangedPersist(string instanceId, var snapshot)
    signal spawnPackRequested(string packId)
    signal reloadPacksRequested()
    signal openCustomizationRequested()
    signal dismissRequested(string instanceId)
    signal quitRequested()

    // Desktop-only (behind open apps) by default so it never bothers open applications
    property bool alwaysOnTop: initialConfig.alwaysOnTop === true
    property bool climbEdges: initialConfig.climbEdges !== false
    property bool jumpWidgets: initialConfig.jumpWidgets !== false

    WlrLayershell.layer: overlay.alwaysOnTop ? WlrLayer.Overlay : WlrLayer.Bottom
    WlrLayershell.namespace: "hyprpet-" + petInstanceId
    WlrLayershell.keyboardFocus: (overlay.menuOpen && contextMenu.renaming)
        ? WlrKeyboardFocus.OnDemand
        : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"

    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }

    // Active pack, breed & custom name
    property string packId: initialConfig.packId || "cat"
    property string breedId: initialConfig.breedId || ""
    property string customName: initialConfig.customName || ""

    readonly property var pack: {
        for (let i = 0; i < availablePacks.length; i++) {
            if (availablePacks[i].id === packId) {
                return availablePacks[i];
            }
        }
        return availablePacks.length > 0 ? availablePacks[0] : ({
            id: "cat",
            name: "Mochi",
            species: "Cat",
            spriteUrl: "",
            treatUrl: "",
            frameWidth: 32,
            frameHeight: 32,
            defaultScale: 3,
            walkSpeed: 95,
            canClimb: true,
            treat: "fish",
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
            phrases: {}
        });
    }

    readonly property bool canClimb: (pack && pack.canClimb !== undefined) ? (pack.canClimb === true) : (packId !== "dog")
    readonly property bool effectiveClimbEdges: canClimb && climbEdges
    readonly property bool effectiveJumpWidgets: canClimb && jumpWidgets

    onCanClimbChanged: {
        if (!canClimb) {
            currentLedge = null;
            targetLedge = null;
            climbingWidget = null;
            climbForTarget = false;
            isClimbJump = false;
            if (behaviorState === "climb" || behaviorState === "seek_widget") {
                behaviorState = "idle";
                onGround = false;
            }
        }
    }

    readonly property var activeBreed: {
        const breeds = (pack && Array.isArray(pack.breeds)) ? pack.breeds : [];
        const want = breedId || (pack ? pack.defaultBreed : "") || "";
        for (let i = 0; i < breeds.length; i++) {
            if (breeds[i].id === want) return breeds[i];
        }
        return breeds.length > 0 ? breeds[0] : ({
            id: "default",
            name: pack.species || "Classic",
            swatch: pack.accentColor || "#f2994a",
            accentColor: pack.accentColor || "#f2994a",
            spriteUrl: pack.spriteUrl || ""
        });
    }

    readonly property url resolvedSpriteUrl: activeBreed.spriteUrl || pack.spriteUrl || ""
    readonly property color resolvedAccent: activeBreed.accentColor || pack.accentColor || "#f2994a"

    readonly property string displayName: {
        const trimmed = customName.trim();
        return trimmed.length > 0 ? trimmed : (pack.name || "Companion");
    }

    // Visual sizing & desktop bounds (respecting reserved bars)
    property real spriteScale: initialConfig.spriteScale || (pack.defaultScale || 3)
    readonly property int frameW: pack.frameWidth || 32
    readonly property int frameH: pack.frameHeight || 32
    readonly property real petW: Math.round(frameW * spriteScale)
    readonly property real petH: Math.round(frameH * spriteScale)
    readonly property real minX: (reservedInsets && reservedInsets.length >= 1) ? Math.max(0, reservedInsets[0]) : 0
    readonly property real minY: (reservedInsets && reservedInsets.length >= 2) ? Math.max(0, reservedInsets[1]) : 0
    readonly property real maxX: Math.max(minX, overlay.width - ((reservedInsets && reservedInsets.length >= 3) ? reservedInsets[2] : 0) - petW)
    readonly property real floorY: Math.max(minY, overlay.height - ((reservedInsets && reservedInsets.length >= 4) ? reservedInsets[3] : 0) - petH)

    // Jumpable/perchable ledges derived from Hyprland desktop widgets (Clock, GitHub widget, etc.) & windows
    readonly property var activeLedges: {
        if (!effectiveJumpWidgets) return [];
        const list = [];
        const sources = alwaysOnTop
            ? (desktopWidgets || []).concat(openWindows || [])
            : (desktopWidgets || []);
        for (let i = 0; i < sources.length; i++) {
            const s = sources[i];
            if (!s || s.w < petW * 0.7) continue;
            if (s.y >= minY + petH * 0.55) {
                list.push({
                    id: s.id + ":top",
                    kind: s.kind,
                    name: s.name || "widget",
                    climbOnly: false,
                    x: s.x,
                    y: s.y,
                    w: s.w,
                    h: s.h,
                    standY: Math.max(minY, s.y - petH + Math.round(petH * 0.12))
                });
            } else if (effectiveClimbEdges) {
                const bottomY = s.y + s.h;
                if (bottomY < floorY - petH * 0.6) {
                    // Top-left / top-right widget with no standing room on top:
                    // cat grips & climbs its vertical side edge, then jumps off (never walks/sits floating under it).
                    const leftGripX = s.x - Math.round(petW * 0.78);
                    const rightGripX = s.x + s.w - Math.round(petW * 0.22);
                    const canLeft = leftGripX >= minX;
                    const canRight = rightGripX <= maxX;
                    if (!canLeft && !canRight) continue;
                    const midX = (minX + maxX) * 0.5;
                    let useRight = false;
                    if (canLeft && canRight) {
                        useRight = Math.abs(rightGripX - midX) < Math.abs(leftGripX - midX);
                    } else {
                        useRight = canRight;
                    }
                    const gripX = useRight ? rightGripX : leftGripX;
                    const gripTopY = Math.max(minY + 4, s.y - Math.round(petH * 0.10));
                    const gripBottomY = Math.max(gripTopY + 24, Math.min(floorY - petH, bottomY - Math.round(petH * 0.78)));
                    list.push({
                        id: s.id + ":side",
                        kind: s.kind,
                        name: s.name || "widget",
                        climbOnly: true,
                        x: s.x,
                        y: s.y,
                        w: s.w,
                        h: s.h,
                        gripX: gripX,
                        gripFacingLeft: useRight,
                        gripTopY: gripTopY,
                        gripBottomY: gripBottomY,
                        standY: gripBottomY
                    });
                }
            }
        }
        return list;
    }

    // Physics state
    property bool initializedPos: false
    property real petX: 240
    property real petY: 160
    property real vx: 0
    property real vy: 0
    property bool facingLeft: false
    property bool onGround: false
    property bool isJumping: false
    property bool isClimbJump: false
    property var currentLedge: null

    // Smart widget pathfinding & wall climbing state
    property var targetLedge: null
    property var climbingWidget: null
    property string lastClimbedWidgetId: ""
    property bool climbForTarget: false
    property int climbSide: 1
    property real climbTargetY: 220

    // Interaction state
    property bool pointerHeld: false
    property bool isDragging: false
    property bool menuOpen: false
    property bool petHovered: false
    property real pressScreenX: 0
    property real pressScreenY: 0
    property real grabOffsetX: 0
    property real grabOffsetY: 0
    property real lastDragX: 0
    property real lastDragY: 0
    property double lastDragMs: 0
    property real dragVx: 0
    property real dragVy: 0

    // Companion behavior & stats
    property string behaviorState: "idle" // idle, walk, sit, sleep, happy, eat, drag, chase_treat, climb, seek_widget
    property bool stayPut: initialConfig.stayPut || false
    property real hunger: initialConfig.hunger !== undefined ? initialConfig.hunger : 84
    property real happiness: initialConfig.happiness !== undefined ? initialConfig.happiness : 88
    property real energy: initialConfig.energy !== undefined ? initialConfig.energy : 92
    property real stateTimeLeft: 2.0
    property real walkDir: 1
    property real zoomiesLeft: 0

    // Speech bubble state
    property string speechText: ""
    property bool speechVisible: false

    // Dropped treat physics state
    property bool treatActive: false
    property real treatX: 0
    property real treatY: 0
    property real treatVx: 0
    property real treatVy: 0
    readonly property real treatSize: Math.round(16 * Math.max(2, spriteScale * 0.75))

    readonly property string moodText: {
        if (behaviorState === "drag") return "Wheee!";
        if (behaviorState === "climb") return "Climbing";
        if (behaviorState === "seek_widget") return "Exploring";
        if (behaviorState === "sleep") return "Sleeping";
        if (behaviorState === "eat") return "Eating";
        if (currentLedge !== null) return "Perching";
        if (zoomiesLeft > 0) return "Zoomies";
        if (hunger < 25) return "Hungry";
        if (energy < 22) return "Tired";
        if (happiness >= 80 && hunger >= 50) return "Ecstatic";
        if (happiness >= 55) return "Happy";
        return "Chill";
    }

    readonly property string currentAnimName: {
        if (isDragging || behaviorState === "drag") return "drag";
        if (behaviorState === "climb") return "climb";
        if (!onGround) {
            if (isClimbJump) return "jump";
            if ((isJumping && vy <= 140) || vy < -40) return "jump";
            return "fall";
        }
        if (behaviorState === "chase_treat" || behaviorState === "seek_widget") return "walk";
        return behaviorState;
    }

    // Exact Wayland click-through input region mask
    mask: Region {
        x: (overlay.pointerHeld || overlay.menuOpen) ? 0 : Math.max(0, Math.floor(overlay.petX - 6))
        y: (overlay.pointerHeld || overlay.menuOpen) ? 0 : Math.max(0, Math.floor(overlay.petY - 6))
        width: (overlay.pointerHeld || overlay.menuOpen) ? Math.max(1, overlay.width) : Math.ceil(overlay.petW + 12)
        height: (overlay.pointerHeld || overlay.menuOpen) ? Math.max(1, overlay.height) : Math.ceil(overlay.petH + 12)
    }

    onWidthChanged: initPositionIfReady()
    onHeightChanged: {
        initPositionIfReady();
        if (initializedPos && petY > floorY) {
            petY = floorY;
        }
    }

    // Apply live updates coming from the Pet Customization app
    function applyExternalConfig(cfg) {
        if (!cfg) return;
        if (cfg.packId && cfg.packId !== packId) {
            packId = cfg.packId;
        }
        if (cfg.breedId !== undefined && cfg.breedId !== breedId) {
            breedId = cfg.breedId;
        }
        if (cfg.customName !== undefined && cfg.customName !== customName) {
            customName = cfg.customName;
        }
        if (cfg.spriteScale !== undefined && Math.abs(cfg.spriteScale - spriteScale) > 0.05) {
            spriteScale = cfg.spriteScale;
            if (petY > floorY) petY = floorY;
        }
        if (cfg.stayPut !== undefined) {
            stayPut = !!cfg.stayPut;
            if (stayPut && (behaviorState === "walk" || behaviorState === "climb" || behaviorState === "seek_widget")) {
                behaviorState = "sit";
                targetLedge = null;
                vx = 0;
            }
        }
        if (cfg.alwaysOnTop !== undefined) {
            alwaysOnTop = cfg.alwaysOnTop === true;
        }
        if (cfg.climbEdges !== undefined) {
            climbEdges = cfg.climbEdges !== false;
            if (!climbEdges && behaviorState === "climb") {
                climbingWidget = null;
                behaviorState = "idle";
                onGround = false;
            }
        }
        if (cfg.jumpWidgets !== undefined) {
            jumpWidgets = cfg.jumpWidgets !== false;
            if (!jumpWidgets && (currentLedge !== null || climbingWidget !== null)) {
                currentLedge = null;
                targetLedge = null;
                climbingWidget = null;
                if (behaviorState === "climb") behaviorState = "idle";
                onGround = false;
            }
        }
    }

    function handleExternalAction(actionName) {
        if (actionName === "pet") giveHeadpats();
        else if (actionName === "feed") dropTreat();
        else if (actionName === "sleep") toggleSleep();
        else if (actionName === "zoomies") startZoomies();
        else if (actionName === "climb") startClimbOrJump();
    }

    function initPositionIfReady() {
        if (initializedPos || overlay.width <= 0 || overlay.height <= 0) return;
        initializedPos = true;
        const frac = initialConfig.startXFrac !== undefined ? initialConfig.startXFrac : (0.28 + Math.random() * 0.44);
        petX = Math.max(minX + 20, Math.min(maxX - 20, minX + (maxX - minX) * frac));
        petY = Math.max(minY + 40, overlay.height * 0.48);
        vy = 0;
        vx = (Math.random() < 0.5 ? -1 : 1) * 45;
        onGround = false;
    }

    function clampStat(v) {
        return Math.max(0, Math.min(100, v));
    }

    function pickPhrase(kind) {
        if (pack && pack.phrases && pack.phrases[kind] && pack.phrases[kind].length > 0) {
            const arr = pack.phrases[kind];
            return arr[Math.floor(Math.random() * arr.length)];
        }
        const fallback = {
            pet: ["happy~", "purr~"],
            feed: ["yum!", "nom nom!"],
            sleep: ["zzz..."],
            wake: ["ready!"],
            drag: ["whoa!"],
            climb: ["climbin'~", "up we go!"],
            ledge: ["nice view~", "cozy perch!"],
            hungry: ["hungry..."]
        };
        const arr = fallback[kind] || ["..."];
        return arr[Math.floor(Math.random() * arr.length)];
    }

    function showSpeech(text, durationMs) {
        speechText = text;
        speechVisible = true;
        speechTimer.interval = durationMs || 2200;
        speechTimer.restart();
    }

    function spawnParticle(kind, offsetX, offsetY) {
        if (particlesModel.count > 24) {
            particlesModel.remove(0);
        }
        const ox = offsetX !== undefined ? offsetX : (Math.random() * petW * 0.6 + petW * 0.2);
        const oy = offsetY !== undefined ? offsetY : (petH * 0.15);
        particlesModel.append({
            px: petX + ox,
            py: petY + oy,
            baseX: petX + ox,
            kind: kind,
            age: 0.0,
            maxAge: kind === "zzz" ? 1.8 : 1.15,
            speedY: kind === "zzz" ? 32 : (48 + Math.random() * 24),
            phase: Math.random() * 6.28
        });
    }

    function emitSnapshot() {
        stateChangedPersist(petInstanceId, {
            packId: packId,
            breedId: activeBreed.id || breedId,
            customName: customName,
            spriteScale: spriteScale,
            stayPut: stayPut,
            alwaysOnTop: alwaysOnTop,
            climbEdges: climbEdges,
            jumpWidgets: jumpWidgets,
            hunger: Math.round(hunger * 10) / 10,
            happiness: Math.round(happiness * 10) / 10,
            energy: Math.round(energy * 10) / 10
        });
    }

    function giveHeadpats() {
        if (behaviorState === "sleep") {
            showSpeech(pickPhrase("wake"), 2000);
        } else {
            showSpeech(pickPhrase("pet"), 2100);
        }
        happiness = clampStat(happiness + 12);
        targetLedge = null;
        if (behaviorState === "climb") {
            for (let i = 0; i < 3; i++) spawnParticle("heart", petW * 0.5, petH * 0.1);
            emitSnapshot();
            return;
        }
        behaviorState = "happy";
        stateTimeLeft = 1.8;
        if (onGround) {
            vy = -240;
            onGround = false;
            isJumping = true;
            isClimbJump = false;
        }
        for (let i = 0; i < 4; i++) {
            spawnParticle("heart", petW * (0.18 + i * 0.2), petH * 0.12 - (i % 2) * 8);
        }
        emitSnapshot();
    }

    function dropTreat() {
        const dir = facingLeft ? -1 : 1;
        const dist = 110 + Math.random() * 70;
        let tx = petX + petW * 0.5 + dir * dist;
        if (tx < minX + 40 || tx > maxX - 40) {
            tx = petX + petW * 0.5 - dir * dist;
        }
        treatX = Math.max(minX + 24, Math.min(maxX + petW - treatSize - 24, tx));
        treatY = Math.max(minY + 40, petY - 110);
        treatVx = dir * 35;
        treatVy = -90;
        treatActive = true;
        targetLedge = null;

        if (behaviorState === "climb") {
            climbingWidget = null;
            onGround = false;
        }
        if (currentLedge !== null) {
            currentLedge = null;
            onGround = false;
            vy = -120;
        }
        if (behaviorState === "sleep") {
            showSpeech(pickPhrase("wake"), 1600);
        }
        behaviorState = "chase_treat";
        stateTimeLeft = 12.0;
        spawnParticle("sparkle", petW * 0.5, 0);
    }

    function toggleSleep() {
        targetLedge = null;
        if (behaviorState === "sleep") {
            behaviorState = "idle";
            stateTimeLeft = 3.0;
            showSpeech(pickPhrase("wake"), 2000);
        } else {
            if (behaviorState === "climb") {
                climbingWidget = null;
                onGround = false;
            }
            behaviorState = "sleep";
            vx = 0;
            stateTimeLeft = 24.0;
            showSpeech(pickPhrase("sleep"), 2000);
            spawnParticle("zzz", petW * 0.72, petH * 0.15);
        }
        emitSnapshot();
    }

    function startZoomies() {
        if (energy < 10) {
            showSpeech("too sleepy...", 1800);
            return;
        }
        targetLedge = null;
        if (behaviorState === "climb") {
            leapFromWall();
            return;
        }
        behaviorState = "walk";
        zoomiesLeft = 4.2;
        stateTimeLeft = 4.2;
        walkDir = facingLeft ? -1 : 1;
        happiness = clampStat(happiness + 8);
        energy = clampStat(energy - 5);
        if (onGround) {
            vy = -300;
            onGround = false;
            isJumping = true;
            isClimbJump = false;
        }
        showSpeech("zoomies!", 1800);
        for (let i = 0; i < 3; i++) {
            spawnParticle("sparkle", petW * (0.2 + i * 0.3), petH * 0.2);
        }
        emitSnapshot();
    }

    function launchJumpOnto(target) {
        if (!canClimb) return;
        const targetX = target.climbOnly
            ? target.gripX
            : (target.x + Math.min(target.w - petW, Math.max(0, target.w * 0.3 + Math.random() * target.w * 0.4)));
        const targetY = target.climbOnly ? target.gripBottomY : target.standY;
        const dx = targetX - petX;
        const dy = petY - targetY;
        const gravity = 1480.0;
        const headroom = Math.max(12, Math.min(petY, targetY) - minY - 4);
        const apexExtra = Math.min(80, headroom);
        const rise = Math.max(24, dy + apexExtra);
        const jumpVy = -Math.sqrt(2 * gravity * rise);
        const tUp = -jumpVy / gravity;
        const tDown = Math.sqrt(2 * Math.max(10, rise - dy) / gravity);
        const totalT = Math.max(0.32, tUp + tDown);

        currentLedge = null;
        climbingWidget = null;
        targetLedge = null;
        climbForTarget = false;
        onGround = false;
        isJumping = true;
        isClimbJump = true;
        vx = Math.max(-760, Math.min(760, dx / totalT));
        vy = jumpVy;
        facingLeft = vx < 0;
        behaviorState = "idle";
        stateTimeLeft = 1.6;
        showSpeech("hop!", 1400);
        spawnParticle("sparkle", petW * 0.5, petH * 0.8);
    }

    function startWidgetClimb(lg) {
        if (!effectiveClimbEdges || !lg || !lg.climbOnly) return false;
        currentLedge = null;
        targetLedge = null;
        climbingWidget = lg;
        lastClimbedWidgetId = lg.id;
        climbSide = lg.gripFacingLeft ? -1 : 1;
        petX = lg.gripX;
        petY = Math.max(lg.gripTopY, Math.min(lg.gripBottomY, petY));
        facingLeft = lg.gripFacingLeft;
        behaviorState = "climb";
        vx = 0;
        vy = 0;
        onGround = false;
        isJumping = false;
        isClimbJump = false;
        climbTargetY = lg.gripTopY;
        stateTimeLeft = 9.0;
        showSpeech(pickPhrase("climb"), 1800);
        spawnParticle("sparkle", petW * 0.5, petH * 0.2);
        return true;
    }

    function startWallClimb(side, explicitTargetY) {
        if (!effectiveClimbEdges) return false;
        currentLedge = null;
        climbingWidget = null;
        climbSide = side;
        petX = side < 0 ? minX : maxX;
        facingLeft = side < 0;
        behaviorState = "climb";
        vx = 0;
        vy = 0;
        onGround = false;
        isJumping = false;
        isClimbJump = false;

        let targetY = explicitTargetY !== undefined
            ? explicitTargetY
            : (minY + (floorY - minY) * (0.18 + Math.random() * 0.45));

        if (explicitTargetY === undefined) {
            const ledges = activeLedges;
            for (let i = 0; i < ledges.length; i++) {
                const lg = ledges[i];
                const nearRight = side > 0 && (lg.x + lg.w > overlay.width * 0.55);
                const nearLeft = side < 0 && (lg.x < overlay.width * 0.45);
                if (nearRight || nearLeft) {
                    targetY = Math.max(minY + 12, lg.standY - 30);
                    break;
                }
            }
        }
        climbTargetY = Math.max(minY + 12, Math.min(floorY - petH * 0.85, targetY));
        stateTimeLeft = 9.0;
        showSpeech(pickPhrase("climb"), 1800);
        spawnParticle("sparkle", petW * 0.5, petH * 0.2);
        return true;
    }

    function leapFromWall() {
        const wasWidgetId = climbingWidget ? climbingWidget.id : "";
        const awayDir = -climbSide;
        facingLeft = awayDir < 0;
        behaviorState = "idle";
        currentLedge = null;
        climbingWidget = null;
        onGround = false;

        if (targetLedge !== null && targetLedge.id !== wasWidgetId) {
            launchJumpOnto(targetLedge);
            return;
        }

        const ledges = activeLedges;
        for (let i = 0; i < ledges.length; i++) {
            const lg = ledges[i];
            if (lg.id === wasWidgetId) continue;
            const lgCenter = lg.climbOnly ? (lg.gripX + petW * 0.5) : (lg.x + lg.w * 0.5);
            const dx = lgCenter - (petX + petW * 0.5);
            const sameDir = (awayDir > 0 && dx > 10) || (awayDir < 0 && dx < -10);
            if (sameDir && Math.abs(dx) < 560 && lg.standY >= petY - 140) {
                launchJumpOnto(lg);
                return;
            }
        }
        vx = awayDir * (220 + Math.random() * 140);
        vy = -300 - Math.random() * 100;
        isJumping = true;
        isClimbJump = false;
        stateTimeLeft = 2.0;
    }

    // Smart pathfinding to ANY desktop widget (walks to low widgets like Clock & hops on,
    // or walks to screen wall -> climbs up -> leaps onto high widgets like GitHub Contribs!)
    function seekRandomWidget() {
        if (!effectiveJumpWidgets || activeLedges.length === 0) return false;
        const ledges = activeLedges;
        const candidates = [];
        for (let i = 0; i < ledges.length; i++) {
            if (!currentLedge || ledges[i].id !== currentLedge.id) {
                candidates.push(ledges[i]);
            }
        }
        if (candidates.length === 0) return false;

        // Prefer reachable-height widgets slightly more often (like Desktop Clock!),
        // while also visiting high widgets via wall climbing!
        const picked = candidates[Math.floor(Math.random() * candidates.length)];
        const dy = petY - picked.standY;

        if (currentLedge !== null) {
            currentLedge = null;
            onGround = false;
            isJumping = true;
            isClimbJump = false;
            vy = -160;
        }

        targetLedge = picked;
        climbForTarget = (dy > 380 && effectiveClimbEdges);
        behaviorState = "seek_widget";
        stateTimeLeft = 14.0;
        showSpeech("heading to " + (picked.name || "widget") + "!", 1600);
        return true;
    }

    function startClimbOrJump() {
        if (!canClimb) {
            startZoomies();
            return;
        }
        if (seekRandomWidget()) return;
        if (effectiveClimbEdges) {
            const nearRight = (maxX - petX) < (petX - minX);
            startWallClimb(nearRight ? 1 : -1);
            return;
        }
        startZoomies();
    }

    function renamePet(newName) {
        customName = newName.trim();
        behaviorState = "happy";
        stateTimeLeft = 1.6;
        spawnParticle("heart", petW * 0.5, petH * 0.12);
        showSpeech("hi! I'm " + displayName + "!", 2400);
        emitSnapshot();
    }

    function selectBreed(newBreedId) {
        breedId = newBreedId;
        behaviorState = "happy";
        stateTimeLeft = 1.4;
        spawnParticle("sparkle", petW * 0.5, petH * 0.15);
        showSpeech(activeBreed.name + "!", 1800);
        emitSnapshot();
    }

    function switchPack(newPackId) {
        packId = newPackId;
        breedId = "";
        behaviorState = "happy";
        stateTimeLeft = 1.6;
        spawnParticle("sparkle", petW * 0.5, petH * 0.15);
        showSpeech("hi! I'm " + displayName + "!", 2200);
        emitSnapshot();
    }

    function chooseNextBehavior() {
        if (treatActive) {
            behaviorState = "chase_treat";
            stateTimeLeft = 10.0;
            return;
        }
        if (energy < 18) {
            behaviorState = "sleep";
            targetLedge = null;
            vx = 0;
            stateTimeLeft = 14.0 + Math.random() * 10.0;
            showSpeech(pickPhrase("sleep"), 2000);
            return;
        }
        if (stayPut) {
            const r = Math.random();
            if (r < 0.45) {
                behaviorState = "sit";
                stateTimeLeft = 4.0 + Math.random() * 5.0;
            } else if (r < 0.8) {
                behaviorState = "idle";
                stateTimeLeft = 3.0 + Math.random() * 4.0;
            } else {
                behaviorState = "sleep";
                stateTimeLeft = 8.0 + Math.random() * 8.0;
            }
            vx = 0;
            return;
        }

        // If perched on a widget/window, occasionally hop back down to explore
        if (currentLedge !== null && Math.random() < 0.30) {
            const hopDir = (petX > overlay.width * 0.5) ? -1 : 1;
            currentLedge = null;
            onGround = false;
            isJumping = true;
            isClimbJump = false;
            vx = hopDir * (160 + Math.random() * 90);
            vy = -220;
            facingLeft = hopDir < 0;
            behaviorState = "idle";
            stateTimeLeft = 1.8;
            return;
        }

        // Enthusiastically seek & jump onto desktop widgets (Clock, GitHub widget, etc.)!
        if (effectiveJumpWidgets && activeLedges.length > 0 && Math.random() < 0.40) {
            if (seekRandomWidget()) return;
        }

        const r = Math.random();
        if (r < 0.50) {
            behaviorState = "walk";
            if (currentLedge !== null) {
                const lxMin = currentLedge.x;
                const lxMax = Math.max(lxMin, currentLedge.x + currentLedge.w - petW);
                if (petX <= lxMin + 12) walkDir = 1;
                else if (petX >= lxMax - 12) walkDir = -1;
                else walkDir = Math.random() < 0.5 ? -1 : 1;
            } else {
                if (petX < minX + 100) walkDir = 1;
                else if (petX > maxX - 100) walkDir = -1;
                else walkDir = Math.random() < 0.5 ? -1 : 1;
            }
            facingLeft = walkDir < 0;
            stateTimeLeft = 2.5 + Math.random() * 4.5;
        } else if (r < 0.72) {
            behaviorState = "sit";
            vx = 0;
            stateTimeLeft = 3.0 + Math.random() * 4.5;
        } else if (r < 0.88) {
            behaviorState = "idle";
            vx = 0;
            stateTimeLeft = 2.5 + Math.random() * 3.5;
        } else {
            behaviorState = "sleep";
            vx = 0;
            stateTimeLeft = 8.0 + Math.random() * 10.0;
            showSpeech(pickPhrase("sleep"), 1800);
        }
    }

    // Click-outside backdrop when right-click menu is open
    MouseArea {
        anchors.fill: parent
        enabled: overlay.menuOpen
        acceptedButtons: Qt.AllButtons
        onPressed: overlay.menuOpen = false
    }

    // Floating particles layer (pixel-art hearts, Zzz, sparkles)
    Repeater {
        model: ListModel { id: particlesModel }
        delegate: Image {
            required property real px
            required property real py
            required property string kind
            required property real age
            required property real maxAge

            x: Math.round(px - width / 2)
            y: Math.round(py - height / 2)
            width: Math.round(16 * Math.max(1.5, overlay.spriteScale * 0.65))
            height: width
            source: overlay.assetsDirUrl + "/" + kind + ".png"
            smooth: false
            mipmap: false
            opacity: Math.max(0, Math.min(1, 1.0 - (age / maxAge) * (age / maxAge)))
        }
    }

    // Dropped treat item
    Image {
        id: treatVisual
        visible: overlay.treatActive
        x: Math.round(overlay.treatX)
        y: Math.round(overlay.treatY)
        width: overlay.treatSize
        height: overlay.treatSize
        source: overlay.pack.treatUrl || (overlay.assetsDirUrl + "/fish.png")
        smooth: false
        mipmap: false
    }

    // Hover stats HUD above pet
    PetStatsHud {
        id: statsHud
        petName: overlay.displayName
        breedName: overlay.activeBreed.name || ""
        moodText: overlay.moodText
        accentColor: overlay.resolvedAccent
        hunger: overlay.hunger
        happiness: overlay.happiness
        energy: overlay.energy
        shown: overlay.petHovered && !overlay.isDragging && !overlay.menuOpen && !overlay.speechVisible

        x: Math.max(overlay.minX + 8, Math.min(overlay.width - width - 10, overlay.petX + overlay.petW / 2 - width / 2))
        y: Math.max(overlay.minY + 8, overlay.petY - height - 8)
    }

    // Minimal speech bubble
    Rectangle {
        id: speechBubble
        opacity: overlay.speechVisible && !overlay.menuOpen ? 1.0 : 0.0
        visible: opacity > 0.01
        radius: 10
        color: "#ee1e1e2e"
        border.width: 1
        border.color: overlay.resolvedAccent
        width: speechLbl.implicitWidth + 18
        height: speechLbl.implicitHeight + 10

        x: Math.max(overlay.minX + 8, Math.min(overlay.width - width - 10, overlay.petX + overlay.petW / 2 - width / 2))
        y: Math.max(overlay.minY + 8, overlay.petY - height - 8)

        Behavior on opacity {
            NumberAnimation { duration: 150 }
        }

        Text {
            id: speechLbl
            anchors.centerIn: parent
            text: overlay.speechText
            color: "#cdd6f4"
            font.pixelSize: 12
            font.bold: true
        }
    }

    // Main Pet Sprite + Hitbox
    Item {
        id: petHitbox
        x: Math.round(overlay.petX)
        y: Math.round(overlay.petY)
        width: overlay.petW
        height: overlay.petH

        SpriteAnimator {
            id: animator
            anchors.fill: parent
            spriteUrl: overlay.resolvedSpriteUrl
            frameWidth: overlay.frameW
            frameHeight: overlay.frameH
            spriteScale: overlay.spriteScale
            animations: overlay.pack.animations
            currentAnimation: overlay.currentAnimName
            facingLeft: overlay.facingLeft
        }

        MouseArea {
            id: petMouse
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            cursorShape: overlay.isDragging ? Qt.ClosedHandCursor : Qt.OpenHandCursor

            onEntered: overlay.petHovered = true
            onExited: overlay.petHovered = false

            onPressed: function(mouse) {
                if (mouse.button === Qt.RightButton) {
                    overlay.menuOpen = !overlay.menuOpen;
                    return;
                }
                if (mouse.button === Qt.LeftButton) {
                    overlay.menuOpen = false;
                    const pt = petHitbox.mapToItem(overlay.contentItem, mouse.x, mouse.y);
                    overlay.pointerHeld = true;
                    overlay.isDragging = false;
                    overlay.pressScreenX = pt.x;
                    overlay.pressScreenY = pt.y;
                    overlay.grabOffsetX = mouse.x;
                    overlay.grabOffsetY = mouse.y;
                    overlay.lastDragX = pt.x;
                    overlay.lastDragY = pt.y;
                    overlay.lastDragMs = Date.now();
                    overlay.dragVx = 0;
                    overlay.dragVy = 0;
                }
            }

            onPositionChanged: function(mouse) {
                if (!overlay.pointerHeld) return;
                const pt = petHitbox.mapToItem(overlay.contentItem, mouse.x, mouse.y);
                const movedDist = Math.hypot(pt.x - overlay.pressScreenX, pt.y - overlay.pressScreenY);

                if (!overlay.isDragging && movedDist >= 7) {
                    overlay.isDragging = true;
                    overlay.currentLedge = null;
                    overlay.targetLedge = null;
                    overlay.climbingWidget = null;
                    overlay.isJumping = false;
                    overlay.isClimbJump = false;
                    overlay.behaviorState = "drag";
                    overlay.vx = 0;
                    overlay.vy = 0;
                    overlay.onGround = false;
                    overlay.showSpeech(overlay.pickPhrase("drag"), 1600);
                }

                if (overlay.isDragging) {
                    const now = Date.now();
                    const dt = Math.max(0.004, (now - overlay.lastDragMs) / 1000.0);
                    const instVx = (pt.x - overlay.lastDragX) / dt;
                    const instVy = (pt.y - overlay.lastDragY) / dt;
                    overlay.dragVx = Math.max(-1350, Math.min(1350, overlay.dragVx * 0.55 + instVx * 0.45));
                    overlay.dragVy = Math.max(-1350, Math.min(1350, overlay.dragVy * 0.55 + instVy * 0.45));
                    overlay.lastDragX = pt.x;
                    overlay.lastDragY = pt.y;
                    overlay.lastDragMs = now;

                    if (Math.abs(instVx) > 25) {
                        overlay.facingLeft = instVx < 0;
                    }

                    overlay.petX = Math.max(overlay.minX, Math.min(overlay.maxX, pt.x - overlay.grabOffsetX));
                    overlay.petY = Math.max(overlay.minY, Math.min(overlay.floorY, pt.y - overlay.grabOffsetY));
                }
            }

            onReleased: function(mouse) {
                if (mouse.button !== Qt.LeftButton) return;
                const wasDragging = overlay.isDragging;
                overlay.pointerHeld = false;
                overlay.isDragging = false;

                if (wasDragging) {
                    overlay.lastClimbedWidgetId = "";
                    if (overlay.effectiveClimbEdges && Math.abs(overlay.dragVx) < 260 && overlay.petY < overlay.floorY - 40) {
                        if (overlay.petX <= overlay.minX + 12) {
                            overlay.startWallClimb(-1);
                            return;
                        }
                        if (overlay.petX >= overlay.maxX - 12) {
                            overlay.startWallClimb(1);
                            return;
                        }
                        const ledges = overlay.activeLedges;
                        for (let i = 0; i < ledges.length; i++) {
                            const lg = ledges[i];
                            if (lg.climbOnly
                                && Math.abs(overlay.petX - lg.gripX) <= overlay.petW * 0.65
                                && overlay.petY >= lg.gripTopY - 12
                                && overlay.petY <= lg.gripBottomY + 24) {
                                overlay.startWidgetClimb(lg);
                                return;
                            }
                        }
                    }
                    overlay.vx = overlay.dragVx;
                    overlay.vy = overlay.dragVy;
                    overlay.isJumping = false;
                    overlay.isClimbJump = false;
                    overlay.onGround = (overlay.petY >= overlay.floorY - 1 && overlay.vy >= 0);
                    overlay.behaviorState = "idle";
                    overlay.stateTimeLeft = 1.6;
                } else {
                    overlay.giveHeadpats();
                }
            }

            onDoubleClicked: function(mouse) {
                if (mouse.button === Qt.LeftButton) {
                    overlay.startZoomies();
                }
            }
        }
    }

    // Right-click companion care, breed & customization menu
    PetContextMenu {
        id: contextMenu
        visible: overlay.menuOpen
        pack: overlay.pack
        breedId: overlay.activeBreed.id || ""
        breedName: overlay.activeBreed.name || ""
        displayName: overlay.displayName
        accentColor: overlay.resolvedAccent
        availablePacks: overlay.availablePacks
        activePackIds: overlay.activePackIds
        hunger: overlay.hunger
        happiness: overlay.happiness
        energy: overlay.energy
        moodText: overlay.moodText
        isSleeping: overlay.behaviorState === "sleep"
        stayPut: overlay.stayPut
        alwaysOnTop: overlay.alwaysOnTop
        climbEdges: overlay.climbEdges
        jumpWidgets: overlay.jumpWidgets
        spriteScale: overlay.spriteScale
        totalPets: overlay.totalPets
        maxPets: overlay.maxPets

        x: {
            const preferredRight = overlay.petX + overlay.petW + 10;
            const preferredLeft = overlay.petX - width - 10;
            if (preferredRight + width <= overlay.width - 10) return preferredRight;
            if (preferredLeft >= overlay.minX + 8) return preferredLeft;
            return Math.max(overlay.minX + 8, Math.min(overlay.width - width - 10, overlay.petX));
        }
        y: Math.max(overlay.minY + 12, Math.min(overlay.height - height - 12, overlay.petY + overlay.petH - height))

        onPetRequested: overlay.giveHeadpats()
        onFeedRequested: overlay.dropTreat()
        onSleepToggleRequested: overlay.toggleSleep()
        onPlayRequested: overlay.startZoomies()
        onClimbRequested: overlay.startClimbOrJump()
        onOpenCustomizationRequested: overlay.openCustomizationRequested()
        onRenameCommitted: function(newName) { overlay.renamePet(newName); }
        onBreedSelected: function(bId) { overlay.selectBreed(bId); }
        onSwitchPackRequested: function(id) { overlay.switchPack(id); }
        onSpawnPackRequested: function(id) { overlay.spawnPackRequested(id); }
        onReloadPacksRequested: overlay.reloadPacksRequested()
        onScaleSelected: function(sc) {
            overlay.spriteScale = sc;
            if (overlay.petY > overlay.floorY) overlay.petY = overlay.floorY;
            overlay.emitSnapshot();
        }
        onStayPutToggled: {
            overlay.stayPut = !overlay.stayPut;
            if (overlay.stayPut && (overlay.behaviorState === "walk" || overlay.behaviorState === "climb" || overlay.behaviorState === "seek_widget")) {
                overlay.behaviorState = "sit";
                overlay.targetLedge = null;
                overlay.vx = 0;
            }
            overlay.emitSnapshot();
        }
        onLayerToggled: {
            overlay.alwaysOnTop = !overlay.alwaysOnTop;
            overlay.showSpeech(overlay.alwaysOnTop ? "above windows!" : "chilling on desktop~", 1800);
            overlay.emitSnapshot();
        }
        onClimbEdgesToggled: {
            overlay.climbEdges = !overlay.climbEdges;
            if (!overlay.climbEdges && overlay.behaviorState === "climb") {
                overlay.climbingWidget = null;
                overlay.behaviorState = "idle";
                overlay.onGround = false;
            }
            overlay.emitSnapshot();
        }
        onJumpWidgetsToggled: {
            overlay.jumpWidgets = !overlay.jumpWidgets;
            if (!overlay.jumpWidgets && (overlay.currentLedge !== null || overlay.climbingWidget !== null)) {
                overlay.currentLedge = null;
                overlay.targetLedge = null;
                overlay.climbingWidget = null;
                if (overlay.behaviorState === "climb") overlay.behaviorState = "idle";
                overlay.onGround = false;
            }
            overlay.emitSnapshot();
        }
        onDismissPetRequested: overlay.dismissRequested(overlay.petInstanceId)
        onQuitRequested: overlay.quitRequested()
        onCloseRequested: overlay.menuOpen = false
    }

    // Speech auto-hide timer
    Timer {
        id: speechTimer
        interval: 2200
        repeat: false
        onTriggered: overlay.speechVisible = false
    }

    // 60 FPS physics, smart widget seeking, wall climbing, AI & particle loop
    Timer {
        interval: 16
        running: true
        repeat: true
        onTriggered: {
            const dt = 0.016;
            const gravity = 1480.0;

            // 1. Floating particles
            for (let i = particlesModel.count - 1; i >= 0; i--) {
                const p = particlesModel.get(i);
                const nextAge = p.age + dt;
                if (nextAge >= p.maxAge) {
                    particlesModel.remove(i);
                } else {
                    const sway = Math.sin(nextAge * 5.0 + p.phase) * 7.0;
                    particlesModel.setProperty(i, "age", nextAge);
                    particlesModel.setProperty(i, "py", p.py - p.speedY * dt);
                    particlesModel.setProperty(i, "px", p.baseX + sway);
                }
            }

            // 2. Dropped treat physics
            if (overlay.treatActive) {
                const treatFloor = Math.max(overlay.minY, overlay.height - ((overlay.reservedInsets && overlay.reservedInsets.length >= 4) ? overlay.reservedInsets[3] : 0) - overlay.treatSize - 4);
                overlay.treatVy += gravity * 0.85 * dt;
                overlay.treatX += overlay.treatVx * dt;
                overlay.treatY += overlay.treatVy * dt;

                if (overlay.treatX < overlay.minX + 12) {
                    overlay.treatX = overlay.minX + 12;
                    overlay.treatVx = Math.abs(overlay.treatVx) * 0.5;
                } else if (overlay.treatX > overlay.maxX + overlay.petW - overlay.treatSize - 12) {
                    overlay.treatX = overlay.maxX + overlay.petW - overlay.treatSize - 12;
                    overlay.treatVx = -Math.abs(overlay.treatVx) * 0.5;
                }

                if (overlay.treatY >= treatFloor) {
                    overlay.treatY = treatFloor;
                    if (Math.abs(overlay.treatVy) > 90) {
                        overlay.treatVy = -overlay.treatVy * 0.35;
                        overlay.treatVx *= 0.7;
                    } else {
                        overlay.treatVy = 0;
                        overlay.treatVx *= 0.8;
                    }
                }
            }

            // 3. Pet physics & behavior
            if (overlay.isDragging || !overlay.initializedPos) {
                return;
            }

            if (overlay.currentLedge !== null) {
                let stillThere = null;
                const ledges = overlay.activeLedges;
                for (let i = 0; i < ledges.length; i++) {
                    if (ledges[i].id === overlay.currentLedge.id) {
                        stillThere = ledges[i];
                        break;
                    }
                }
                if (!stillThere) {
                    overlay.currentLedge = null;
                    overlay.onGround = false;
                } else {
                    overlay.currentLedge = stillThere;
                    if (overlay.onGround) {
                        overlay.petY = stillThere.standY;
                    }
                }
            }

            // 3a. Wall-climbing & top-widget side-climbing state (cat-only: strictly climb -> jump)
            if (overlay.behaviorState === "climb") {
                const climbSpeed = 96.0;
                if (overlay.climbingWidget !== null) {
                    let stillWidget = null;
                    const ledges = overlay.activeLedges;
                    for (let i = 0; i < ledges.length; i++) {
                        if (ledges[i].id === overlay.climbingWidget.id && ledges[i].climbOnly) {
                            stillWidget = ledges[i];
                            break;
                        }
                    }
                    if (!stillWidget) {
                        overlay.climbingWidget = null;
                        overlay.behaviorState = "idle";
                        overlay.onGround = false;
                        return;
                    }
                    overlay.climbingWidget = stillWidget;
                    overlay.petX = stillWidget.gripX;
                    overlay.facingLeft = stillWidget.gripFacingLeft;
                    overlay.climbTargetY = stillWidget.gripTopY;
                } else {
                    overlay.petX = overlay.climbSide < 0 ? overlay.minX : overlay.maxX;
                    overlay.facingLeft = overlay.climbSide < 0;
                }

                if (overlay.petY > overlay.climbTargetY + 4) {
                    overlay.petY = Math.max(overlay.minY, overlay.petY - climbSpeed * dt);
                } else {
                    overlay.stateTimeLeft -= dt;
                    if (overlay.stateTimeLeft <= 8.1) {
                        overlay.leapFromWall();
                    }
                }
                return;
            }

            if (overlay.zoomiesLeft > 0) {
                overlay.zoomiesLeft = Math.max(0, overlay.zoomiesLeft - dt);
                if (overlay.onGround && Math.random() < 0.04) {
                    overlay.currentLedge = null;
                    overlay.vy = -260;
                    overlay.onGround = false;
                    overlay.isJumping = true;
                    overlay.isClimbJump = false;
                }
            }

            // 3b. Airborne physics + platformer landing on clocks, widgets & windows
            if (!overlay.onGround) {
                const prevY = overlay.petY;
                overlay.vy += gravity * dt;
                overlay.petY += overlay.vy * dt;
                overlay.petX += overlay.vx * dt;

                if (overlay.petX < overlay.minX) {
                    overlay.petX = overlay.minX;
                    if (overlay.effectiveClimbEdges && overlay.petY < overlay.floorY - 70 && Math.abs(overlay.vx) < 260 && Math.random() < 0.35) {
                        overlay.startWallClimb(-1);
                        return;
                    }
                    overlay.vx = Math.abs(overlay.vx) * 0.55;
                    overlay.facingLeft = false;
                } else if (overlay.petX > overlay.maxX) {
                    overlay.petX = overlay.maxX;
                    if (overlay.effectiveClimbEdges && overlay.petY < overlay.floorY - 70 && Math.abs(overlay.vx) < 260 && Math.random() < 0.35) {
                        overlay.startWallClimb(1);
                        return;
                    }
                    overlay.vx = -Math.abs(overlay.vx) * 0.55;
                    overlay.facingLeft = true;
                }

                if (overlay.petY < overlay.minY) {
                    overlay.petY = overlay.minY;
                    overlay.vy = Math.abs(overlay.vy) * 0.4;
                }

                if (overlay.vy > 0 && overlay.effectiveJumpWidgets && !overlay.treatActive) {
                    const petCenterX = overlay.petX + overlay.petW * 0.5;
                    const ledges = overlay.activeLedges;
                    for (let i = 0; i < ledges.length; i++) {
                        const lg = ledges[i];
                        if (lg.climbOnly) {
                            if (lg.id === overlay.lastClimbedWidgetId) continue;
                            if (Math.abs(overlay.petX - lg.gripX) <= overlay.petW * 0.65
                                && overlay.petY >= lg.gripTopY - 8
                                && overlay.petY <= lg.gripBottomY + 24) {
                                overlay.startWidgetClimb(lg);
                                return;
                            }
                        } else if (petCenterX >= lg.x + 8 && petCenterX <= lg.x + lg.w - 8) {
                            if (prevY <= lg.standY + 18 && overlay.petY >= lg.standY) {
                                overlay.petY = lg.standY;
                                overlay.vy = 0;
                                overlay.vx *= 0.45;
                                overlay.onGround = true;
                                overlay.isJumping = false;
                                overlay.isClimbJump = false;
                                overlay.lastClimbedWidgetId = "";
                                overlay.currentLedge = lg;
                                overlay.behaviorState = "sit";
                                overlay.stateTimeLeft = 3.0 + Math.random() * 4.0;
                                overlay.showSpeech(overlay.pickPhrase("ledge"), 1800);
                                overlay.spawnParticle("sparkle", overlay.petW * 0.5, overlay.petH * 0.85);
                                return;
                            }
                        }
                    }
                }

                if (overlay.petY >= overlay.floorY) {
                    overlay.petY = overlay.floorY;
                    overlay.currentLedge = null;
                    overlay.lastClimbedWidgetId = "";
                    if (Math.abs(overlay.vy) > 220) {
                        overlay.vy = -overlay.vy * 0.34;
                        overlay.vx *= 0.72;
                        overlay.isClimbJump = false;
                        overlay.isJumping = true;
                    } else {
                        overlay.vy = 0;
                        overlay.onGround = true;
                        overlay.isJumping = false;
                        overlay.isClimbJump = false;
                    }
                }
                return;
            }

            // 3c. On-ground / on-ledge behavior
            const baseSpeed = overlay.pack.walkSpeed || 100;

            if (overlay.behaviorState === "seek_widget" && overlay.targetLedge !== null) {
                const tg = overlay.targetLedge;
                if (overlay.climbForTarget) {
                    // Walk to whichever screen edge is closer to this high widget, then climb up!
                    const tgCenter = tg.x + tg.w * 0.5;
                    const wantSide = (tgCenter >= (overlay.minX + overlay.maxX) * 0.5) ? 1 : -1;
                    const wallX = wantSide > 0 ? overlay.maxX : overlay.minX;
                    const dxWall = wallX - overlay.petX;
                    if (Math.abs(dxWall) <= 10) {
                        overlay.startWallClimb(wantSide, Math.max(overlay.minY + 12, tg.standY - 36));
                        return;
                    }
                    const dir = dxWall > 0 ? 1 : -1;
                    overlay.facingLeft = dir < 0;
                    overlay.petX += dir * baseSpeed * 1.35 * dt;
                } else {
                    // Walk within jumping distance of the widget (e.g. Desktop Clock) and hop right on top!
                    const tgCenter = tg.x + tg.w * 0.5;
                    const petCenter = overlay.petX + overlay.petW * 0.5;
                    const dx = tgCenter - petCenter;
                    if (Math.abs(dx) <= 280) {
                        overlay.launchJumpOnto(tg);
                        return;
                    }
                    const dir = dx > 0 ? 1 : -1;
                    overlay.facingLeft = dir < 0;
                    overlay.petX += dir * baseSpeed * 1.3 * dt;
                }
                overlay.stateTimeLeft -= dt;
                if (overlay.stateTimeLeft <= 0) {
                    overlay.targetLedge = null;
                    overlay.chooseNextBehavior();
                }
            } else if (overlay.behaviorState === "chase_treat" && overlay.treatActive) {
                const petCenter = overlay.petX + overlay.petW * 0.5;
                const treatCenter = overlay.treatX + overlay.treatSize * 0.5;
                const dx = treatCenter - petCenter;
                if (Math.abs(dx) <= overlay.petW * 0.42) {
                    overlay.vx = 0;
                    overlay.facingLeft = dx < 0;
                    overlay.behaviorState = "eat";
                    overlay.stateTimeLeft = 2.6;
                    overlay.showSpeech(overlay.pickPhrase("feed"), 2400);
                    overlay.spawnParticle("sparkle", overlay.petW * 0.65, overlay.petH * 0.4);
                } else {
                    const dir = dx > 0 ? 1 : -1;
                    overlay.facingLeft = dir < 0;
                    overlay.petX += dir * baseSpeed * 1.45 * dt;
                }
            } else if (overlay.behaviorState === "eat") {
                overlay.stateTimeLeft -= dt;
                if (Math.random() < 0.05) {
                    overlay.spawnParticle("sparkle", overlay.petW * (overlay.facingLeft ? 0.2 : 0.8), overlay.petH * 0.45);
                }
                if (overlay.stateTimeLeft <= 0) {
                    overlay.treatActive = false;
                    overlay.hunger = overlay.clampStat(overlay.hunger + 34);
                    overlay.happiness = overlay.clampStat(overlay.happiness + 14);
                    overlay.energy = overlay.clampStat(overlay.energy + 8);
                    overlay.behaviorState = "happy";
                    overlay.stateTimeLeft = 1.6;
                    overlay.vy = -210;
                    overlay.onGround = false;
                    overlay.isJumping = true;
                    overlay.isClimbJump = false;
                    overlay.spawnParticle("heart", overlay.petW * 0.5, overlay.petH * 0.15);
                    overlay.emitSnapshot();
                }
            } else if (overlay.behaviorState === "walk") {
                const speedMult = overlay.zoomiesLeft > 0 ? 2.15 : 1.0;
                overlay.petX += overlay.walkDir * baseSpeed * speedMult * dt;
                overlay.facingLeft = overlay.walkDir < 0;

                if (overlay.currentLedge !== null) {
                    const lxMin = Math.max(overlay.minX, overlay.currentLedge.x);
                    const lxMax = Math.min(overlay.maxX, overlay.currentLedge.x + overlay.currentLedge.w - overlay.petW);
                    if (overlay.petX <= lxMin) {
                        overlay.petX = lxMin;
                        overlay.walkDir = 1;
                        overlay.facingLeft = false;
                    } else if (overlay.petX >= lxMax) {
                        overlay.petX = lxMax;
                        overlay.walkDir = -1;
                        overlay.facingLeft = true;
                    }
                } else {
                    if (overlay.petX <= overlay.minX + 4) {
                        overlay.petX = overlay.minX + 4;
                        if (overlay.effectiveClimbEdges && !overlay.stayPut && Math.random() < 0.45) {
                            overlay.startWallClimb(-1);
                            return;
                        }
                        overlay.walkDir = 1;
                        overlay.facingLeft = false;
                    } else if (overlay.petX >= overlay.maxX - 4) {
                        overlay.petX = overlay.maxX - 4;
                        if (overlay.effectiveClimbEdges && !overlay.stayPut && Math.random() < 0.45) {
                            overlay.startWallClimb(1);
                            return;
                        }
                        overlay.walkDir = -1;
                        overlay.facingLeft = true;
                    }
                }

                overlay.stateTimeLeft -= dt;
                if (overlay.stateTimeLeft <= 0) {
                    overlay.chooseNextBehavior();
                }
            } else {
                if (Math.abs(overlay.vx) > 6) {
                    overlay.petX += overlay.vx * dt;
                    overlay.vx *= 0.86;
                    overlay.petX = Math.max(overlay.minX, Math.min(overlay.maxX, overlay.petX));
                } else {
                    overlay.vx = 0;
                }

                overlay.stateTimeLeft -= dt;
                if (overlay.stateTimeLeft <= 0) {
                    overlay.chooseNextBehavior();
                }
            }
        }
    }

    // Sleep Zzz emitter
    Timer {
        interval: 1200
        running: overlay.behaviorState === "sleep"
        repeat: true
        onTriggered: {
            overlay.spawnParticle("zzz", overlay.petW * (overlay.facingLeft ? 0.25 : 0.75), overlay.petH * 0.22);
        }
    }

    // Gentle companion care stat tick (every 12s)
    Timer {
        interval: 12000
        running: true
        repeat: true
        onTriggered: {
            overlay.hunger = overlay.clampStat(overlay.hunger - 0.55);
            if (overlay.behaviorState === "sleep") {
                overlay.energy = overlay.clampStat(overlay.energy + 3.2);
                if (overlay.energy >= 98) {
                    overlay.behaviorState = "idle";
                    overlay.stateTimeLeft = 3.0;
                    overlay.showSpeech(overlay.pickPhrase("wake"), 2000);
                }
            } else {
                overlay.energy = overlay.clampStat(overlay.energy - 0.35);
            }

            if (overlay.hunger < 22) {
                overlay.happiness = overlay.clampStat(overlay.happiness - 0.6);
                if (overlay.behaviorState !== "sleep" && Math.random() < 0.35) {
                    overlay.showSpeech(overlay.pickPhrase("hungry"), 2400);
                }
            } else {
                overlay.happiness = overlay.clampStat(overlay.happiness - 0.18);
            }

            overlay.emitSnapshot();
        }
    }
}
