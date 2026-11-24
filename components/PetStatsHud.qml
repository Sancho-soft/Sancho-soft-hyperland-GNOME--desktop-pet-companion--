import QtQuick
import QtQuick.Layouts

Rectangle {
    id: hud

    property string petName: "Mochi"
    property string breedName: "Ginger Tabby"
    property string moodText: "Happy"
    property color accentColor: "#f2994a"
    property real hunger: 80
    property real happiness: 85
    property real energy: 90
    property bool shown: false

    width: 184
    height: contentCol.implicitHeight + 16
    radius: 12
    color: "#eb181825"
    border.width: 1
    border.color: "#38cdd6f4"

    opacity: shown ? 1.0 : 0.0
    visible: opacity > 0.01

    Behavior on opacity {
        NumberAnimation {
            duration: 160
            easing.type: Easing.OutCubic
        }
    }

    ColumnLayout {
        id: contentCol
        anchors {
            fill: parent
            margins: 8
        }
        spacing: 5

        RowLayout {
            Layout.fillWidth: true
            spacing: 6

            Rectangle {
                Layout.preferredWidth: 8
                Layout.preferredHeight: 8
                radius: 4
                color: hud.accentColor
            }

            Text {
                text: hud.petName
                color: "#cdd6f4"
                font.pixelSize: 12
                font.bold: true
                elide: Text.ElideRight
                Layout.fillWidth: true
            }

            Rectangle {
                radius: 6
                color: Qt.rgba(hud.accentColor.r, hud.accentColor.g, hud.accentColor.b, 0.22)
                border.width: 1
                border.color: Qt.rgba(hud.accentColor.r, hud.accentColor.g, hud.accentColor.b, 0.5)
                implicitWidth: moodLbl.implicitWidth + 10
                implicitHeight: moodLbl.implicitHeight + 4

                Text {
                    id: moodLbl
                    anchors.centerIn: parent
                    text: hud.moodText
                    color: hud.accentColor
                    font.pixelSize: 10
                    font.bold: true
                }
            }
        }

        // Hunger bar
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Text { text: "HGR"; font.pixelSize: 9; font.bold: true; color: "#fab387"; Layout.preferredWidth: 24 }
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: 5
                radius: 3
                color: "#313244"
                Rectangle {
                    width: parent.width * Math.max(0, Math.min(1, hud.hunger / 100))
                    height: parent.height
                    radius: 3
                    color: hud.hunger < 25 ? "#f38ba8" : "#fab387"
                }
            }
        }

        // Happiness bar
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Text { text: "HPY"; font.pixelSize: 9; font.bold: true; color: "#f38ba8"; Layout.preferredWidth: 24 }
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: 5
                radius: 3
                color: "#313244"
                Rectangle {
                    width: parent.width * Math.max(0, Math.min(1, hud.happiness / 100))
                    height: parent.height
                    radius: 3
                    color: "#f38ba8"
                }
            }
        }

        // Energy bar
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Text { text: "ENG"; font.pixelSize: 9; font.bold: true; color: "#89dceb"; Layout.preferredWidth: 24 }
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: 5
                radius: 3
                color: "#313244"
                Rectangle {
                    width: parent.width * Math.max(0, Math.min(1, hud.energy / 100))
                    height: parent.height
                    radius: 3
                    color: hud.energy < 20 ? "#f9e2af" : "#89dceb"
                }
            }
        }

        Text {
            Layout.fillWidth: true
            text: "Click: Pet | Drag: Toss | R-Click: Menu"
            color: "#9399b2"
            font.pixelSize: 9
            horizontalAlignment: Text.AlignHCenter
        }
    }
}
