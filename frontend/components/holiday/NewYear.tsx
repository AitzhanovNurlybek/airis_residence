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

type Flake = { x: number; y: number; r: number; vy: number; vx: number; phase: number; a: number };

/**
 * Лёгкий снег на canvas: 70 снежинок на компьютере, 35 на телефоне.
 * Не мешает кликам, останавливается во фоновой вкладке, выключен для тех,
 * кто просил в системе меньше анимации.
 */
export function Snow() {
  const on = useNewYear();
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!on || reduced) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];

    const make = (anyY: boolean): Flake => ({
      x: Math.random() * w,
      y: anyY ? Math.random() * h : -10,
      r: 0.8 + Math.random() * 2.2,
      vy: 0.25 + Math.random() * 0.7,
      vx: -0.15 + Math.random() * 0.3,
      phase: Math.random() * Math.PI * 2,
      a: 0.35 + Math.random() * 0.5,
    });

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = w < 768 ? 35 : 70;
      flakes = Array.from({ length: count }, () => make(true));
    };
    resize();

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 16.7, 3);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.phase += 0.01 * dt;
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(f.phase) * 0.3) * dt;
        if (f.y > h + 10) Object.assign(f, make(false));
        if (f.x < -10) f.x = w + 10;
        if (f.x > w + 10) f.x = -10;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.a})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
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
