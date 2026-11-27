pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import "./components"

ShellRoot {
    id: appRoot

    property var availablePacks: []
    property var pets: [
        {
            packId: "cat",
            breedId: "ginger",
            customName: "",
            spriteScale: 3,
            stayPut: false,
            alwaysOnTop: false,
            climbEdges: true,
            jumpWidgets: true,
            hunger: 85,
            happiness: 88,
            energy: 92
        }
    ]
    property int selectedIndex: 0
    property string previewAnim: "idle"
    property string searchQuery: ""
    property var detectedWidgetNames: []
    property int detectedWindows: 0
    property string toastMessage: ""

    readonly property var currentPet: {
        if (pets && pets.length > 0) {
            const idx = Math.max(0, Math.min(pets.length - 1, selectedIndex));
            return pets[idx];
        }
        return {
            packId: "cat",
            breedId: "ginger",
            customName: "",
            spriteScale: 3,
            stayPut: false,
            alwaysOnTop: false,
            climbEdges: true,
            jumpWidgets: true,
            hunger: 85,
            happiness: 88,
            energy: 92
        };
    }

    readonly property var currentPack: {
        const pid = currentPet.packId || "cat";
        for (let i = 0; i < availablePacks.length; i++) {
            if (availablePacks[i].id === pid) return availablePacks[i];
        }
        return availablePacks.length > 0 ? availablePacks[0] : ({
            id: "cat",
            name: "Mochi",
            species: "Cat",
            spriteUrl: "file://" + Quickshell.shellPath("pets/cat/spritesheet.png"),
            frameWidth: 32,
            frameHeight: 32,
            canClimb: true,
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
            }
        });
    }

    readonly property bool currentCanClimb: (currentPack && currentPack.canClimb !== undefined)
        ? (currentPack.canClimb === true)
        : ((currentPack && currentPack.id) !== "dog")

    readonly property var previewAnimList: {
        const order = currentCanClimb
            ? ["idle", "walk", "sit", "sleep", "happy", "eat", "jump", "fall", "climb", "drag"]
            : ["idle", "walk", "sit", "sleep", "happy", "eat", "jump", "fall", "drag"];
        const anims = (currentPack && currentPack.animations) ? currentPack.animations : {};
        const out = [];
        for (let i = 0; i < order.length; i++) {
            if (anims[order[i]] !== undefined || order[i] === "idle") {
                out.push(order[i]);
            }
        }
        return out;
    }

    onCurrentCanClimbChanged: {
        if (!currentCanClimb && previewAnim === "climb") {
            previewAnim = "idle";
        }
    }

    readonly property var currentBreed: {
        const breeds = (currentPack && Array.isArray(currentPack.breeds)) ? currentPack.breeds : [];
        const want = currentPet.breedId || (currentPack ? currentPack.defaultBreed : "") || "";
        for (let i = 0; i < breeds.length; i++) {
            if (breeds[i].id === want) return breeds[i];
        }
        return breeds.length > 0 ? breeds[0] : ({
            id: "default",
            name: "Classic",
            swatch: currentPack.accentColor || "#f2994a",
            accentColor: currentPack.accentColor || "#f2994a",
            spriteUrl: currentPack.spriteUrl || ""
        });
    }

    readonly property color accent: currentBreed.accentColor || (currentPack && currentPack.accentColor) || "#f2994a"
    readonly property string displayName: {
        const cn = (currentPet.customName || "").trim();
        return cn.length > 0 ? cn : (currentPack.name || "Companion");
    }

    readonly property string widgetSummary: {
        if (!detectedWidgetNames || detectedWidgetNames.length === 0) return "No widgets detected yet";
        return detectedWidgetNames.length + " detected: " + detectedWidgetNames.join(", ");
    }

    function matchesSearch(keywords) {
        const q = searchQuery.trim().toLowerCase();
        if (q.length === 0) return true;
        return keywords.toLowerCase().indexOf(q) !== -1;
    }

    function showToast(msg) {
        toastMessage = msg;
        toastTimer.restart();
    }

    function isPackActive(packId) {
        for (let i = 0; i < pets.length; i++) {
            if (pets[i].packId === packId) return true;
        }
        return false;
    }

    function findPackIndex(packId) {
        for (let i = 0; i < pets.length; i++) {
            if (pets[i].packId === packId) return i;
        }
        return -1;
    }

    function saveState() {
        const payload = JSON.stringify({ version: 1, pets: pets });
        stateSaver.command = ["python3", Quickshell.shellPath("scripts/state_store.py"), "save", payload];
        stateSaver.running = true;
    }

    function updateCurrentPet(patch, toast) {
        const copy = [];
        for (let i = 0; i < pets.length; i++) {
            if (i === selectedIndex) {
                copy.push(Object.assign({}, pets[i], patch));
            } else {
                copy.push(pets[i]);
            }
        }
        pets = copy;
        saveState();
        if (toast) showToast(toast);
    }

    function selectOrSwitchPack(packId) {
        const existingIdx = findPackIndex(packId);
        if (existingIdx !== -1) {
            selectedIndex = existingIdx;
            nameInput.text = pets[existingIdx].customName || "";
            return;
        }
        updateCurrentPet({ packId: packId, breedId: "" }, "Switched to " + packId);
    }

    function togglePackOnDesktop(packId) {
        const idx = findPackIndex(packId);
        if (idx !== -1) {
            if (pets.length <= 1) {
                showToast("Keep at least 1 pet on the desktop");
                return;
            }
            const next = pets.filter(function(_, i) { return i !== idx; });
            pets = next;
            selectedIndex = Math.max(0, Math.min(selectedIndex, next.length - 1));
            nameInput.text = pets[selectedIndex].customName || "";
            saveState();
            showToast("Removed from desktop");
        } else {
            const added = {
                packId: packId,
                breedId: "",
                customName: "",
                spriteScale: currentPet.spriteScale || 3,
                stayPut: false,
                alwaysOnTop: currentPet.alwaysOnTop === true,
                climbEdges: currentPet.climbEdges !== false,
                jumpWidgets: currentPet.jumpWidgets !== false,
                hunger: 85,
                happiness: 88,
                energy: 92
            };
            pets = pets.concat([added]);
            selectedIndex = pets.length - 1;
            nameInput.text = "";
            saveState();
            showToast("Added companion to desktop");
        }
    }

    function triggerLiveAction(actionName, label) {
        const payload = JSON.stringify({ action: actionName, petIndex: selectedIndex });
        actionSender.command = ["python3", Quickshell.shellPath("scripts/state_store.py"), "trigger", payload];
        actionSender.running = true;
        showToast(label);
    }

    Timer {
        id: toastTimer
        interval: 2200
        repeat: false
        onTriggered: appRoot.toastMessage = ""
    }

    Process {
        id: packLoader
        command: ["python3", Quickshell.shellPath("scripts/discover_packs.py")]
        running: true
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const parsed = JSON.parse(this.text || "[]");
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        appRoot.availablePacks = parsed;
                    }
                } catch (e) {}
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
                    const data = JSON.parse(this.text || "{}");
                    if (Array.isArray(data.pets) && data.pets.length > 0) {
                        appRoot.pets = data.pets;
                        appRoot.selectedIndex = 0;
                        nameInput.text = data.pets[0].customName || "";
                    }
                } catch (e) {}
            }
        }
    }

    Process {
        id: surfaceProbe
        command: ["python3", Quickshell.shellPath("scripts/hypr_surfaces.py")]
        running: true
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const data = JSON.parse(this.text || "{}");
                    const names = [];
                    if (Array.isArray(data.widgets)) {
                        for (let i = 0; i < data.widgets.length; i++) {
                            names.push(data.widgets[i].name || "Widget");
                        }
                    }
                    appRoot.detectedWidgetNames = names;
                    appRoot.detectedWindows = Array.isArray(data.windows) ? data.windows.length : 0;
                } catch (e) {}
            }
        }
    }

    Process { id: stateSaver; running: false }
    Process { id: actionSender; running: false }

    FloatingWindow {
        id: win
        title: "Pet Customization"
        implicitWidth: 580
        implicitHeight: 760
        minimumSize: Qt.size(460, 540)
        color: "#11111b"

        onClosed: Qt.quit()

        component SectionCard: Rectangle {
            id: card
            property string title: ""
            property string subtitle: ""
            default property alias body: bodyCol.data

            Layout.fillWidth: true
            implicitHeight: cardCol.implicitHeight + 24
            radius: 14
            color: "#181825"
            border.width: 1
            border.color: "#2acdd6f4"

            ColumnLayout {
                id: cardCol
                anchors {
                    fill: parent
                    margins: 12
                }
                spacing: 10

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 2
                    visible: card.title.length > 0

                    Text {
                        text: card.title
                        color: "#cdd6f4"
                        font.pixelSize: 13
                        font.bold: true
                    }
                    Text {
                        text: card.subtitle
                        color: "#9399b2"
                        font.pixelSize: 11
                        visible: card.subtitle.length > 0
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }
                }

                ColumnLayout {
                    id: bodyCol
                    Layout.fillWidth: true
                    spacing: 8
                }
            }
        }

        component ToggleRow: Rectangle {
            id: trow
            property string title: ""
            property string description: ""
            property bool checked: false
            signal toggled()

            Layout.fillWidth: true
            implicitHeight: Math.max(46, trLayout.implicitHeight + 14)
            radius: 10
            color: trMa.containsMouse ? "#24313244" : "#1e1e2e"
            border.width: 1
            border.color: trow.checked ? Qt.rgba(appRoot.accent.r, appRoot.accent.g, appRoot.accent.b, 0.45) : "#1ecdd6f4"

            RowLayout {
                id: trLayout
                anchors {
                    fill: parent
                    leftMargin: 12
                    rightMargin: 12
                }
                spacing: 10

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 2
                    Text {
                        text: trow.title
                        color: "#cdd6f4"
                        font.pixelSize: 12
                        font.bold: true
                    }
                    Text {
                        text: trow.description
                        color: "#9399b2"
                        font.pixelSize: 10
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }
                }

                Rectangle {
                    Layout.preferredWidth: 42
                    Layout.preferredHeight: 22
                    radius: 11
                    color: trow.checked ? appRoot.accent : "#313244"

                    Rectangle {
                        width: 16
                        height: 16
                        radius: 8
                        y: 3
                        x: trow.checked ? 23 : 3
                        color: "#11111b"
                        Behavior on x { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
                    }
                }
            }

            MouseArea {
                id: trMa
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: trow.toggled()
            }
        }

        component PillButton: Rectangle {
            id: pbtn
            property string label: ""
            property bool active: false
            signal clicked()

            implicitWidth: plbl.implicitWidth + 20
            implicitHeight: 30
            radius: 8
            color: pbtn.active
                ? Qt.rgba(appRoot.accent.r, appRoot.accent.g, appRoot.accent.b, 0.28)
                : (pMa.containsMouse ? "#2a313244" : "#1e1e2e")
            border.width: 1
            border.color: pbtn.active ? appRoot.accent : "#2acdd6f4"

            Text {
                id: plbl
                anchors.centerIn: parent
                text: pbtn.label
                color: pbtn.active ? appRoot.accent : "#cdd6f4"
                font.pixelSize: 11
                font.bold: pbtn.active
            }

            MouseArea {
                id: pMa
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: pbtn.clicked()
            }
        }

        ColumnLayout {
            anchors {
                fill: parent
                margins: 16
            }
            spacing: 12

            // Header
            RowLayout {
                Layout.fillWidth: true
                spacing: 10

                Rectangle {
                    Layout.preferredWidth: 10
                    Layout.preferredHeight: 28
                    radius: 5
                    color: appRoot.accent
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1
                    Text {
                        text: "Pet Customization"
                        color: "#cdd6f4"
                        font.pixelSize: 18
                        font.bold: true
                    }
                    Text {
                        text: "HyprPet - Desktop Companion Settings (Hyprland & GNOME)"
                        color: "#9399b2"
                        font.pixelSize: 11
                    }
                }

                Rectangle {
                    visible: appRoot.toastMessage.length > 0
                    radius: 8
                    color: "#28a6e3a1"
                    border.width: 1
                    border.color: "#66a6e3a1"
                    implicitWidth: toastLbl.implicitWidth + 16
                    implicitHeight: 26

                    Text {
                        id: toastLbl
                        anchors.centerIn: parent
                        text: appRoot.toastMessage
                        color: "#a6e3a1"
                        font.pixelSize: 11
                        font.bold: true
                    }
                }
            }

            // In-app search bar filtering all customization contents
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: 38
                radius: 10
                color: "#181825"
                border.width: 1
                border.color: searchInput.activeFocus ? appRoot.accent : "#33cdd6f4"

                RowLayout {
                    anchors {
                        fill: parent
                        leftMargin: 12
                        rightMargin: 10
                    }
                    spacing: 8

                    Text {
                        text: "Search:"
                        font.pixelSize: 11
                        font.bold: true
                        color: "#9399b2"
                    }

                    TextInput {
                        id: searchInput
                        Layout.fillWidth: true
                        color: "#cdd6f4"
                        font.pixelSize: 13
                        selectionColor: appRoot.accent
                        selectedTextColor: "#11111b"
                        clip: true
                        onTextChanged: appRoot.searchQuery = text

                        Text {
                            anchors.verticalCenter: parent.verticalCenter
                            text: "name, breed, color, cat, dog, clock, widgets, climbing, size..."
                            color: "#6c7086"
                            font.pixelSize: 12
                            visible: searchInput.text.length === 0
                        }
                    }

                    Text {
                        visible: searchInput.text.length > 0
                        text: "Clear"
                        color: "#a6adc8"
                        font.pixelSize: 11
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: searchInput.text = ""
                        }
                    }
                }
            }

            // Scrollable customization contents
            Flickable {
                Layout.fillWidth: true
                Layout.fillHeight: true
                contentWidth: width
                contentHeight: contentColumn.implicitHeight + 12
                clip: true
                boundsBehavior: Flickable.StopAtBounds

                ColumnLayout {
                    id: contentColumn
                    width: parent.width
                    spacing: 12

                    // Live Animated Preview Banner
                    Rectangle {
                        visible: appRoot.matchesSearch("preview animation sprite mood idle walk sit sleep happy eat jump fall drag climb cat dog breed color " + appRoot.displayName + " " + appRoot.currentBreed.name)
                        Layout.fillWidth: true
                        implicitHeight: previewRow.implicitHeight + 24
                        radius: 14
                        color: "#181825"
                        border.width: 1
                        border.color: Qt.rgba(appRoot.accent.r, appRoot.accent.g, appRoot.accent.b, 0.45)

                        RowLayout {
                            id: previewRow
                            anchors {
                                fill: parent
                                margins: 12
                            }
                            spacing: 14

                            Rectangle {
                                Layout.preferredWidth: 112
                                Layout.preferredHeight: 112
                                radius: 12
                                color: "#11111b"
                                border.width: 1
                                border.color: "#22cdd6f4"

                                SpriteAnimator {
                                    anchors.centerIn: parent
                                    spriteUrl: appRoot.currentBreed.spriteUrl || appRoot.currentPack.spriteUrl || ""
                                    frameWidth: appRoot.currentPack.frameWidth || 32
                                    frameHeight: appRoot.currentPack.frameHeight || 32
                                    spriteScale: 3
                                    animations: appRoot.currentPack.animations
                                    currentAnimation: appRoot.previewAnim
                                }
                            }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 6

                                RowLayout {
                                    Layout.fillWidth: true
                                    Text {
                                        text: appRoot.displayName
                                        color: "#cdd6f4"
                                        font.pixelSize: 16
                                        font.bold: true
                                        Layout.fillWidth: true
                                    }
                                    Text {
                                        text: appRoot.currentPet.alwaysOnTop ? "Above Apps" : "Desktop Layer"
                                        color: appRoot.currentPet.alwaysOnTop ? "#f9e2af" : "#89b4fa"
                                        font.pixelSize: 11
                                        font.bold: true
                                    }
                                }

                                Text {
                                    text: (appRoot.currentPack.species || "Pet") + " - " + (appRoot.currentBreed.name || "Classic")
                                    color: "#bac2de"
                                    font.pixelSize: 11
                                }

                                Text {
                                    text: appRoot.currentCanClimb
                                        ? ("Widgets: " + appRoot.widgetSummary)
                                        : "Grounded companion (zoomies & playful hops; climbing is cat-only)"
                                    color: "#9399b2"
                                    font.pixelSize: 10
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }

                                Flow {
                                    Layout.fillWidth: true
                                    spacing: 5
                                    Repeater {
                                        model: appRoot.previewAnimList
                                        delegate: PillButton {
                                            id: animChip
                                            required property string modelData
                                            label: animChip.modelData
                                            active: appRoot.previewAnim === animChip.modelData
                                            implicitHeight: 24
                                            onClicked: appRoot.previewAnim = animChip.modelData
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Active Pet Slot Tabs (when multiple pets are on desktop)
                    RowLayout {
                        visible: appRoot.pets.length > 1
                        Layout.fillWidth: true
                        spacing: 6

                        Text {
                            text: "Editing:"
                            color: "#9399b2"
                            font.pixelSize: 11
                        }

                        Repeater {
                            model: appRoot.pets
                            delegate: PillButton {
                                id: slotTab
                                required property var modelData
                                required property int index
                                label: (slotTab.modelData.customName && slotTab.modelData.customName.length > 0)
                                    ? slotTab.modelData.customName
                                    : (slotTab.modelData.packId === "dog" ? "Dog" : "Cat")
                                active: appRoot.selectedIndex === slotTab.index
                                onClicked: {
                                    appRoot.selectedIndex = slotTab.index;
                                    nameInput.text = slotTab.modelData.customName || "";
                                }
                            }
                        }
                    }

                    // 1. Breed & Coat Color Picker
                    SectionCard {
                        visible: appRoot.currentPack && Array.isArray(appRoot.currentPack.breeds) && appRoot.currentPack.breeds.length > 1
                            && appRoot.matchesSearch("breed coat color ginger tabby tuxedo calico siamese russian blue snow white shiba husky black tan golden retriever dalmatian corgi")
                        title: "Breed & Coat Color"
                        subtitle: "Pick a coat color or breed for your " + (appRoot.currentPack.species || "pet") + "."

                        GridLayout {
                            Layout.fillWidth: true
                            columns: 3
                            columnSpacing: 8
                            rowSpacing: 8

                            Repeater {
                                model: (appRoot.currentPack && appRoot.currentPack.breeds) ? appRoot.currentPack.breeds : []
                                delegate: Rectangle {
                                    id: breedCard
                                    required property var modelData
                                    readonly property bool selected: appRoot.currentBreed.id === breedCard.modelData.id

                                    Layout.fillWidth: true
                                    implicitHeight: 42
                                    radius: 10
                                    color: breedCard.selected
                                        ? Qt.rgba(appRoot.accent.r, appRoot.accent.g, appRoot.accent.b, 0.22)
                                        : (bMa.containsMouse ? "#24313244" : "#1e1e2e")
                                    border.width: 1
                                    border.color: breedCard.selected ? appRoot.accent : "#22cdd6f4"

                                    RowLayout {
                                        anchors {
                                            fill: parent
                                            leftMargin: 10
                                            rightMargin: 8
                                        }
                                        spacing: 8

                                        Rectangle {
                                            Layout.preferredWidth: 16
                                            Layout.preferredHeight: 16
                                            radius: 8
                                            color: breedCard.modelData.swatch || "#f2994a"
                                            border.width: 1
                                            border.color: "#88ffffff"
                                        }

                                        Text {
                                            text: breedCard.modelData.name
                                            color: breedCard.selected ? "#ffffff" : "#cdd6f4"
                                            font.pixelSize: 11
                                            font.bold: breedCard.selected
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true
                                        }
                                    }

                                    MouseArea {
                                        id: bMa
                                        anchors.fill: parent
                                        hoverEnabled: true
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: appRoot.updateCurrentPet(
                                            { breedId: breedCard.modelData.id },
                                            "Breed set to " + breedCard.modelData.name
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // 2. Pet Name & Species Picker (Cat / Dog / Custom)
                    SectionCard {
                        visible: appRoot.matchesSearch("name rename pet species cat dog mochi biscuit choose switch companion 1 per desktop")
                        title: "Name & Companion Type"
                        subtitle: "Give your pet a custom name and choose Cat, Dog, or custom packs (max 1 per pet type on desktop)."

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8

                            Rectangle {
                                Layout.fillWidth: true
                                Layout.preferredHeight: 34
                                radius: 8
                                color: "#11111b"
                                border.width: 1
                                border.color: nameInput.activeFocus ? appRoot.accent : "#33cdd6f4"

                                TextInput {
                                    id: nameInput
                                    anchors {
                                        fill: parent
                                        leftMargin: 10
                                        rightMargin: 10
                                    }
                                    verticalAlignment: Text.AlignVCenter
                                    color: "#cdd6f4"
                                    font.pixelSize: 13
                                    maximumLength: 20
                                    clip: true
                                    onAccepted: appRoot.updateCurrentPet({ customName: nameInput.text.trim() }, "Name saved")

                                    Text {
                                        anchors.verticalCenter: parent.verticalCenter
                                        text: "Enter pet name (default: " + (appRoot.currentPack.name || "Mochi") + ")"
                                        color: "#6c7086"
                                        font.pixelSize: 12
                                        visible: nameInput.text.length === 0
                                    }
                                }
                            }

                            PillButton {
                                label: "Save Name"
                                active: true
                                implicitHeight: 34
                                onClicked: appRoot.updateCurrentPet({ customName: nameInput.text.trim() }, "Name updated")
                            }
                        }

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 6

                            Repeater {
                                model: appRoot.availablePacks
                                delegate: Rectangle {
                                    id: packCard
                                    required property var modelData
                                    readonly property bool isCurrent: appRoot.currentPet.packId === packCard.modelData.id
                                    readonly property bool onDesktop: appRoot.isPackActive(packCard.modelData.id)

                                    Layout.fillWidth: true
                                    implicitHeight: 54
                                    radius: 10
                                    color: packCard.isCurrent
                                        ? Qt.rgba(appRoot.accent.r, appRoot.accent.g, appRoot.accent.b, 0.16)
                                        : "#1e1e2e"
                                    border.width: 1
                                    border.color: packCard.isCurrent ? appRoot.accent : "#22cdd6f4"

                                    RowLayout {
                                        anchors {
                                            fill: parent
                                            leftMargin: 10
                                            rightMargin: 10
                                        }
                                        spacing: 10

                                        SpriteAnimator {
                                            spriteUrl: packCard.modelData.spriteUrl || ""
                                            frameWidth: packCard.modelData.frameWidth || 32
                                            frameHeight: packCard.modelData.frameHeight || 32
                                            spriteScale: 1.35
                                            animations: packCard.modelData.animations
                                            currentAnimation: "idle"
                                        }

                                        ColumnLayout {
                                            Layout.fillWidth: true
                                            spacing: 1
                                            Text {
                                                text: packCard.modelData.species || packCard.modelData.name
                                                color: "#cdd6f4"
                                                font.pixelSize: 12
                                                font.bold: true
                                            }
                                            Text {
                                                text: (packCard.modelData.breeds ? packCard.modelData.breeds.length + " breeds - " : "") + (packCard.modelData.custom ? "Custom Pack" : "Bundled")
                                                color: "#9399b2"
                                                font.pixelSize: 10
                                            }
                                        }

                                        PillButton {
                                            label: packCard.isCurrent ? "Selected" : (packCard.onDesktop ? "Edit" : "Choose")
                                            active: packCard.isCurrent
                                            implicitHeight: 28
                                            onClicked: appRoot.selectOrSwitchPack(packCard.modelData.id)
                                        }

                                        PillButton {
                                            label: packCard.onDesktop ? "Remove" : "+ Add"
                                            implicitHeight: 28
                                            visible: !packCard.onDesktop || appRoot.pets.length > 1
                                            onClicked: appRoot.togglePackOnDesktop(packCard.modelData.id)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // 3. Desktop Layer, Widgets & Climbing
                    SectionCard {
                        visible: appRoot.matchesSearch("desktop layer behind apps above windows climb wall edges jump clock widgets roam stay put physics behavior")
                        title: appRoot.currentCanClimb ? "Desktop Layer, Widgets & Climbing" : "Desktop Layer & Roaming"
                        subtitle: appRoot.currentCanClimb
                            ? "Control how your pet interacts with your clock, desktop widgets, screen edges, and open apps."
                            : "Control desktop layering and roaming. Wall climbing and high widget perching are cat-only."

                        ToggleRow {
                            title: "Stay on Desktop Only (Behind Open Apps)"
                            description: "Keeps your pet on the desktop layer behind open windows so it never bothers your work. Turn off for Above Apps."
                            checked: !appRoot.currentPet.alwaysOnTop
                            onToggled: appRoot.updateCurrentPet(
                                { alwaysOnTop: !appRoot.currentPet.alwaysOnTop },
                                appRoot.currentPet.alwaysOnTop ? "Desktop-only mode enabled" : "Above-apps mode enabled"
                            )
                        }

                        ToggleRow {
                            visible: appRoot.currentCanClimb
                            title: "Jump & Perch on Desktop Clock and Widgets"
                            description: "Widgets: " + appRoot.widgetSummary + ". Your pet walks over, climbs edges if needed, and hops onto them."
                            checked: appRoot.currentPet.jumpWidgets !== false
                            onToggled: appRoot.updateCurrentPet(
                                { jumpWidgets: !(appRoot.currentPet.jumpWidgets !== false) },
                                "Updated widget jumping"
                            )
                        }

                        ToggleRow {
                            visible: appRoot.currentCanClimb
                            title: "Climb Screen Edges"
                            description: "Lets your cat climb paw-over-paw up the left and right edges of your desktop and leap onto high widgets."
                            checked: appRoot.currentPet.climbEdges !== false
                            onToggled: appRoot.updateCurrentPet(
                                { climbEdges: !(appRoot.currentPet.climbEdges !== false) },
                                "Updated wall climbing"
                            )
                        }

                        ToggleRow {
                            title: "Roam Freely Around Desktop"
                            description: "Turn off to keep your pet sitting peacefully in one spot."
                            checked: !appRoot.currentPet.stayPut
                            onToggled: appRoot.updateCurrentPet(
                                { stayPut: !appRoot.currentPet.stayPut },
                                "Updated roaming mode"
                            )
                        }
                    }

                    // 4. Size & Scale
                    SectionCard {
                        visible: appRoot.matchesSearch("size scale pixel art 2x 3x 4x 5x big small appearance")
                        title: "Size & Pixel Scale"
                        subtitle: "Nearest-neighbor scaling keeps pixel art crisp at every size."

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8

                            Repeater {
                                model: [2, 3, 4, 5]
                                delegate: PillButton {
                                    id: sizeOpt
                                    required property real modelData
                                    Layout.fillWidth: true
                                    label: sizeOpt.modelData + "x (" + Math.round(32 * sizeOpt.modelData) + "px)"
                                    active: Math.abs((appRoot.currentPet.spriteScale || 3) - sizeOpt.modelData) < 0.1
                                    onClicked: appRoot.updateCurrentPet({ spriteScale: sizeOpt.modelData }, "Scale set to " + sizeOpt.modelData + "x")
                                }
                            }
                        }
                    }

                    // 5. Live Care & Play Actions
                    SectionCard {
                        visible: appRoot.matchesSearch("care play headpats pet feed treat fish bone nap sleep wake zoomies climb jump widget actions")
                        title: "Live Care & Play Actions"
                        subtitle: "Trigger interactions on your live desktop companion immediately."

                        Flow {
                            Layout.fillWidth: true
                            spacing: 8

                            PillButton {
                                label: "Give Headpats"
                                onClicked: appRoot.triggerLiveAction("pet", "Sent headpats")
                            }
                            PillButton {
                                label: "Drop Treat"
                                onClicked: appRoot.triggerLiveAction("feed", "Dropped a treat")
                            }
                            PillButton {
                                label: "Nap / Wake"
                                onClicked: appRoot.triggerLiveAction("sleep", "Toggled nap")
                            }
                            PillButton {
                                label: "Zoomies"
                                onClicked: appRoot.triggerLiveAction("zoomies", "Zoomies activated")
                            }
                            PillButton {
                                visible: appRoot.currentCanClimb
                                label: "Jump to Widget"
                                active: true
                                onClicked: appRoot.triggerLiveAction("climb", "Heading to a widget")
                            }
                        }
                    }

                    // 6. Custom Sprite Packs & Launcher Controls
                    SectionCard {
                        visible: appRoot.matchesSearch("custom sprite packs folder reload autostart start restart hyprpet gnome")
                        title: "Custom Sprite Packs & Controls"
                        subtitle: "Drop custom 32x32 sprite packs (pet.json + spritesheet.png) into ~/.config/hyprpet/pets/."

                        Flow {
                            Layout.fillWidth: true
                            spacing: 8

                            PillButton {
                                label: "Open Packs Folder"
                                onClicked: {
                                    Quickshell.execDetached(["xdg-open", (Quickshell.env("HOME") || "") + "/.config/hyprpet/pets"]);
                                }
                            }
                            PillButton {
                                label: "Reload Packs"
                                onClicked: {
                                    packLoader.running = true;
                                    surfaceProbe.running = true;
                                    appRoot.triggerLiveAction("reload_packs", "Reloaded packs");
                                }
                            }
                            PillButton {
                                label: "Launch Desktop Pet"
                                onClicked: {
                                    Quickshell.execDetached([Quickshell.shellPath("hyprpet")]);
                                    appRoot.showToast("Launched HyprPet");
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
