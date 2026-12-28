import QtQuick
import QtQuick.Controls
import QtQuick.Controls.LuneOS 2.0
import LunaNext.Common 0.1
import LuneOS.Forms 1.0

AppPage {
    id: page

    readonly property var app: Window.window

    title: "Anser"

    SettingsPageContent {
        StatusNotice {
            visible: page.app.problem !== ""
            width: parent.width
            title: "Anser can't be started"
            text: page.app.problem
            onDismissed: page.app.problem = ""
        }

        Item {
            width: parent.width
            height: Units.gu(20)

            Image {
                anchors.centerIn: parent
                width: Units.gu(14)
                height: width
                source: Qt.resolvedUrl("../icon.png")
                smooth: true
            }
        }

        Button {
            width: parent.width
            text: page.app.ready && page.app.busy ? "Restarting..." : "Restart into Anser"
            enabled: page.app.ready && !page.app.busy
            LuneOSButton.mainColor: LuneOSButton.affirmativeColor
            onClicked: page.app.start()
        }

        ExplanationText {
            text: "This takes about a minute. The next restart after that brings LuneOS back."
        }
    }
}
