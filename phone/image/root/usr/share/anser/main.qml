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

    Item { id: stage; anchors.fill: parent }

    // The compositor's first size for a new window, so it is drawn only once.
    Binding { target: compositor; property: "defaultWindowSize"; value: Qt.size(root.width, root.height) }

    function fit(item) {
        item.x = 0; item.y = 0;
        item.changeSize(Qt.size(root.width, root.height));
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

    // Anser leaves a file named "off" here while the panel is to be dark.
    FolderListModel {
        id: notes
        folder: "file:///run/anser/screen"
        showDirs: false
        onCountChanged: root.follow()
    }
    function follow() { power(root.window && notes.count > 0 ? "off" : "on"); }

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
