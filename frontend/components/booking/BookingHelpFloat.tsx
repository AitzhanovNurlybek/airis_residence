"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { IconWhatsApp } from "@/components/ui/Icons";
import { site } from "@/lib/site";
import type { Lang } from "@/lib/routes";

/**
 * Плавающая кнопка WhatsApp поверх развёрнутой формы Exely.
 *
 * На телефоне после «Найти» виджет Exely забирает страницу целиком: переносит
 * свой контейнер #be-booking-form в <body>, растягивает его на весь экран
 * (position: absolute, z-index 2147483630) и всем остальным элементам body
 * ставит display: none — шапке, подвалу, нашему блоку BookingHelp. Гость
 * сравнивает номера и цены именно в этом режиме, и спросить ему было не у кого.
 *
 * Поэтому кнопку создаём, только когда виджет развернулся, и отдельным узлом в
 * конце body: узлы, которые были на месте при разворачивании, виджет скрыл бы.
 * Появляется через 10 секунд — тем, кто выбрал сразу, она не нужна. Стоит
 * справа над нижней панелью виджета (цена и «далее», около 90 px).
 */
const T = {
  ru: { label: "Спросить", aria: "Спросить в WhatsApp", message: "Здравствуйте! Выбираю номер на сайте, подскажите, пожалуйста." },
  en: { label: "Ask us", aria: "Ask on WhatsApp", message: "Hello! I'm choosing a room on your website, could you help?" },
} as const;

const DELAY_MS = 10_000;

function widgetIsFullscreen(): boolean {
  const form = document.getElementById("be-booking-form");
  return !!form && form.style.position === "absolute" && Number(form.style.zIndex) > 1_000_000;
}

export function BookingHelpFloat({ lang = "ru" }: { lang?: Lang }) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let node: HTMLDivElement | null = null;
    let timer = 0;

    const sync = () => {
      if (widgetIsFullscreen()) {
        if (node || timer) return;
        timer = window.setTimeout(() => {
          timer = 0;
          if (node || !widgetIsFullscreen()) return;
          node = document.createElement("div");
          document.body.appendChild(node);
          setHost(node);
        }, DELAY_MS);
      } else {
        if (timer) {
          window.clearTimeout(timer);
          timer = 0;
        }
        if (node) {
          node.remove();
          node = null;
          setHost(null);
        }
      }
    };

    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"], subtree: true, childList: true });
    sync();
    return () => {
      observer.disconnect();
      if (timer) window.clearTimeout(timer);
      node?.remove();
    };
  }, []);

  if (!host) return null;
  const t = T[lang];
  return createPortal(
    <a
      href={`${site.contacts.whatsapp}?text=${encodeURIComponent(t.message)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.aria}
      style={{ zIndex: 2147483640 }}
      className="fixed right-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] inline-flex h-12 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-medium text-white shadow-[0_12px_30px_-8px_rgba(37,211,102,0.6)]"
    >
      <IconWhatsApp className="size-5" />
      {t.label}
    </a>,
    host,
  );
}
