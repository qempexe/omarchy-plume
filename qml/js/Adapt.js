.pragma library
.import "Halos.js" as Halos

// Colors that adapt to what is under the pointer: the trail and the halo can stand
// out from it (visible) or blend into it (discreet). Only the perceived lightness
// changes (OKLab L), so the hue of the color mode stays. Colors are [r, g, b] with
// 0..255 channels, or [r, g, b, a].
//
//   color(c, under, mode, amount)   c adapted to `under`, mode "visible" | "discreet",
//                                   amount 0..100 (how far apart, in lightness)
//   probe(x, y, pts, reach, screens) where to read the screen: beside the pointer,
//                                   past the effects, inside the pointer's screen
//   reach(cfg)                      how far from the pointer the effects draw
//   pixelArgs(script, x, y)         the helper command that reads one pixel
//   parsePixel(text)                its answer "r g b" as [r, g, b], or null

function toLinear(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function toByte(v) { v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; return v * 255; }

function oklab(c) {
    const r = toLinear(c[0]), g = toLinear(c[1]), b = toLinear(c[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}

// linear rgb, possibly out of 0..1
function linear(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}

const inGamut = (v) => v.every((x) => x >= -1e-4 && x <= 1 + 1e-4);

// a color at lightness L with the hue of (a, b): the chroma is cut until it fits sRGB,
// so a very light or very dark target keeps its lightness rather than its saturation
function withLightness(L, a, b) {
    let v = linear(L, a, b);
    if (!inGamut(v)) {
        let lo = 0, hi = 1;
        for (let i = 0; i < 12; i++) {
            const k = (lo + hi) / 2;
            if (inGamut(linear(L, a * k, b * k))) lo = k; else hi = k;
        }
        v = linear(L, a * lo, b * lo);
    }
    return v.map((x) => toByte(Math.max(0, Math.min(1, x))));
}

function lightness(c) { return oklab(c)[0]; }

// the lightness to aim for, or null to keep the color as it is
function target(Lc, Lu, mode, d) {
    const diff = Lc - Lu;
    if (mode === "discreet") return Math.abs(diff) <= d ? null : Lu + (diff >= 0 ? d : -d);
    if (mode !== "visible" || Math.abs(diff) >= d) return null;
    // stay on the color's own side when there is room, else go to the side with more
    let side = diff >= 0 ? 1 : -1;
    if (Lu + side * d > 1 || Lu + side * d < 0) side = (1 - Lu >= Lu) ? 1 : -1;
    return Math.max(0, Math.min(1, Lu + side * d));
}

function color(c, under, mode, amount) {
    if (!c || !under || (mode !== "visible" && mode !== "discreet")) return c;
    const d = Math.max(0, Math.min(100, Number(amount) || 0)) / 100;
    const lab = oklab(c);
    const L = target(lab[0], lightness(under), mode, d);
    if (L === null) return c;
    const out = withLightness(L, lab[1], lab[2]);
    if (c.length > 3) out.push(c[3]);
    return out;
}

// How far from the pointer, along a diagonal, the effects draw: the halo's own reach
// (a multiple of its size, 1 when it gives none) or the head of the trail.
function reach(cfg) {
    let r = cfg.trail !== "none" ? Number(cfg.trailSize) || 0 : 0;
    const halo = Halos.byKey[cfg.halo];
    if (halo && halo.key !== "none") {
        const k = typeof halo.reach === "number" ? halo.reach : 1;
        r = Math.max(r, k * (Number(cfg.haloSize) || 0));
    }
    return r + 8;
}

// The way the pointer heads, from its newest points (newest first), or null.
function heading(pts) {
    if (!pts || pts.length < 2) return null;
    const a = pts[0], b = pts[Math.min(3, pts.length - 1)];
    const dx = a.x - b.x, dy = a.y - b.y;
    return dx === 0 && dy === 0 ? null : { dx, dy };
}

// A point beside the pointer to read the screen at: on a diagonal (clear of the
// crosshair's lines), ahead of where the pointer heads (the trail is behind it), past
// the effects' reach, and inside the screen the pointer is on. screens are
// { x, y, w, h } in layout coordinates. null when no diagonal fits.
function probe(x, y, pts, far, screens) {
    if (!isFinite(x) || !isFinite(y)) return null;
    const inside = (s, px, py) => px >= s.x && py >= s.y && px < s.x + s.w && py < s.y + s.h;
    const screen = (screens || []).find((s) => inside(s, x, y));
    if (!screen) return null;
    const h = heading(pts);
    const sx = h && h.dx < 0 ? -1 : 1, sy = h && h.dy < 0 ? -1 : 1;
    const k = Math.ceil(far / Math.SQRT2);
    for (const [ax, ay] of [[sx, sy], [-sx, sy], [sx, -sy], [-sx, -sy]]) {
        const px = Math.round(x + ax * k), py = Math.round(y + ay * k);
        if (inside(screen, px, py)) return { x: px, y: py };
    }
    return null;
}

// The new reading eased into the last one, so the colors don't flicker.
function ease(last, next) {
    if (!last) return next;
    return [0, 1, 2].map((i) => last[i] + (next[i] - last[i]) * 0.6);
}

function pixelArgs(script, x, y) {
    if (typeof script !== "string" || script.indexOf("/") !== 0 || !/\/tools\/pixel\.py$/.test(script)) return null;
    if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
    return ["python3", "-I", script, String(x), String(y)];
}

function parsePixel(text) {
    const m = /^\s*(\d{1,3}) (\d{1,3}) (\d{1,3})\s*$/.exec(String(text || ""));
    if (!m) return null;
    const c = [Number(m[1]), Number(m[2]), Number(m[3])];
    return c.every((v) => v <= 255) ? c : null;
}
