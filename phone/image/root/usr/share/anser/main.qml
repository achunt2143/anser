// Anser's own system: the whole screen belongs to Anser's window.
// The display program (surface-manager) loads this file in place of LuneOS's
// interface.
import QtQuick 2.15
import Qt.labs.folderlistmodel 2.15
import WebOSCoreCompositor 1.0

FocusScope {
    id: root
    focus: true

    property Item window: null

    Rectangle { anchors.fill: parent; color: "#15171c" }

    // Until Anser has drawn something.
    Item {
        id: waiting
        anchors.fill: parent
        visible: !root.window
        Image {
            id: logo
            anchors.centerIn: parent
            width: Math.round(root.width * 0.3); height: width
            sourceSize: Qt.size(width, width)
            source: "file:///usr/share/anser/anser.svg"
            SequentialAnimation on opacity {
                loops: Animation.Infinite; running: waiting.visible
                NumberAnimation { from: 1; to: 0.45; duration: 1100; easing.type: Easing.InOutSine }
                NumberAnimation { from: 0.45; to: 1; duration: 1100; easing.type: Easing.InOutSine }
            }
        }
        Text {
            id: late
            visible: false
            anchors { top: logo.bottom; topMargin: root.width * 0.08; horizontalCenter: parent.horizontalCenter }
            width: root.width * 0.8
            horizontalAlignment: Text.AlignHCenter; wrapMode: Text.WordWrap
            color: "#c9ccd4"; font.pixelSize: Math.round(root.width * 0.042)
            text: "Anser is taking longer than usual.\nTo go back to LuneOS, hold the power button until the phone restarts."
        }
        Timer { interval: 60000; running: waiting.visible; onTriggered: late.visible = true }
    }

    // Turned for a phone that is held sideways. Touches turn with it.
    property int turned: 0
    readonly property bool across: turned % 180 !== 0
    Item {
        id: stage
        anchors.centerIn: parent
        width: root.across ? root.height : root.width
        height: root.across ? root.width : root.height
        rotation: root.turned
    }

    // The window needs a moment to draw itself anew, which nobody has to see.
    property int next: 0
    SequentialAnimation {
        id: turning
        NumberAnimation { target: stage; property: "opacity"; to: 0; duration: 100 }
        ScriptAction { script: { root.turned = root.next; if (root.window) root.fit(root.window); } }
        PauseAnimation { duration: 600 }  // at most: see drawn()
        ScriptAction { script: root.drawn(true) }
    }
    NumberAnimation { id: back; target: stage; property: "opacity"; to: 1; duration: 140 }
    function drawn(late) {
        if (stage.opacity === 1 || !root.window)
            return;
        if (late || (root.turned === root.next && root.window.width === stage.width)) {
            turning.stop();
            back.restart();
        }
    }
    Connections {
        target: root.window
        ignoreUnknownSignals: true
        function onWidthChanged() { settled.restart(); }
        function onHeightChanged() { settled.restart(); }
    }
    Timer { id: settled; interval: 60; onTriggered: root.drawn(false) }
    function turn(degrees) {
        if (degrees === root.next)
            return;
        root.next = degrees;
        console.info("anser: turned by " + degrees);
        back.stop();
        turning.restart();
    }

    // The compositor's first size for a new window, so it is drawn only once.
    Binding { target: compositor; property: "defaultWindowSize"; value: Qt.size(root.width, root.height) }

    function fit(item) {
        item.x = 0; item.y = 0;
        item.changeSize(Qt.size(stage.width, stage.height));
    }

    function show(item) {
        if (item.isProxy() || item.isPartOfGroup())
            return;
        item.parent = stage;
        item.z = 1;
        fit(item);
        item.state = Qt.WindowFullScreen;
        item.fullscreen = true;
        root.window = item;
        compositorWindow.requestActivate();
        item.focus = true;
        item.forceActiveFocus();
        item.takeFocus();
        follow();
        console.info("anser: window " + item.width + " x " + item.height + ", focus " + item.activeFocus + ", active " + compositorWindow.active);
    }

    function hide(item) {
        if (item !== root.window)
            return;
        root.window = null;
        follow();  // Without a window the panel never stays dark.
    }

    // Anser leaves a file named "off" here while the panel is to be dark, and
    // "rotate-90", "rotate-180" or "rotate-270" while the picture is turned.
    FolderListModel {
        id: notes
        folder: "file:///run/anser/screen"
        showDirs: false
        onCountChanged: changed.restart()
    }
    Connections {  // one file in place of another: the count stays
        target: notes
        function onDataChanged() { changed.restart(); }
        function onModelReset() { changed.restart(); }
    }
    Timer { id: changed; interval: 30; onTriggered: root.follow() }
    function follow() {
        var off = false, degrees = 0;
        for (var i = 0; i < notes.count; i++) {
            var name = notes.get(i, "fileName");
            if (name === "off") off = true;
            else if (/^rotate-(90|180|270)$/.test(name)) degrees = Number(name.slice(7));
        }
        power(root.window && off ? "off" : "on");
        turn(root.window ? degrees : 0);
    }

    function power(state) {
        if (compositorWindow.displayPowerState === state)
            return;
        console.info("anser: panel " + state + " " + compositorWindow.setDisplayPowerState(state));
    }

    Connections {
        target: compositor
        function onSurfaceMapped(item) { root.show(item); }
        function onSurfaceUnmapped(item) { root.hide(item); }
        function onSurfaceDestroyed(item) { root.hide(item); }
    }
    Component.onCompleted: console.info("anser: ready, " + root.width + " x " + root.height)
}
