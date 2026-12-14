import QtQuick
import "../js/Motion.js" as Motion
import "../js/Paint.js" as Paint

// The effects on one screen: a canvas the size of the screen, painted from the
// service's frames. It is cleared and left alone once there is nothing to show.
Canvas {
    id: root

    property var svc: null
    property real originX: 0            // where this screen starts in layout coordinates
    property real originY: 0
    property real screenW: 0            // logical screen size, available even while hidden
    property real screenH: 0

    readonly property var cfg: svc ? svc.cfg : null
    property var mem: ({})              // what the trail keeps between frames (particles)
    property bool painted: false        // something is on the canvas right now
    property bool wantsDraw: false      // this screen has pixels to show right now
    property bool lastBusy: false
    property string staticKey: ""       // skips repaints while a static halo sits still

    // On a GPU the canvas lives in a texture; the software renderer gets an image.
    renderTarget: GraphicsInfo.api === GraphicsInfo.Software ? Canvas.Image : Canvas.FramebufferObject
    renderStrategy: Canvas.Cooperative

    function frameState() {
        const s = root.svc
        if (!s || !root.cfg) return null
        const st = s.motion
        const w = root.width > 0 ? root.width : root.screenW
        const h = root.height > 0 ? root.height : root.screenH
        const pts = Motion.pointsFor(st, s.now, s.life, root.originX, root.originY)
        const px = st.x - root.originX, py = st.y - root.originY
        const here = isFinite(px) && px >= -1 && py >= -1 && px <= w + 1 && py <= h + 1
        return {
            cfg: root.cfg, pts: pts, x: px, y: py, here: here, w: w, h: h,
            colors: s.colorCtx, time: s.now / 1000, dt: s.dt, moved: here ? s.moved : 0,
            speed: Motion.speed01(st), still: Motion.stillFor(st, s.now),
            findAge: (s.now - s.findAt) / 1000, mem: root.mem
        }
    }

    function staticKeyFor(fs) {
        if (!fs || !fs.here || root.lastBusy || Paint.trailActive(fs)) return ""
        if (Paint.findActive(fs)) return ""
        if (Paint.colorAnimates(fs.cfg.colorMode)) return ""
        const a = Paint.haloAlpha(fs.cfg.haloShow, fs.still)
        if (fs.cfg.haloShow !== "always" && a > 0.01 && a < 0.99) return ""
        return [
            Math.round(fs.x * 2), Math.round(fs.y * 2),
            Math.round(fs.w), Math.round(fs.h),
            Math.round(a * 1000), fs.cfg.halo, fs.cfg.haloSize, fs.cfg.haloStrength,
            fs.cfg.colorMode, fs.cfg.customColor, fs.cfg.customColor2
        ].join("|")
    }

    function sync() {
        const fs = frameState()
        if (!fs) {
            root.wantsDraw = false
            root.staticKey = ""
            if (root.painted) root.requestPaint()
            return
        }
        const active = Paint.needsDraw(fs)
        root.wantsDraw = active
        if (!active) {
            root.staticKey = ""
            root.lastBusy = false
            if (fs.here) root.svc.overlayBusy = false
            if (root.painted) root.requestPaint()
            return
        }
        const sk = staticKeyFor(fs)
        if (root.painted && sk !== "" && sk === root.staticKey) return
        root.requestPaint()
    }

    onCfgChanged: { root.staticKey = ""; root.sync() }
    onVisibleChanged: if (visible && (root.wantsDraw || root.painted)) { root.staticKey = ""; root.requestPaint() }
    onWidthChanged: if (visible && (root.wantsDraw || root.painted)) { root.staticKey = ""; root.requestPaint() }
    onHeightChanged: if (visible && (root.wantsDraw || root.painted)) { root.staticKey = ""; root.requestPaint() }

    Connections {
        target: root.svc
        function onFrameChanged() { root.sync() }
        function onColorCtxChanged() { root.staticKey = ""; root.sync() }
    }

    onPaint: {
        const ctx = getContext("2d")
        const fs = frameState()
        if (!fs) {
            ctx.reset()
            root.painted = false
            root.wantsDraw = false
            root.lastBusy = false
            root.staticKey = ""
            return
        }
        const active = Paint.needsDraw(fs)
        if (!active) {
            if (root.painted) ctx.reset()
            if (fs.cfg.trail === "none") root.mem = ({})
            root.painted = false
            root.wantsDraw = false
            root.lastBusy = false
            root.staticKey = ""
            if (fs.here) root.svc.overlayBusy = false
            return
        }
        ctx.reset()
        const busy = Paint.frame(ctx, fs)
        root.painted = true
        root.wantsDraw = true
        root.lastBusy = busy
        root.staticKey = busy ? "" : staticKeyFor(fs)
        if (fs.here) root.svc.overlayBusy = busy
    }
}
