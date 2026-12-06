"use client";

import { useEffect, useRef } from "react";
import { apiHeaders, apiUrl } from "./api";

// Animated "market data" wordmark. The word is rendered once on an offscreen canvas; its alpha mask decides which
// monospace grid cells carry live-looking tokens. "CLADE" assembles once (scramble + fade in) and then stays on
// screen for good, shimmering like a live feed. Colours follow the app's green palette.

// Green palette (matches --green #2b5c3e): bright mint for up, deep sage for down, mid green for neutral.
const UP = "#9be3b0";
const DOWN = "#4f8f66";
const NEUTRAL = "#6fbf86";
const FLASH = "#f2fff5";
const palette = [UP, DOWN, NEUTRAL, FLASH] as const;
const SCRAMBLE = "0123456789$%+-.#▲▼ℏABCDEFGHIKLMNOPRSTUVWXYZ";

const ASSEMBLE = 1.2;
const HOLD = 3;
const DISSOLVE = 1;
const GAP = 0.4;
const OVERLAP = 0.3;
const FADE = 0.35;
const TICK = 0.1; // shimmer re-roll interval, seconds
const SPECIAL_WORDS = ["EARN", "EVOLVE"];
const KEEP_WORD = true;

const staticTokens = ["0.50ℏ", "+2.4%", "-1.1%", "▲", "▼", "UP", "DOWN", "0.72", "BRIER 0.18", "HCS#21", "EPOCH", "BIRTH", "RETIRE", "$0.049"];

type Token = { text: string; color: number };

function tone(text: string) {
  if (/^(UP|▲|\+)/.test(text)) return 0;
  if (/^(DOWN|▼|-)/.test(text)) return 1;
  return 2;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

type Layer = { mask: Uint8Array; start: number; inDelay: Float32Array; outDelay: Float32Array; fall: Float32Array; next?: number };

export function CladeFooter() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!wrap || !canvas || !context) return;
    const ctx = context;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const random = mulberry32(0xc1ade);
    const pool: Token[] = staticTokens.map((text) => ({ text, color: tone(text) }));
    const pick = () => {
      if (random() < 0.25) {
        const digits = String(Math.floor(10 ** (1 + random() * 4)));
        return { text: digits, color: 2 };
      }
      return pool[Math.floor(random() * pool.length)]!;
    };

    let width = 0, height = 0, cols = 0, rows = 0, cellW = 0, cellH = 0, font = 9;
    let chars: string[] = [];
    let colors = new Uint8Array(0);
    let background: HTMLCanvasElement | undefined;
    let layers: Layer[] = [];
    let cycle = 0;
    let clock = 0;
    let shimmerAt = 0;
    let flashes: number[] = [];
    const mouse = { x: -1e4, y: -1e4 };

    function wordFor(index: number) {
      if (KEEP_WORD) return "CLADE";
      return index % 3 === 2 ? SPECIAL_WORDS[Math.floor(index / 3) % SPECIAL_WORDS.length]! : "CLADE";
    }

    function buildMask(word: string) {
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.round(width));
      off.height = Math.max(1, Math.round(height));
      const o = off.getContext("2d", { willReadFrequently: true })!;
      const family = "900 100px 'Arial Black', 'Helvetica Neue', system-ui, sans-serif";
      o.font = family;
      const measured = o.measureText(word).width || 1;
      const size = Math.min(height * 0.86, (width * 0.9 / measured) * 100);
      o.font = family.replace("100px", `${size}px`);
      o.textAlign = "center";
      o.textBaseline = "middle";
      o.fillStyle = "#000";
      o.fillText(word, off.width / 2, off.height / 2 + size * 0.04);
      const data = o.getImageData(0, 0, off.width, off.height).data;
      const mask = new Uint8Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = Math.min(off.width - 1, Math.floor(c * cellW + cellW / 2));
          const y = Math.min(off.height - 1, Math.floor(r * cellH + cellH / 2));
          mask[r * cols + c] = data[(y * off.width + x) * 4 + 3]! > 128 ? 1 : 0;
        }
      }
      return mask;
    }

    function makeLayer(word: string, start: number): Layer {
      const count = cols * rows;
      const inDelay = new Float32Array(count);
      const outDelay = new Float32Array(count);
      const fall = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const x = (i % cols) / Math.max(1, cols - 1);
        inDelay[i] = (0.55 * random() + 0.45 * x) * (ASSEMBLE - FADE);
        outDelay[i] = random() * (DISSOLVE - FADE);
        fall[i] = random() < 0.35 ? 4 + random() * 6 : 0;
      }
      return { mask: buildMask(word), start, inDelay, outDelay, fall };
    }

    function writeToken(at: number) {
      const token = pick();
      const row = Math.floor(at / cols);
      for (let k = 0; k < token.text.length; k++) {
        const index = at + k;
        if (Math.floor(index / cols) !== row) break;
        chars[index] = token.text[k]!;
        colors[index] = token.color;
      }
    }

    function layout() {
      const rect = wrap!.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      font = width < 640 ? 8 : 9.5;
      cellW = font * 0.6;
      cellH = font * 1.1;
      cols = Math.max(1, Math.floor(width / cellW));
      rows = Math.max(1, Math.floor(height / cellH));
      chars = new Array(cols * rows).fill(" ");
      colors = new Uint8Array(cols * rows);
      for (let i = 0; i < cols * rows;) {
        writeToken(i);
        i += pick().text.length + 1;
      }
      // Faint background characters never change, so they are drawn once.
      background = document.createElement("canvas");
      background.width = canvas!.width;
      background.height = canvas!.height;
      const b = background.getContext("2d")!;
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      const vignette = b.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.6);
      vignette.addColorStop(0, "rgba(43, 92, 62, 0.35)");
      vignette.addColorStop(1, "rgba(0, 0, 0, 0)");
      b.fillStyle = vignette;
      b.fillRect(0, 0, width, height);
      b.font = `${font}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      b.textBaseline = "top";
      b.globalAlpha = 0.05;
      b.fillStyle = NEUTRAL;
      for (let i = 0; i < chars.length; i++) b.fillText(chars[i]!, (i % cols) * cellW, Math.floor(i / cols) * cellH);
      layers = [makeLayer(wordFor(cycle), clock)];
    }

    function advance() {
      // The word stays forever: no dissolve, no next word.
      if (KEEP_WORD) return;
      const current = layers[layers.length - 1]!;
      if (current.next === undefined) {
        const nextWord = wordFor(cycle + 1);
        const dissolveStart = current.start + ASSEMBLE + HOLD;
        current.next = nextWord !== wordFor(cycle) ? dissolveStart + DISSOLVE - OVERLAP : dissolveStart + DISSOLVE + GAP;
      }
      if (clock >= current.next) {
        cycle++;
        layers.push(makeLayer(wordFor(cycle), current.next));
      }
      layers = layers.filter((layer) => clock < layer.start + ASSEMBLE + HOLD + DISSOLVE + 0.05);
    }

    function shimmer() {
      const on: number[] = [];
      const layer = layers[layers.length - 1]!;
      for (let i = 0; i < layer.mask.length; i++) if (layer.mask[i]) on.push(i);
      if (!on.length) return;
      // About 6% of the word's cells re-roll per tick; tokens are several cells long.
      const writes = Math.max(1, Math.round(on.length * 0.06 / 3));
      for (let n = 0; n < writes; n++) writeToken(on[Math.floor(random() * on.length)]!);
      // Faster re-roll near the pointer.
      const near = on.filter((i) => Math.hypot((i % cols) * cellW - mouse.x, Math.floor(i / cols) * cellH - mouse.y) < 60);
      for (let n = 0; n < Math.min(near.length, 6); n++) writeToken(near[Math.floor(random() * near.length)]!);
      flashes = Array.from({ length: 3 }, () => on[Math.floor(random() * on.length)]!);
    }

    function scrambleChar(index: number, time: number) {
      const step = Math.floor(time / 0.05);
      return SCRAMBLE[(index * 7919 + step * 104729) % SCRAMBLE.length]!;
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      if (background) ctx.drawImage(background, 0, 0, width, height);
      ctx.font = `${font}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
      ctx.textBaseline = "top";
      const count = cols * rows;
      const alpha = new Float32Array(count);
      const drop = new Float32Array(count);
      const glyph: string[] = new Array(count);
      for (const layer of layers) {
        const local = clock - layer.start;
        const out = KEEP_WORD ? -1 : local - (ASSEMBLE + HOLD);
        for (let i = 0; i < count; i++) {
          if (!layer.mask[i]) continue;
          const intoIn = local - layer.inDelay[i]!;
          if (intoIn < 0) continue;
          let a = easeOutCubic(intoIn / FADE);
          let text = intoIn < 0.2 ? scrambleChar(i, clock) : chars[i]!;
          let y = 0;
          if (out > 0) {
            const intoOut = out - layer.outDelay[i]!;
            if (intoOut > 0) {
              const q = easeOutCubic(intoOut / FADE);
              a *= 1 - q;
              y = layer.fall[i]! * q;
              if (intoOut < 0.06) text = scrambleChar(i + 13, clock);
            }
          }
          if (a > alpha[i]!) { alpha[i] = a; drop[i] = y; glyph[i] = text; }
        }
      }
      const flashSet = new Set(flashes);
      for (let pass = 0; pass < palette.length; pass++) {
        ctx.fillStyle = palette[pass]!;
        for (let i = 0; i < count; i++) {
          const a = alpha[i]!;
          if (a < 0.01) continue;
          const isFlash = flashSet.has(i);
          if ((pass === 3) !== isFlash || (!isFlash && colors[i] !== pass)) continue;
          const x = (i % cols) * cellW;
          const y = Math.floor(i / cols) * cellH + drop[i]!;
          const boost = Math.hypot(x - mouse.x, y - mouse.y) < 60 ? 1 : 0.82;
          ctx.globalAlpha = Math.min(1, a * boost);
          ctx.fillText(glyph[i] ?? chars[i]!, x, y);
        }
      }
      ctx.globalAlpha = 1;
      flashes = [];
    }

    let frame = 0;
    let last = 0;
    let visible = true;
    let running = false;

    function loop(now: number) {
      const dt = Math.min(0.1, (now - last) / 1000 || 0);
      last = now;
      clock += dt;
      shimmerAt += dt;
      advance();
      if (shimmerAt >= TICK) { shimmerAt = 0; shimmer(); }
      draw();
      frame = requestAnimationFrame(loop);
    }

    function setRunning() {
      const should = !reduced && visible && document.visibilityState === "visible";
      if (should && !running) {
        running = true;
        last = performance.now();
        frame = requestAnimationFrame(loop);
      } else if (!should && running) {
        running = false;
        cancelAnimationFrame(frame);
      }
    }

    function staticFrame() {
      // The fully assembled CLADE, one frame, no motion.
      clock = layers[0]!.start + ASSEMBLE + 0.5;
      draw();
    }

    layout();
    if (reduced) staticFrame();

    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const resize = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { layout(); if (reduced) staticFrame(); }, 150);
    });
    resize.observe(wrap);
    const intersection = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); setRunning(); });
    intersection.observe(wrap);
    document.addEventListener("visibilitychange", setRunning);
    const move = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = event.clientX - rect.left;
      mouse.y = event.clientY - rect.top;
    };
    const leave = () => { mouse.x = -1e4; mouse.y = -1e4; };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    setRunning();

    // Real values from the agents, if reachable. Never blocks rendering; failures keep the static pool.
    const controller = new AbortController();
    const fetchTimer = setTimeout(() => controller.abort(), 5000);
    fetch(apiUrl("/api/fleet"), { headers: apiHeaders, signal: controller.signal })
      .then((response) => (response.ok ? response.json() : undefined))
      .then((fleet: { decision?: { epoch?: number; accounts?: { nextPriceTinybar?: string; skill?: number | null }[] }; epochPublication?: { sequence?: string } } | undefined) => {
        if (!fleet) return;
        for (const agent of fleet.decision?.accounts ?? []) {
          if (agent.nextPriceTinybar && /^\d+$/.test(agent.nextPriceTinybar)) pool.push({ text: `${(Number(agent.nextPriceTinybar) / 1e8).toFixed(3)}ℏ`, color: 2 });
          if (typeof agent.skill === "number") pool.push({ text: agent.skill.toFixed(2), color: 2 });
        }
        if (fleet.decision?.epoch) pool.push({ text: `EPOCH ${fleet.decision.epoch}`, color: 2 });
        if (fleet.epochPublication?.sequence) pool.push({ text: `HCS#${fleet.epochPublication.sequence}`, color: 2 });
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(fetchTimer));

    return () => {
      controller.abort();
      clearTimeout(fetchTimer);
      cancelAnimationFrame(frame);
      clearTimeout(resizeTimer);
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", setRunning);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <footer className="clade-footer">
      <svg className="clade-footer-dots" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="clade-footer-dot" width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="6" cy="6" r="1.1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#clade-footer-dot)" />
      </svg>
      <svg className="clade-footer-trace" viewBox="0 0 1200 12" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d="M0 2 H320 L330 10 H520 L530 2 H760 L770 10 H900 L910 2 H1200" vectorEffect="non-scaling-stroke" />
      </svg>
      <div ref={wrapRef} className="clade-footer-word">
        <canvas ref={canvasRef} aria-hidden="true" />
        <span className="visually-hidden">Clade</span>
      </div>
      <div className="clade-footer-bar">
        <span className="clade-footer-brand"><span className="clade-footer-mark" aria-hidden="true">C</span>© 2026 Clade</span>
        <a href="https://clade-snowy.vercel.app" target="_blank" rel="noopener noreferrer">clade-snowy.vercel.app</a>
      </div>
    </footer>
  );
}
