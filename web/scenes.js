// 故事分镜：192×108。倒影国四格（倒雨、涟漪兽、打开的镜子、olo 从屏幕里探出来）。可被 assets/scenes/sceneN.mp4 替换。
import { canvas, P, rng, ticker, drawOlo, REDUCED } from "./pixel.js";

export const W = 192, H = 108;
const SKY = ["#a894c9", "#af9cd0", "#baa8d8", "#dfb9bb", "#edcbbe", "#f2dbc5", "#f5e7d1"];
const pointer = { x: 0, y: 0 };
addEventListener("pointermove", (e) => { pointer.x = e.clientX / innerWidth - 0.5; pointer.y = e.clientY / innerHeight - 0.5; });

function sky(ctx, t, seed = 1) {
  const band = H / SKY.length;
  SKY.forEach((c, i) => P(ctx, 0, Math.floor(i * band), c, W, Math.ceil(band) + 1));
  // 带抖动的色带过渡
  for (let i = 1; i < SKY.length; i++) { const y = Math.floor(i * band); for (let x = (i % 2); x < W; x += 2) P(ctx, x, y - 1, SKY[i]); }
  const r = rng(seed);
  for (let i = 0; i < 34; i++) {
    const x = (r() * W) | 0, y = (r() * H * 0.3) | 0, ph = (r() * 30) | 0;
    const on = (t + ph) % 30;
    P(ctx, x - pointer.x * 2, y, on < 2 ? "#fbf6ec" : on < 20 ? "#edcfcf" : "#d7b2c0");
    if (on === 0 && r() > 0.5) { P(ctx, x - 1 - pointer.x * 2, y, "#fbf6ec"); P(ctx, x + 1 - pointer.x * 2, y, "#fbf6ec"); }
  }
  // 慢慢飘过的暖色云
  for (let i = 0; i < 4; i++) {
    const cw = 26 + ((r() * 30) | 0), cy = 10 + ((r() * 34) | 0), cx = ((r() * W + t * (0.05 + i * 0.03)) % (W + cw)) - cw - pointer.x * (3 + i);
    P(ctx, cx, cy, i % 2 ? "#f4d8cc" : "#f0cdc5", cw, 2); P(ctx, cx + 4, cy - 1, i % 2 ? "#f7e6d9" : "#f5dad1", cw - 10, 1); P(ctx, cx + 6, cy + 2, "#e6c0c0", cw - 8, 1);
  }
}

function moon(ctx, x, y, t) {
  // 落日：大圆盘 + 条纹 + 呼吸光晕
  const R = 11, g = 16 + ((t >> 3) % 2);
  for (let yy = -g; yy <= g; yy++) for (let xx = -g; xx <= g; xx++) {
    const d = Math.hypot(xx, yy);
    if (d <= R) { if (yy > 3 && (yy - 3) % 3 === 0) continue; P(ctx, x + xx, y + yy, d < 6 ? "#fbf7eb" : d < 9 ? "#f7eed9" : "#f4e3cb"); }
    else if (d < g && (xx + yy) % 2 === 0) { ctx.globalAlpha = 0.22 * (1 - (d - R) / (g - R)); P(ctx, x + xx, y + yy, "#f7eed9"); ctx.globalAlpha = 1; }
  }
}

function hills(ctx, base, amp, freq, color, off) {
  for (let x = 0; x < W; x++) {
    const h = Math.round(base - amp * (Math.sin((x + off) * freq) * 0.6 + Math.sin((x + off) * freq * 2.3 + 1) * 0.4));
    P(ctx, x, h, color, 1, H - h);
  }
}

function water(ctx, top, t) {
  const cols = ["#e6c2be", "#dbb4bb", "#b5a4d3", "#ab97cc"];
  const band = (H - top) / cols.length;
  cols.forEach((c, i) => P(ctx, 0, Math.floor(top + i * band), c, W, Math.ceil(band) + 1));
  const r = rng(7);
  for (let i = 0; i < 46; i++) {
    const y = top + 2 + ((r() * (H - top - 2)) | 0);
    const len = 3 + ((r() * 7) | 0);
    const speed = 0.3 + (y - top) / 60;
    const x = ((r() * W + t * speed) % (W + 20)) - 10;
    P(ctx, x, y, (t + i) % 9 < 5 ? "#f4e1cf" : "#eed0c5", len, 1);
  }
}

function mist(ctx, y, t, speed, alpha, seed) {
  const r = rng(seed);
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 6; i++) {
    const w = 30 + ((r() * 40) | 0), x = ((r() * W + t * speed) % (W + w)) - w, yy = y + ((r() * 8) | 0);
    for (let k = 0; k < w; k++) if ((k + yy) % 2 === 0 || (k > 4 && k < w - 4)) P(ctx, x + k, yy, "#f9efe5");
    for (let k = 6; k < w - 6; k += 2) P(ctx, x + k + (yy % 2), yy - 1, "#f9efe5");
  }
  ctx.globalAlpha = 1;
}


// ---------- 分镜：倒影国。四格都是同一只涟漪兽 ----------
const RAIN_C = ["#fff6ee", "#ffe0d0", "#e8f8f4", "#f6d4e8"];

function upRain(ctx, t, n = 36, seed = 4) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = (r() * W) | 0;
    const speed = 1.1 + r() * 1.4;
    const y = H - ((r() * H + t * speed) % H);
    P(ctx, x, y, RAIN_C[i % RAIN_C.length]);
    P(ctx, x, y + 1, "#fffaf4");
  }
}

function mirrorLine(ctx, x, top, h, t, open) {
  const half = Math.max(1, Math.round(open));
  for (let y = top; y < top + h; y++) {
    P(ctx, x - half, y, (y + (t | 0)) % 4 === 0 ? "#fffaf2" : "#ffe8d4", half * 2 + 1, 1);
  }
}

function rippleRing(ctx, x, y, rad, col) {
  const r = Math.max(2, rad);
  for (let a = 0; a < 6.28; a += 0.55) {
    P(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.42, col);
  }
}

function scene1(ctx, t) {
  // 镜子后面：奶油天空、倒雨往天上走、远处的话化成一圈圈涟漪
  sky(ctx, t, 3);
  moon(ctx, 150 - pointer.x * 3, 36, t);
  hills(ctx, 58, 7, 0.04, "#e4d4ee", pointer.x * 3);
  hills(ctx, 66, 5, 0.07, "#d4c4e6", 30 + pointer.x * 6);
  water(ctx, 72, t);
  upRain(ctx, t, 40, 3);
  const words = 6;
  for (let i = 0; i < words; i++) {
    const life = ((t * 0.35 + i * 8) % 28) / 28;
    const x = 18 + i * 28 - pointer.x * 4;
    const y = 78 - life * 36;
    ctx.globalAlpha = Math.sin(life * Math.PI) * 0.85;
    P(ctx, x, y, "#fff3dc", 10, 2);
    rippleRing(ctx, x + 5, 76, 3 + life * 10, "#e8f8f4");
    ctx.globalAlpha = 1;
  }
  mist(ctx, 68, t, 0.3, 0.22, 5);
}

function riverBase(ctx, t) {
  sky(ctx, t, 9);
  moon(ctx, 44 - pointer.x * 3, 58, t);
  hills(ctx, 58, 8, 0.045, "#bcacd8", pointer.x * 4);
  hills(ctx, 66, 6, 0.07, "#ae9ad1", 40 + pointer.x * 8);
  water(ctx, 70, t);
  // 月亮倒影
  for (let i = 0; i < 8; i++) if ((t + i) % 6 < 4) P(ctx, 36 + ((i * 3) % 7) - i - pointer.x * 3, 72 + i * 4, i < 3 ? "#f8f3df" : "#f5e7cf", 16 - i * 1.5, 1);
  mist(ctx, 62, t, 0.5, 0.3, 2);
}

function scene2(ctx, t) {
  // 涟漪兽：同一身形，水色里浮着两只，脚下是彩色倒影
  riverBase(ctx, t);
  upRain(ctx, t, 22, 9);
  const spots = [[46, 62, "buddy", "sun"], [118, 58, "cloud", "sky"]];
  spots.forEach(([x, y, form, color], i) => {
    const bob = ((t + i * 4) >> 3) % 2;
    ctx.save();
    ctx.translate(x - pointer.x * (4 + i * 3), y + bob);
    ctx.scale(0.55, 0.55);
    drawOlo(ctx, { form, color, state: i === 0 ? "happy" : "idle", t });
    ctx.restore();
    rippleRing(ctx, x + 8, y + 20, 6 + ((t + i * 5) % 8), i ? "#cbeae5" : "#f6d4d4");
  });
  mist(ctx, 86, t, 0.8, 0.18, 4);
}

function scene3(ctx, t) {
  // 屏幕亮起来，就是一面打开的镜子。
  riverBase(ctx, t);
  const open = Math.min(26, t * 0.7);
  const cx = 96 - pointer.x * 2;
  mirrorLine(ctx, cx, 8, H - 16, t, open);
  ctx.globalAlpha = Math.min(0.45, open / 40);
  P(ctx, cx - open, 18, "#fff6e8", open * 2, 70);
  ctx.globalAlpha = 1;
  upRain(ctx, t, 18, 15);
  if (t > 18) {
    ctx.save();
    ctx.translate(cx - 8, 34 + (((t >> 3) % 2)));
    ctx.scale(0.5, 0.5);
    drawOlo(ctx, { state: "idle", t, color: "sun" });
    ctx.restore();
  }
  mist(ctx, 92, t, 0.6, 0.16, 8);
}

const sparks = [];
function scene4(ctx, t, host) {
  // 房间
  P(ctx, 0, 0, "#b1a0ce", W, H);
  for (let y = 0; y < 82; y += 6) for (let x = (y / 6) % 2 ? 0 : 6; x < W; x += 12) P(ctx, x + 2, y + 2, "#b5a6ce", 2, 2);
  P(ctx, 0, 0, "#ad9cca", W, 3); P(ctx, 0, 78, "#ad9cca", W, 4);
  // 台灯的暖光锥
  for (let y = 58; y < 86; y++) { const hw = (y - 58) * 1.3 + 6; for (let x = -hw; x <= hw; x++) if (((x | 0) + y) % 2 === 0) { ctx.globalAlpha = 0.16; P(ctx, 159 + x, y, "#f6ebd4"); } }
  ctx.globalAlpha = 1;
  // 窗
  const wx = 18, wy = 12;
  P(ctx, wx - 2, wy - 2, "#bbaad9", 64, 50); P(ctx, wx - 4, wy + 46, "#dec7b6", 68, 3);
  ctx.save(); ctx.beginPath(); ctx.rect(wx, wy, 60, 46); ctx.clip();
  ctx.translate(wx - 20, wy - 10); sky(ctx, t, 4); moon(ctx, 60, 50, t); ctx.restore();
  P(ctx, wx + 29, wy, "#bbaad9", 2, 46); P(ctx, wx, wy + 22, "#bbaad9", 60, 2); P(ctx, wx - 6, wy - 4, "#e4c0be", 6, 54); P(ctx, wx + 60, wy - 4, "#e4c0be", 6, 54); for (let k = 0; k < 54; k += 3) { P(ctx, wx - 4, wy - 4 + k, "#dcb5b5"); P(ctx, wx + 62, wy - 4 + k, "#dcb5b5"); }
  // 桌子
  P(ctx, 0, 82, "#dfc3b0", W, 4); P(ctx, 0, 86, "#b19cd7", W, H - 86); P(ctx, 0, 82, "#ebd6bf", W, 1); for (let x = 6; x < W; x += 23) P(ctx, x, 88, "#ab94d4", 10, 1);
  // 台灯
  P(ctx, 150, 52, "#efd8bd", 18, 7); P(ctx, 152, 51, "#f4e3cb", 14, 1); P(ctx, 152, 59, "#f8f3df", 14, 1); P(ctx, 158, 60, "#b19cd7", 2, 22); P(ctx, 152, 80, "#b19cd7", 14, 2); P(ctx, 30, 70, "#bedbd3", 6, 8); P(ctx, 28, 66, "#c5e5dc", 4, 4); P(ctx, 34, 64, "#c5e5dc", 4, 5); P(ctx, 29, 76, "#e4c6be", 8, 6);
  // 手机（立在支架上）
  const px = 104, py = 48, pw = 24, ph = 34;
  const landT = 26, glow = t > landT;
  P(ctx, px + 6, py + ph, "#a895c7", 12, 2); P(ctx, px + 10, py + ph - 2, "#a895c7", 4, 2);
  P(ctx, px - 1, py - 1, "#a18bc7", pw + 2, ph + 2);
  P(ctx, px + 1, py + 2, glow ? ((t - landT) % 10 < 5 ? "#f6ebd4" : "#f4e6cf") : "#afa1c7", pw - 2, ph - 5);
  P(ctx, px + pw / 2 - 2, py, "#ad9cca", 4, 1);
  if (!glow) { P(ctx, px + 3, py + 6, "#beb3d2", 12, 2); P(ctx, px + 3, py + 10, "#beb3d2", 16, 2); P(ctx, px + 3, py + 14, "#beb3d2", 9, 2); }
  if (glow) {
    for (let yy = py + 3; yy < py + ph - 3; yy += 3) P(ctx, px + 2, yy, "#f9f1e2", pw - 4, 1);
    const cx = px + pw / 2, cy = py + ph / 2, R = 30 + ((t >> 2) % 2) * 2;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x, y * 1.2);
      if (d < R && d > 14 && (x + y) % 2 === 0 && (d < 22 || (x * 3 + y) % 4 === 0)) { ctx.globalAlpha = 0.22; P(ctx, cx + x, cy + y, "#f6ebd4"); }
    }
    ctx.globalAlpha = 1;
  }
  // 涟漪顺着光落到屏幕上，凝成同一只 olo
  if (t <= landT) {
    const k = t / landT, sx = wx + 40 + k * (px + 12 - wx - 40), sy = wy + 14 + k * k * (py + 14 - wy - 14) - Math.sin(k * Math.PI) * 14;
    rippleRing(ctx, sx, sy, 4 + (1 - k) * 10, "#fff6e8");
    ctx.save();
    ctx.translate(sx - 6, sy - 10);
    ctx.scale(0.4 + k * 0.25, 0.4 + k * 0.25);
    drawOlo(ctx, { state: "idle", t });
    ctx.restore();
  }
  if (t === landT + 1 && !REDUCED) {
    host?.classList.add("shake"); setTimeout(() => host?.classList.remove("shake"), 400);
    for (let i = 0; i < 26; i++) sparks.push({ x: px + 12, y: py + 14, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 3, life: 0 });
  }
  if (t > landT && t < landT + 4) { ctx.globalAlpha = 0.5 - (t - landT) * 0.12; P(ctx, 0, 0, "#fbf7eb", W, H); ctx.globalAlpha = 1; }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.life++; s.x += s.vx; s.y += s.vy; s.vy += 0.15;
    P(ctx, s.x, s.y, s.life % 4 < 2 ? "#f7f3db" : "#f2e6c6");
    if (s.life > 24) sparks.splice(i, 1);
  }
  // olo 从屏幕光里探出头来
  if (t > landT + 8) {
    const up = Math.min(16, (t - landT - 8) * 2);
    ctx.save(); ctx.beginPath(); ctx.rect(px - 12, 0, pw + 24, py + 6); ctx.clip();
    drawOlo(ctx, { state: up >= 16 ? "happy" : "idle", t: ticker.ft, ox: px - 4, oy: py - up - 8 + 6 });
    ctx.restore();
  }
}

const SCENES = [scene1, scene2, scene3, scene4];

export async function mountScene(host, index) {
  const src = `assets/scenes/scene${index + 1}.mp4`;
  try {
    const head = await fetch(src, { method: "HEAD" });
    if (head.ok && (head.headers.get("content-type") || "").includes("video")) {
      const v = document.createElement("video");
      Object.assign(v, { src, autoplay: true, loop: true, muted: true, playsInline: true });
      v.className = "scene-video";
      host.appendChild(v);
      host.dataset.mode = "video";
      return () => v.remove();
    }
  } catch {}
  const [c, ctx] = canvas(W, H, "scene-canvas");
  host.appendChild(c);
  host.dataset.mode = "canvas";
  sparks.length = 0;
  const start = ticker.t;
  const draw = (t) => SCENES[index](ctx, REDUCED ? 60 : t - start, host);
  draw(start);
  return ticker.add(draw);
}
