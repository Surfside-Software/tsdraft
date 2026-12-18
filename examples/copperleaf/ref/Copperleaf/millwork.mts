// In these front views every coordinate is inches above the finished floor or
// inches from the left finished corner, looking straight at the named wall.
import { type Tools } from "./details.mts";
import { ink, mid, white, light, graphite, detail, wash } from "./draft.mts";
export function room(t: Tools, w: number, h = 108) {
  const { l, b, hatch } = t;
  for (const x of [-2.25, w]) {
    b(x, 0, 2.25, h, mid, white);
    hatch(x, 0.25, 2.25, h - 0.5, 2.04, [155, 155, 155]);
  }
  b(-3, -2.25, w + 6, 2.25, mid, white);
  hatch(-3, -2.22, w + 6, 2.19, 2.06, [152, 152, 152]);
  l(-3, 0, w + 3, 0, ink, 0.4);
  l(0, h, w, h, ink, 0.3);
  l(0, 0, 0, h, graphite, 0.3);
  l(w, 0, w, h, graphite, 0.3);
}
export function plinth(t: Tools, x: number, w: number, counter = 36) {
  t.b(x, 0, w, counter - 1.5, graphite, white);
  t.b(x, 0, w, 4, mid, [217, 217, 217]);
  t.b(x, counter - 1.5, w, 1.5, graphite, white, 0.25);
}
export function baseboard(t: Tools, x: number, w: number) {
  t.b(x, 0, w, 5.5, mid, white);
  t.l(x, 4.57, x + w, 4.57, light);
}
export function front(
  t: Tools,
  x: number,
  y: number,
  w: number,
  h: number,
  handle: "left" | "right" | "drawer" | "none" | "left-low" | "right-low" = "none",
) {
  const { b, round } = t;
  const rail = 2.1;
  b(x + 0.12, y + 0.12, w - 0.24, h - 0.24, mid, white);
  if (h > 8 && w > 6) {
    b(x + rail, y + rail, w - 2 * rail, h - 2 * rail, detail, wash, 0.15);
    b(
      x + rail + 0.44,
      y + rail + 0.44,
      w - 2 * rail - 0.88,
      h - 2 * rail - 0.88,
      light,
      undefined,
      0.13,
    );
  }
  if (handle === "none") return;
  if (handle === "drawer") {
    const a = x + w / 2,
      top = y + h - Math.min(h / 2, h <= 8 ? 3.1 : 1.19);
    round(
      a - Math.min(3.55, w * 0.31),
      top - 0.31,
      2 * Math.min(3.55, w * 0.31),
      0.62,
      0.28,
      graphite,
      white,
    );
  } else {
    const u = x + (handle.startsWith("left") ? 1.15 : w - 1.15);
    const v = handle.endsWith("low") ? y + 2 : y + h - 7;
    round(u - 0.32, v, 0.64, 5, 0.29, graphite, white);
  }
}
export function pair(t: Tools, x: number, y: number, w: number, h: number, high = false) {
  front(t, x, y, w / 2, h, high ? "right-low" : "right");
  front(t, x + w / 2, y, w / 2, h, high ? "left-low" : "left");
}
export function drawers(t: Tools, x: number, w: number, counter = 36) {
  const rail = counter - 1.5,
    cut = rail - 6.5;
  front(t, x, cut, w, 6.5, "drawer");
  front(t, x, 4, w, (cut - 4) / 2, "drawer");
  front(t, x, 4 + (cut - 4) / 2, w, (cut - 4) / 2, "drawer");
}
export function uppers(t: Tools, x: number, w: number, count = 2, bottom = 54) {
  const top = 96,
    pitch = w / count;
  t.b(x, bottom, w, top - bottom, mid, white);
  t.b(x, top, w, 1.66, mid, white);
  t.b(x - 0.27, top + 1.66, w + 0.54, 1.12, mid, white);
  for (let j = 0; j < count; j++)
    front(t, x + pitch * j, bottom, pitch, top - bottom, j % 2 === 0 ? "right-low" : "left-low");
  t.b(x, bottom - 1.32, w, 1.32, mid, white);
}
export function bond(
  t: Tools,
  x: number,
  y: number,
  w: number,
  h: number,
  pitch = 3.5,
  brick = 10.5,
) {
  const { l } = t;
  const joint = [204, 204, 204] as const;
  for (let i = 0; i < Math.ceil(h / pitch); i++) {
    const bottom = y + pitch * i;
    if (i) l(x, bottom, x + w, bottom, joint, 0.13);
    for (let xx = x + (i % 2 ? 0.5 : 1) * brick; xx < x + w - 0.1; xx += brick)
      l(xx, bottom, xx, Math.min(y + h, bottom + pitch), joint, 0.13);
  }
}
export function windowUnit(t: Tools, x: number, y: number, w: number, h: number, n = 2) {
  const { b, l } = t;
  b(x - 1.38, y - 1.6, w + 2.76, h + 3, graphite, white, 0.25);
  b(x, y, w, h, mid, white);
  b(x - 1.86, y - 1.64, w + 3.72, 1.22, graphite, white);
  const pitch = w / n;
  for (let i = 0; i < n; i++) {
    const a = x + pitch * i + 1.33,
      wi = pitch - 2.66;
    b(a, y + 1.3, wi, h - 2.6, detail, [250, 250, 250]);
    l(a, y + 0.68 * h, a + wi, y + 0.68 * h, mid);
    l(a, y + 0.68 * h + 0.62, a + wi, y + 0.68 * h + 0.62, mid);
    if (wi >= 22) l(a + wi / 2, y + 0.68 * h + 0.62, a + wi / 2, y + h - 1.3, detail);
    for (const [u, v, s] of [
      [0.36, 0.3, 7.5],
      [0.48, 0.27, 4.8],
      [0.55, 0.28, 2.16],
    ]) {
      const xx = a + u * wi,
        yy = y + v * h;
      l(xx, yy, xx + s * 0.68, yy + s, [184, 184, 184], 0.13);
    }
  }
}
export function outlet(t: Tools, x: number, y = 44) {
  const { round, l } = t;
  round(x - 1.35, y - 2.2, 2.7, 4.4, 0.23, detail, white);
  for (const offset of [-0.86, 0.86]) {
    round(x - 0.81, y + offset - 0.68, 1.62, 1.36, 0.48, detail, white, 0.13);
    for (const u of [x - 0.28, x + 0.28]) l(u, y + offset - 0.08, u, y + offset + 0.28, mid, 0.13);
  }
}
export function archTap(t: Tools, x: number, y: number) {
  const { round, l, b, a } = t;
  b(x - 1.6, y, 3.2, 0.64, graphite, white);
  round(x - 1.03, y + 0.56, 2.06, 4.94, 0.4, graphite, white);
  l(x - 0.65, y + 5.5, x - 0.65, y + 11, graphite);
  l(x + 0.65, y + 5.5, x + 0.65, y + 11, graphite);
  a(x + 3.5, y + 11, 4.15, 0, 180, graphite);
  a(x + 3.5, y + 11, 2.85, 0, 180, graphite);
  round(x + 6.07, y + 8.21, 1.86, 3, 0.36, graphite, white);
  l(x + 1, y + 3.25, x + 3.4, y + 5.3, mid, 0.3);
}
