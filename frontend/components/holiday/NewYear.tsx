"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import { isNewYearSeason, newYearNumber } from "@/lib/holiday";
import { usePrefersReducedMotion } from "@/lib/useMediaQuery";
import type { Lang } from "@/lib/routes";

const noop = () => () => {};

/**
 * Сезон проверяется только в браузере: на сервере всегда «нет», поэтому
 * разметка сервера и первого рендера совпадает, а снег появляется после
 * загрузки. Так сайт сам выключит оформление 11 января без пересборки.
 */
export function useNewYear(): boolean {
  return useSyncExternalStore(noop, () => isNewYearSeason(), () => false);
}

/* ─────────── Снег ─────────── */

type Flake = {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  phase: number;
  spin: number;
  angle: number;
  a: number;
  z: number; // глубина 0..1: 0 — далеко, 1 — у самого экрана
  sprite: number; // −1 — круглая крупинка, иначе номер кристалла
  blur: boolean; // ближний план — размытый, как в объективе
};

/** Рисует кристалл-снежинку из шести лучей с веточками в отдельный canvas. */
function makeCrystal(px: number, variant: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d")!;
  const r = px / 2 - 2;
  g.translate(px / 2, px / 2);
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.lineCap = "round";
  g.lineWidth = Math.max(1, px / 26);
  g.shadowColor = "rgba(190,220,255,0.9)";
  g.shadowBlur = px / 8;
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * Math.PI) / 3);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    // Веточки: у разных вариантов разная длина и положение
    const twigs = variant === 0 ? [0.45, 0.72] : variant === 1 ? [0.35, 0.6, 0.82] : [0.55];
    for (const t of twigs) {
      const len = r * (variant === 2 ? 0.42 : 0.26) * (1.1 - t * 0.5);
      g.moveTo(0, -r * t);
      g.lineTo(-len, -r * t - len);
      g.moveTo(0, -r * t);
      g.lineTo(len, -r * t - len);
    }
    g.stroke();
    g.restore();
  }
  // Сердцевина
  g.beginPath();
  g.arc(0, 0, Math.max(1.2, px / 18), 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,0.95)";
  g.fill();
  return c;
}

/**
 * Объёмный снег на canvas в три плана глубины: далёкие крупинки, средние
 * кристаллы и крупные размытые у самого экрана. При прокрутке снег
 * смещается с параллаксом и получает порыв ветра. 110 снежинок на
 * компьютере, 55 на телефоне. Не мешает кликам, стоит во фоновой вкладке, выключен для тех,
 * кто просил в системе меньше анимации.
 */
export function Snow() {
  const on = useNewYear();
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLCanvasElement>(null);

  // Класс на <html> включает праздничные стили карточек (globals.css)
  useEffect(() => {
    document.documentElement.classList.toggle("ny", on);
    return () => document.documentElement.classList.remove("ny");
  }, [on]);

  useEffect(() => {
    if (!on || reduced) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sprites = [0, 1, 2].map((v) => makeCrystal(Math.round(64 * dpr), v));
    // Размытые копии для ближнего плана (боке). Где ctx.filter не
    // поддерживается (старый Safari), будут просто чёткие.
    const blurred = sprites.map((sp) => {
      const c = document.createElement("canvas");
      c.width = c.height = sp.width;
      const g = c.getContext("2d")!;
      g.filter = `blur(${Math.round(3 * dpr)}px)`;
      g.drawImage(sp, 0, 0);
      return c;
    });
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];

    // Три плана: далёкие мелкие крупинки, средние кристаллы, ближние
    // крупные и размытые. Чем ближе, тем крупнее, быстрее и сильнее
    // смещается при прокрутке — так снег кажется объёмным.
    const make = (anyY: boolean): Flake => {
      const roll = Math.random();
      const z = roll < 0.55 ? Math.random() * 0.35 : roll < 0.9 ? 0.35 + Math.random() * 0.4 : 0.8 + Math.random() * 0.2;
      const crystal = z > 0.35 && Math.random() < 0.75;
      const size = crystal ? 8 + z * 26 + Math.random() * 6 : 1.2 + z * 4 + Math.random() * 1.5;
      return {
        x: Math.random() * w,
        y: anyY ? Math.random() * h : -40,
        size,
        vy: 0.25 + z * 1.1 + Math.random() * 0.25,
        vx: -0.2 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
        spin: (-0.5 + Math.random()) * 0.02,
        angle: Math.random() * Math.PI,
        a: z > 0.8 ? 0.35 + Math.random() * 0.25 : 0.4 + z * 0.5 + Math.random() * 0.15,
        z,
        sprite: crystal ? Math.floor(Math.random() * sprites.length) : -1,
        blur: z > 0.8,
      };
    };

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const count = w < 768 ? 55 : 110;
      flakes = Array.from({ length: count }, () => make(true)).sort((p, q) => p.z - q.z);
    };
    resize();

    let raf = 0;
    let last = performance.now();
    let lastScroll = window.scrollY;
    let wind = 0; // порыв от прокрутки, затухает сам
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 16.7, 3);
      last = now;
      // Прокрутка: снег смещается против движения страницы (параллакс)
      // и получает небольшой порыв — листаешь, и снег «оживает».
      const sy = window.scrollY;
      const dy = Math.max(-120, Math.min(120, sy - lastScroll));
      lastScroll = sy;
      wind = wind * 0.92 + dy * 0.02;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of flakes) {
        f.phase += 0.012 * dt;
        f.angle += f.spin * dt * (1 + Math.abs(wind) * 0.3);
        f.y += f.vy * dt - dy * (0.15 + f.z * 0.55);
        f.x += (f.vx + Math.sin(f.phase) * (0.25 + f.z * 0.4) + wind * f.z * 0.6) * dt;
        if (f.y > h + 40) Object.assign(f, make(false));
        if (f.y < -60) Object.assign(f, make(false), { y: h + 30 });
        if (f.x < -40) f.x = w + 40;
        if (f.x > w + 40) f.x = -40;
        ctx.globalAlpha = f.a;
        if (f.sprite < 0) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.size / 2, 0, Math.PI * 2);
          ctx.fillStyle = "#fff";
          ctx.fill();
        } else {
          const c = Math.cos(f.angle) * dpr;
          const si = Math.sin(f.angle) * dpr;
          ctx.setTransform(c, si, -si, c, f.x * dpr, f.y * dpr);
          const img = f.blur ? blurred[f.sprite] : sprites[f.sprite];
          ctx.drawImage(img, -f.size / 2, -f.size / 2, f.size, f.size);
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        lastScroll = window.scrollY;
        raf = requestAnimationFrame(tick);
      }
    };
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [on, reduced]);

  if (!on || reduced) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
    />
  );
}

/* ─────────── Колпак Деда Мороза на логотипе ─────────── */

export function SantaHat() {
  const on = useNewYear();
  if (!on) return null;
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 52"
      className="pointer-events-none absolute -top-2 -left-3.5 z-10 h-6 w-auto -rotate-[18deg] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] md:-top-2.5 md:h-7"
    >
      <path d="M8 40 C 12 18, 30 4, 46 8 C 54 10, 58 20, 56 30 L 50 26 C 46 18, 36 16, 30 22 C 24 28, 22 34, 22 40 Z" fill="#c8102e" />
      <path d="M46 8 C 54 10, 58 20, 56 30 L 52 28 C 52 20, 50 14, 46 8 Z" fill="#9b0b23" />
      <rect x="4" y="36" width="34" height="11" rx="5.5" fill="#f7fbff" />
      <circle cx="56" cy="32" r="6.5" fill="#f7fbff" />
    </svg>
  );
}

/* ─────────── Гирлянда под шапкой ─────────── */

const BULBS = ["#f2c14e", "#e2445c", "#4fb39a", "#5b8def", "#f2c14e", "#c86bd6"];

export function Garland() {
  const on = useNewYear();
  if (!on) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-full flex h-4 justify-around overflow-hidden px-2"
    >
      {/* Провод */}
      <svg className="absolute inset-x-0 top-0 h-3 w-full" preserveAspectRatio="none" viewBox="0 0 100 10">
        <path
          d="M0 1 Q 2.5 7 5 1 T 10 1 T 15 1 T 20 1 T 25 1 T 30 1 T 35 1 T 40 1 T 45 1 T 50 1 T 55 1 T 60 1 T 65 1 T 70 1 T 75 1 T 80 1 T 85 1 T 90 1 T 95 1 T 100 1"
          fill="none"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="0.6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {Array.from({ length: 20 }, (_, i) => {
        const c = BULBS[i % BULBS.length];
        return (
          <span
            key={i}
            className={`ny-bulb relative mt-1 size-2 rounded-full ${i >= 10 ? "hidden sm:block" : "block"}`}
            style={{
              background: c,
              boxShadow: `0 0 6px 2px ${c}88`,
              animationDelay: `${(i % 6) * 0.35}s`,
            }}
          />
        );
      })}
    </div>
  );
}

/* ─────────── Строка на первом экране ─────────── */

export function NewYearChip({ lang = "ru" }: { lang?: Lang }) {
  const on = useNewYear();
  if (!on) return null;
  const { year, arrived } = newYearNumber();
  const text =
    lang === "en"
      ? arrived
        ? `Happy New Year ${year}! Celebrate the holidays in central Almaty`
        : `Ring in ${year} in central Almaty — book your holiday stay`
      : arrived
        ? `С Новым ${year} годом! Праздники в центре Алматы`
        : `Встречайте ${year} год в центре Алматы`;
  return (
    <div className="mt-4">
      <p className="inline-flex items-center gap-2 rounded-full border border-sand-400/30 bg-wine-700/40 px-3.5 py-2 text-[0.75rem] text-sand-100 backdrop-blur-md sm:text-sm">
        <span aria-hidden>🎄</span>
        {text}
        <span aria-hidden>✨</span>
      </p>
    </div>
  );
}
