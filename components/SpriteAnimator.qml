import QtQuick

Item {
    id: root

    property url spriteUrl: ""
    property int frameWidth: 32
    property int frameHeight: 32
    property real spriteScale: 3
    property var animations: ({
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
    })
    property string currentAnimation: "idle"
    property bool facingLeft: false
    property bool playing: true

    property int currentFrame: 0

    readonly property var animSpec: {
        if (animations && animations[currentAnimation]) {
            return animations[currentAnimation];
        }
        if (animations) {
            if (currentAnimation === "jump" && animations.happy) return animations.happy;
            if (currentAnimation === "fall") {
                if (animations.jump) return animations.jump;
                if (animations.drag) return animations.drag;
            }
            if (currentAnimation === "climb" && animations.walk) return animations.walk;
            if (animations.idle) return animations.idle;
        }
        return { row: 0, frames: 4, fps: 4 };
    }

    readonly property int currentRow: animSpec.row !== undefined ? animSpec.row : 0
    readonly property int frameCount: Math.max(1, animSpec.frames !== undefined ? animSpec.frames : 4)
    readonly property real currentFps: Math.max(1, animSpec.fps !== undefined ? animSpec.fps : 4)

    width: Math.round(frameWidth * spriteScale)
    height: Math.round(frameHeight * spriteScale)
    clip: true

    onCurrentAnimationChanged: {
        currentFrame = 0;
    }

    onSpriteUrlChanged: {
        currentFrame = 0;
    }

    transform: Scale {
        origin.x: root.width / 2
        origin.y: root.height / 2
        xScale: root.facingLeft ? -1 : 1
    }

    Image {
        id: sheet
        source: root.spriteUrl
        smooth: false
        mipmap: false
        antialiasing: false
        cache: false
        asynchronous: false

        x: -Math.round(root.currentFrame * root.frameWidth * root.spriteScale)
        y: -Math.round(root.currentRow * root.frameHeight * root.spriteScale)
        width: Math.round(implicitWidth * root.spriteScale)
        height: Math.round(implicitHeight * root.spriteScale)
    }

    Timer {
        interval: Math.max(50, Math.round(1000 / root.currentFps))
        running: root.playing && root.frameCount > 1 && root.visible
        repeat: true
        onTriggered: {
            root.currentFrame = (root.currentFrame + 1) % root.frameCount;
        }
    }
}

