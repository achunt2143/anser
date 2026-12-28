import QtQuick
import LunaNext.Common 0.1
import LuneOS.Service 1.0
import LuneOS.Forms 1.0

AppWindow {
    id: root

    property bool ready: false
    property bool busy: true
    property string problem: ""

    title: "Anser"
    icon: Qt.resolvedUrl("../icon.png")
    initialPage: Qt.resolvedUrl("StartPage.qml")

    LunaService {
        id: bus
        name: "org.anser.start"
    }

    function ask(method, done) {
        busy = true;
        problem = "";
        const failed = text => { busy = false; problem = text || "The service did not answer."; };
        bus.call("luna://org.anser.start.service/" + method, "{}", message => {
            let reply = {};
            try { reply = JSON.parse(message.payload); } catch (e) { return failed(); }
            if (reply.returnValue) done(); else failed(reply.errorText);
        }, () => failed());
    }

    function start() {
        ask("start", () => {});
    }

    Component.onCompleted: ask("check", () => { busy = false; ready = true; })
}
