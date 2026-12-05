"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import {
  CONSENT_GRANTED_EVENT,
  needsConsent,
  savedConsent,
} from "@/lib/consent";
import { YM_ID } from "@/lib/metrika";

type Ym = ((...args: unknown[]) => void) & { a?: unknown[]; l?: number };

/**
 * Яндекс Метрика.
 *
 * Зачем вторая аналитика рядом с GA4. Google Ads остановлен (2026-12-05), и
 * реклама идёт в Яндекс Директ, Instagram, TikTok, 2ГИС. Директ учится и
 * считает конверсии только по Метрике. Кроме того, Метрика лучше видит
 * гостей из России и Казахстана — тех, кто блокирует или не грузит Google.
 *
 * Номер счётчика — NEXT_PUBLIC_YM_ID в Vercel. Нет номера — счётчика нет.
 * Европейцам (по часовому поясу) — только после «Согласен» в баннере, как
 * и cookie Google (см. Analytics.tsx).
 *
 * Сайт — Next.js: при переходе между страницами браузер не перезагружает
 * страницу, поэтому каждый переход отправляем в Метрику сами («hit»).
 */
export function YandexMetrika() {
  const pathname = usePathname();
  const started = useRef(false);
  const lastUrl = useRef("");

  useEffect(() => {
    if (!YM_ID) return;

    function start() {
      if (started.current) return;
      started.current = true;
      const w = window as unknown as { ym?: Ym };
      if (!w.ym) {
        const stub: Ym = (...args: unknown[]) => {
          (stub.a = stub.a || []).push(args);
        };
        stub.l = Date.now();
        w.ym = stub;
        const script = document.createElement("script");
        script.async = true;
        script.src = "https://mc.yandex.ru/metrika/tag.js";
        document.head.appendChild(script);
      }
      w.ym!(YM_ID, "init", {
        clickmap: true,
        trackLinks: true,
        accurateTrackBounce: true,
        // Вебвизор (запись сеансов) выключен: на сайте есть чат и формы
        // заявок. Включать — только поправив политику конфиденциальности.
        webvisor: false,
      });
      lastUrl.current = window.location.href;
    }

    if (!needsConsent() || savedConsent() === "granted") {
      start();
      return;
    }
    window.addEventListener(CONSENT_GRANTED_EVENT, start, { once: true });
    return () => window.removeEventListener(CONSENT_GRANTED_EVENT, start);
  }, []);

  // Переходы внутри сайта: первый просмотр отправляет сама инициализация.
  useEffect(() => {
    if (!started.current) return;
    const url = window.location.href;
    if (url === lastUrl.current) return;
    const ym = (window as unknown as { ym?: Ym }).ym;
    if (ym)
      ym(YM_ID, "hit", url, {
        referer: lastUrl.current,
        title: document.title,
      });
    lastUrl.current = url;
  }, [pathname]);

  return null;
}
