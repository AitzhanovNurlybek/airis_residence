import { IconWhatsApp } from "@/components/ui/Icons";
import { site } from "@/lib/site";
import type { Lang } from "@/lib/routes";

/**
 * «Сомневаетесь? Спросите в WhatsApp» — над формой брони Exely.
 *
 * Зачем. Путь от «Забронировать» до формы гостя в Exely — четыре нажатия
 * (Найти → Выбрать номер → Выбрать тариф → данные), и на каждом гость может
 * споткнуться: на сегодня мест нет, не понял разницу Standart и Comfort, хочет
 * цену на три ночи. Кнопки WhatsApp на этой странице не было: плавающие
 * мессенджеры скрыты правилом в be-style.css, чтобы не налезать на корзину
 * виджета. Гость, который засомневался, просто закрывал вкладку.
 *
 * Ссылка ведёт на бота (site.contacts.whatsapp): он отвечает сразу и знает
 * цены и свободные номера на даты. Текст сообщения заполнен заранее — гостю
 * остаётся нажать «Отправить», а бот видит, что человек пришёл со страницы
 * брони. Клик считает ClickTracking (whatsapp_click в GA4 и Метрике).
 *
 * На странице блок стоит дважды: над формой и под ней (только телефоны).
 * Виджет Exely при загрузке и на каждом шаге сам прокручивает страницу к
 * своему началу, и на телефоне верхний блок оказывается выше экрана; нижний
 * гость видит, когда долистал список номеров и не выбрал.
 */
const T = {
  ru: {
    title: "Сомневаетесь с номером или датами?",
    text: "Напишите в WhatsApp: подберём номер и назовём цену на ваши даты. Отвечаем сразу, круглосуточно.",
    button: "Спросить в WhatsApp",
    message: "Здравствуйте! Выбираю номер на сайте, подскажите, пожалуйста.",
  },
  en: {
    title: "Not sure about the room or dates?",
    text: "Message us on WhatsApp: we'll suggest a room and quote the price for your dates. We reply right away, 24/7.",
    button: "Ask on WhatsApp",
    message: "Hello! I'm choosing a room on your website, could you help?",
  },
} as const;

export function BookingHelp({ lang = "ru", className = "mt-6" }: { lang?: Lang; className?: string }) {
  const t = T[lang];
  const href = `${site.contacts.whatsapp}?text=${encodeURIComponent(t.message)}`;
  return (
    <div className={`${className} flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 sm:flex-row sm:items-center sm:justify-between`}>
      <div className="text-sm leading-relaxed">
        <p className="font-medium text-cream">{t.title}</p>
        <p className="mt-1 text-cream/70">{t.text}</p>
      </div>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 text-sm font-medium text-white transition-transform can-hover:hover:scale-[1.03]"
      >
        <IconWhatsApp className="size-5" />
        {t.button}
      </a>
    </div>
  );
}
