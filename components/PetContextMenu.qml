pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts

Rectangle {
    id: menu

    property var pack: ({})
    property string breedId: ""
    property string breedName: ""
    property string displayName: "Mochi"
    property color accentColor: "#f2994a"
    property var availablePacks: []
    property var activePackIds: []
    property real hunger: 80
    property real happiness: 85
    property real energy: 90
    property string moodText: "Happy"
    property bool isSleeping: false
    property bool stayPut: false
    property bool alwaysOnTop: false
    property bool climbEdges: true
    property bool jumpWidgets: true
    property real spriteScale: 3
    property int totalPets: 1
    property int maxPets: 6
    property bool renaming: false

    signal petRequested()
    signal feedRequested()
    signal sleepToggleRequested()
    signal playRequested()
    signal climbRequested()
    signal openCustomizationRequested()
    signal renameCommitted(string newName)
    signal switchPackRequested(string packId)
    signal breedSelected(string newBreedId)
    signal spawnPackRequested(string packId)
    signal reloadPacksRequested()
    signal scaleSelected(real newScale)
    signal stayPutToggled()
    signal layerToggled()
    signal climbEdgesToggled()
    signal jumpWidgetsToggled()
    signal dismissPetRequested()
    signal quitRequested()
    signal closeRequested()

    readonly property color accent: accentColor
    readonly property bool canClimb: (pack && pack.canClimb !== undefined) ? (pack.canClimb === true) : ((pack && pack.id) !== "dog")

    function isPackActiveElsewhere(packId) {
        if (!activePackIds || packId === (pack.id || "")) return false;
        return activePackIds.indexOf(packId) !== -1;
    }

    function isPackOnDesktop(packId) {
        if (!activePackIds) return false;
        return activePackIds.indexOf(packId) !== -1;
    }

    function beginRename() {
        nameField.text = menu.displayName;
        menu.renaming = true;
        focusDelay.restart();
    }

    function finishRename() {
        const trimmed = nameField.text.trim();
        menu.renaming = false;
        menu.renameCommitted(trimmed);
    }

    onVisibleChanged: {
        if (!visible) {
            menu.renaming = false;
        }
    }

    Timer {
        id: focusDelay
        interval: 30
        repeat: false
        onTriggered: {
            nameField.forceActiveFocus();
            nameField.selectAll();
        }
    }

    width: 266
    height: mainCol.implicitHeight + 24
    radius: 14
    color: "#f4181825"
    border.width: 1
    border.color: "#44cdd6f4"

    Rectangle {
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.right: parent.right
        height: 3
        radius: 2
        color: menu.accent
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onClicked: function(mouse) { mouse.accepted = true; }
    }

    component MenuButton: Rectangle {
        id: btn
        property string labelText: ""
        property string badgeText: ""
        property bool active: false
        property bool danger: false
        property bool disabled: false
        signal triggered()

        Layout.fillWidth: true
        implicitHeight: 28
        radius: 8
        opacity: btn.disabled ? 0.45 : 1.0
        color: {
            if (btnMa.containsMouse && !btn.disabled) {
                return btn.danger ? "#38f38ba8" : "#26cdd6f4";
            }
            if (btn.active) {
                return Qt.rgba(menu.accent.r, menu.accent.g, menu.accent.b, 0.22);
            }
            return "#14cdd6f4";
        }
        border.width: btn.active ? 1 : 0
        border.color: Qt.rgba(menu.accent.r, menu.accent.g, menu.accent.b, 0.55)

        RowLayout {
            anchors {
                fill: parent
                leftMargin: 10
                rightMargin: 10
            }
            spacing: 6

            Text {
                text: btn.labelText
                font.pixelSize: 12
                font.weight: btn.active ? Font.DemiBold : Font.Normal
                color: btn.danger ? "#f38ba8" : "#cdd6f4"
                elide: Text.ElideRight
                Layout.fillWidth: true
            }

            Text {
                text: btn.badgeText
                font.pixelSize: 10
                color: btn.active ? menu.accent : "#a6adc8"
                visible: btn.badgeText.length > 0
            }
        }

        MouseArea {
            id: btnMa
            anchors.fill: parent
            hoverEnabled: true
            enabled: !btn.disabled
            cursorShape: btn.disabled ? Qt.ArrowCursor : Qt.PointingHandCursor
            onClicked: btn.triggered()
        }
    }

    component StatRow: RowLayout {
        id: statRow
        property string label: ""
        property real value: 0
        property color barColor: "#fab387"

        Layout.fillWidth: true
        spacing: 8

        Text {
            text: statRow.label
            color: "#bac2de"
            font.pixelSize: 11
            Layout.preferredWidth: 62
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 6
            radius: 3
            color: "#313244"

            Rectangle {
                width: parent.width * Math.max(0, Math.min(1, statRow.value / 100))
                height: parent.height
                radius: 3
                color: statRow.barColor
                Behavior on width { NumberAnimation { duration: 180 } }
            }
        }

        Text {
            text: Math.round(statRow.value) + "%"
            color: "#a6adc8"
            font.pixelSize: 10
            Layout.preferredWidth: 30
            horizontalAlignment: Text.AlignRight
        }
    }

    ColumnLayout {
        id: mainCol
        anchors {
            fill: parent
            margins: 12
        }
        spacing: 8

        // Header with inline Rename support
        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            Rectangle {
                Layout.preferredWidth: 10
                Layout.preferredHeight: 10
                radius: 5
                color: menu.accent
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 2

                RowLayout {
                    visible: !menu.renaming
                    Layout.fillWidth: true
                    spacing: 4

                    Text {
                        text: menu.displayName
                        color: "#cdd6f4"
                        font.pixelSize: 14
                        font.bold: true
                        elide: Text.ElideRight
                        Layout.fillWidth: true

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: menu.beginRename()
                        }
                    }

                    Rectangle {
                        Layout.preferredWidth: 44
                        Layout.preferredHeight: 20
                        radius: 6
                        color: editMa.containsMouse ? "#30cdd6f4" : "#16cdd6f4"

                        Text {
                            anchors.centerIn: parent
                            text: "Rename"
                            color: "#89b4fa"
                            font.pixelSize: 10
                            font.bold: true
                        }

                        MouseArea {
                            id: editMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: menu.beginRename()
                        }
                    }
                }

                RowLayout {
                    visible: menu.renaming
                    Layout.fillWidth: true
                    spacing: 4

                    Rectangle {
                        Layout.fillWidth: true
                        Layout.preferredHeight: 26
                        radius: 6
                        color: "#11111b"
                        border.width: 1
                        border.color: menu.accent

                        TextInput {
                            id: nameField
                            anchors {
                                fill: parent
                                leftMargin: 7
                                rightMargin: 7
                            }
                            verticalAlignment: Text.AlignVCenter
                            color: "#cdd6f4"
                            selectionColor: menu.accent
                            selectedTextColor: "#11111b"
                            font.pixelSize: 12
                            maximumLength: 20
                            clip: true
                            onAccepted: menu.finishRename()
                            Keys.onEscapePressed: menu.renaming = false
                        }
                    }

                    Rectangle {
                        Layout.preferredWidth: 38
                        Layout.preferredHeight: 26
                        radius: 6
                        color: saveMa.containsMouse ? "#45a6e3a1" : "#28a6e3a1"
                        border.width: 1
                        border.color: "#66a6e3a1"

                        Text {
                            anchors.centerIn: parent
                            text: "Save"
                            color: "#a6e3a1"
                            font.pixelSize: 10
                            font.bold: true
                        }

                        MouseArea {
                            id: saveMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: menu.finishRename()
                        }
                    }
                }

                Text {
                    text: (menu.breedName || menu.pack.species || "Pet") + " - " + menu.moodText
                    color: "#a6adc8"
                    font.pixelSize: 10
                    elide: Text.ElideRight
                    Layout.fillWidth: true
                }
            }

            Rectangle {
                Layout.preferredWidth: 22
                Layout.preferredHeight: 22
                radius: 6
                color: closeMa.containsMouse ? "#30cdd6f4" : "transparent"
                Text {
                    anchors.centerIn: parent
                    text: "x"
                    color: "#a6adc8"
                    font.pixelSize: 12
                    font.bold: true
                }
                MouseArea {
                    id: closeMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: menu.closeRequested()
                }
            }
        }

        // Stats box
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: statsCol.implicitHeight + 14
            radius: 10
            color: "#1e1e2e"
            border.width: 1
            border.color: "#22cdd6f4"

            ColumnLayout {
                id: statsCol
                anchors {
                    fill: parent
                    margins: 7
                }
                spacing: 4

                StatRow { label: "Hunger"; value: menu.hunger; barColor: menu.hunger < 25 ? "#f38ba8" : "#fab387" }
                StatRow { label: "Happy";  value: menu.happiness; barColor: "#f38ba8" }
                StatRow { label: "Energy"; value: menu.energy; barColor: menu.energy < 20 ? "#f9e2af" : "#89dceb" }
            }
        }

        // Care actions
        GridLayout {
            Layout.fillWidth: true
            columns: 2
            columnSpacing: 6
            rowSpacing: 6

            MenuButton {
                labelText: "Headpats"
                onTriggered: {
                    menu.petRequested();
                    menu.closeRequested();
                }
            }

            MenuButton {
                labelText: "Feed Treat"
                onTriggered: {
                    menu.feedRequested();
                    menu.closeRequested();
                }
            }

            MenuButton {
                labelText: menu.isSleeping ? "Wake Up" : "Nap"
                onTriggered: {
                    menu.sleepToggleRequested();
                    menu.closeRequested();
                }
            }

            MenuButton {
                labelText: "Zoomies"
                onTriggered: {
                    menu.playRequested();
                    menu.closeRequested();
                }
            }

            MenuButton {
                visible: menu.canClimb
                labelText: "Jump to Widget"
                onTriggered: {
                    menu.climbRequested();
                    menu.closeRequested();
                }
            }

            MenuButton {
                Layout.columnSpan: menu.canClimb ? 1 : 2
                labelText: "Customize..."
                active: true
                onTriggered: {
                    menu.openCustomizationRequested();
                    menu.closeRequested();
                }
            }
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 1
            color: "#22cdd6f4"
        }

        // Breed / Coat Color quick swatches
        ColumnLayout {
            visible: menu.pack && Array.isArray(menu.pack.breeds) && menu.pack.breeds.length > 1
            Layout.fillWidth: true
            spacing: 5

            Text {
                text: "BREED / COAT COLOR"
                color: "#9399b2"
                font.pixelSize: 10
                font.bold: true
                font.letterSpacing: 0.7
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 6

                Repeater {
                    model: (menu.pack && menu.pack.breeds) ? menu.pack.breeds : []
                    delegate: Rectangle {
                        id: swatchBtn
                        required property var modelData
                        readonly property bool isCurrent: swatchBtn.modelData.id === menu.breedId

                        Layout.preferredWidth: 26
                        Layout.preferredHeight: 26
                        radius: 13
                        color: swatchBtn.modelData.swatch || "#f2994a"
                        border.width: swatchBtn.isCurrent ? 2 : 1
                        border.color: swatchBtn.isCurrent ? "#ffffff" : "#55cdd6f4"

                        MouseArea {
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: menu.breedSelected(swatchBtn.modelData.id)
                        }
                    }
                }
                Item { Layout.fillWidth: true }
            }
        }

        // Choose Pet (1 per type on desktop)
        RowLayout {
            Layout.fillWidth: true
            Text {
                text: "CHOOSE PET (1 PER TYPE)"
                color: "#9399b2"
                font.pixelSize: 10
                font.bold: true
                font.letterSpacing: 0.7
                Layout.fillWidth: true
            }
            Text {
                text: "Reload"
                color: reloadMa.containsMouse ? "#cdd6f4" : "#89b4fa"
                font.pixelSize: 10
                MouseArea {
                    id: reloadMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: menu.reloadPacksRequested()
                }
            }
        }

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 4

            Repeater {
                model: menu.availablePacks
                delegate: RowLayout {
                    id: packRow
                    required property var modelData
                    readonly property bool isCurrent: packRow.modelData.id === menu.pack.id
                    readonly property bool alreadyElsewhere: menu.isPackActiveElsewhere(packRow.modelData.id)
                    readonly property bool onDesktop: menu.isPackOnDesktop(packRow.modelData.id)

                    Layout.fillWidth: true
                    spacing: 4

                    MenuButton {
                        labelText: (packRow.modelData.species || packRow.modelData.name) + (packRow.modelData.custom ? " (Custom)" : "")
                        badgeText: packRow.isCurrent ? "Active" : (packRow.alreadyElsewhere ? "On desktop" : "Switch")
                        active: packRow.isCurrent
                        disabled: packRow.alreadyElsewhere
                        onTriggered: {
                            if (!packRow.isCurrent && !packRow.alreadyElsewhere) {
                                menu.switchPackRequested(packRow.modelData.id);
                                menu.closeRequested();
                            }
                        }
                    }

                    Rectangle {
                        visible: !packRow.onDesktop && menu.totalPets < menu.maxPets
                        implicitWidth: 28
                        implicitHeight: 28
                        radius: 8
                        color: addMa.containsMouse ? "#30a6e3a1" : "#18a6e3a1"
                        border.width: 1
                        border.color: "#44a6e3a1"

                        Text {
                            anchors.centerIn: parent
                            text: "+"
                            color: "#a6e3a1"
                            font.pixelSize: 14
                            font.bold: true
                        }

                        MouseArea {
                            id: addMa
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                menu.spawnPackRequested(packRow.modelData.id);
                                menu.closeRequested();
                            }
                        }
                    }
                }
            }
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 1
            color: "#22cdd6f4"
        }

        // Layer & Behavior toggles
        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 24
                radius: 6
                color: !menu.alwaysOnTop ? "#2c89b4fa" : (layerMa.containsMouse ? "#28cdd6f4" : "#14cdd6f4")
                border.width: 1
                border.color: !menu.alwaysOnTop ? "#89b4fa" : "#44f9e2af"

                Text {
                    anchors.centerIn: parent
                    text: menu.alwaysOnTop ? "Above Apps" : "Desktop Only"
                    color: menu.alwaysOnTop ? "#f9e2af" : "#89b4fa"
                    font.pixelSize: 10
                    font.bold: true
                }

                MouseArea {
                    id: layerMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: menu.layerToggled()
                }
            }

            Rectangle {
                implicitWidth: stayLbl.implicitWidth + 14
                implicitHeight: 24
                radius: 6
                color: menu.stayPut ? "#30cba6f7" : (stayMa.containsMouse ? "#28cdd6f4" : "#14cdd6f4")
                border.width: menu.stayPut ? 1 : 0
                border.color: "#cba6f7"

                Text {
                    id: stayLbl
                    anchors.centerIn: parent
                    text: menu.stayPut ? "Staying" : "Roam"
                    color: menu.stayPut ? "#cba6f7" : "#cdd6f4"
                    font.pixelSize: 10
                    font.bold: menu.stayPut
                }

                MouseArea {
                    id: stayMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: menu.stayPutToggled()
                }
            }
        }

        RowLayout {
            visible: menu.canClimb
            Layout.fillWidth: true
            spacing: 6

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 24
                radius: 6
                color: menu.jumpWidgets ? "#28a6e3a1" : (jwMa.containsMouse ? "#28cdd6f4" : "#14cdd6f4")
                border.width: menu.jumpWidgets ? 1 : 0
                border.color: "#66a6e3a1"

                Text {
                    anchors.centerIn: parent
                    text: menu.jumpWidgets ? "Widgets: On" : "Widgets: Off"
                    color: menu.jumpWidgets ? "#a6e3a1" : "#9399b2"
                    font.pixelSize: 10
                    font.bold: menu.jumpWidgets
                }

                MouseArea {
                    id: jwMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: menu.jumpWidgetsToggled()
                }
            }

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 24
                radius: 6
                color: menu.climbEdges ? "#28f9e2af" : (ceMa.containsMouse ? "#28cdd6f4" : "#14cdd6f4")
                border.width: menu.climbEdges ? 1 : 0
                border.color: "#66f9e2af"

                Text {
                    anchors.centerIn: parent
                    text: menu.climbEdges ? "Climb: On" : "Climb: Off"
                    color: menu.climbEdges ? "#f9e2af" : "#9399b2"
                    font.pixelSize: 10
                    font.bold: menu.climbEdges
                }

                MouseArea {
                    id: ceMa
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: menu.climbEdgesToggled()
                }
            }
        }

        // Size selector
        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            Text {
                text: "Size:"
                color: "#a6adc8"
                font.pixelSize: 11
            }

            Repeater {
                model: [2, 3, 4]
                delegate: Rectangle {
                    id: scaleBtn
                    required property real modelData
                    readonly property bool isSelected: Math.abs(menu.spriteScale - scaleBtn.modelData) < 0.1
                    implicitWidth: 34
                    implicitHeight: 24
                    radius: 6
                    color: scaleBtn.isSelected
                        ? Qt.rgba(menu.accent.r, menu.accent.g, menu.accent.b, 0.28)
                        : (scMa.containsMouse ? "#28cdd6f4" : "#14cdd6f4")
                    border.width: scaleBtn.isSelected ? 1 : 0
                    border.color: menu.accent

                    Text {
                        anchors.centerIn: parent
                        text: scaleBtn.modelData + "x"
                        color: scaleBtn.isSelected ? menu.accent : "#cdd6f4"
                        font.pixelSize: 11
                        font.bold: scaleBtn.isSelected
                    }

                    MouseArea {
                        id: scMa
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: menu.scaleSelected(scaleBtn.modelData)
                    }
                }
            }

            Item { Layout.fillWidth: true }
        }

        // Bottom row
        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            MenuButton {
                visible: menu.totalPets > 1
                labelText: "Send Home"
                onTriggered: {
                    menu.closeRequested();
                    menu.dismissPetRequested();
                }
            }

            MenuButton {
                labelText: "Quit"
                danger: true
                onTriggered: menu.quitRequested()
            }
        }
    }
}
