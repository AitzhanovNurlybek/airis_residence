"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { IconWhatsApp } from "@/components/ui/Icons";
import { site } from "@/lib/site";
import type { Lang } from "@/lib/routes";

/**
 * Плавающая кнопка WhatsApp на телефоне, когда гость смотрит номера в Exely.
 *
 * Блок BookingHelp над формой на телефоне гость не видит: виджет Exely на
 * каждом шаге прокручивает страницу к своему началу, а иногда (не всегда —
 * проверено 2026-12-05 на одном и том же адресе) разворачивается на весь
 * экран: переносит #be-booking-form в <body>, ставит ему z-index 2147483630, а
 * всем остальным элементам body — display: none, вместе с шапкой и нашими
 * блоками. Сравнивает номера и цены гость как раз в этот момент.
 *
 * Поэтому кнопка — отдельный узел в конце body, поверх виджета. Если виджет
 * развернулся уже после её появления и спрятал узел, создаём его заново.
 *
 * Когда показывать. Только на телефоне (на компьютере блок над формой виден),
 * через 10 секунд на странице и когда форма выросла выше полутора экранов —
 * это список номеров, тариф или данные гостя. На первом шаге (даты и «Найти»)
 * форма короткая, и кнопка закрыла бы «Найти». Стоит справа над нижней
 * панелью виджета (цена и «далее», около 90 px).
 */
const T = {
  ru: { label: "Спросить", aria: "Спросить в WhatsApp", message: "Здравствуйте! Выбираю номер на сайте, подскажите, пожалуйста." },
  en: { label: "Ask us", aria: "Ask on WhatsApp", message: "Hello! I'm choosing a room on your website, could you help?" },
} as const;

const DELAY_MS = 10_000;

/** Форма Exely на шаге с номерами: заметно выше экрана. */
function widgetShowsRooms(): boolean {
  const form = document.getElementById("be-booking-form");
  return !!form && form.getBoundingClientRect().height > window.innerHeight * 1.5;
}

export function BookingHelpFloat({ lang = "ru" }: { lang?: Lang }) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 767px)");
    let node: HTMLDivElement | null = null;
    let ready = false;

    const drop = () => {
      if (!node) return;
      node.remove();
      node = null;
      setHost(null);
    };

    const sync = () => {
      if (!ready || !phone.matches || !widgetShowsRooms()) {
        drop();
        return;
      }
      // Узел на месте и виден — ничего не делаем. Спрятан виджетом — заново.
      if (node && node.isConnected && node.style.display !== "none") return;
      node?.remove();
      node = document.createElement("div");
      document.body.appendChild(node);
      setHost(node);
    };

    const timer = window.setTimeout(() => {
      ready = true;
      sync();
    }, DELAY_MS);
    // Размер формы меняется внутри iframe и событий не даёт — проверяем
    // по изменениям в body и раз в секунду.
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"], subtree: true, childList: true });
    const poll = window.setInterval(sync, 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(poll);
      observer.disconnect();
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
