"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useSpring, useTransform } from "motion/react";

import { usePrefersReducedMotion } from "@/lib/useMediaQuery";
import type { Lang } from "@/lib/routes";

const shotsEn = [
  { src: "/images/hotel/entrance.jpg", alt: "Entrance to Airis Residence", ratio: 0.689, caption: "Entrance" },
  { src: "/images/hotel/lobby.jpg", alt: "Lobby and lounge at Airis Residence", ratio: 0.5625, caption: "Lobby" },
  { src: "/images/rooms/luxe/01.jpg", alt: "Comfort Plus room, 30 m²", ratio: 0.75, caption: "Comfort Plus · 30 m²" },
  { src: "/images/hotel/reception.jpg", alt: "24/7 front desk", ratio: 0.5625, caption: "Front desk 24/7" },
  { src: "/images/hotel/bath-03.jpg", alt: "Bathroom with a rain shower", ratio: 1.03, caption: "Bathroom" },
  { src: "/images/hotel/lounge-01.jpg", alt: "Lounge area in the lobby", ratio: 0.5625, caption: "Lounge" },
  { src: "/images/rooms/standart-twin/01.jpg", alt: "Standart Twin room", ratio: 0.75, caption: "Standart Twin" },
  { src: "/images/hotel/lounge-03.jpg", alt: "Sofas by the window in the lobby", ratio: 0.5625, caption: "By the window" },
  { src: "/images/rooms/comfort/01.jpg", alt: "Comfort room, 25 m²", ratio: 0.75, caption: "Comfort · 25 m²" },
];

// ratio — ширина/высота фото. Карточка берёт высоту, а ширину считает
// по фото, поэтому вертикальные снимки не обрезаются.
const T = {
  ru: { eyebrow: "Галерея", title: "Как выглядит отель", aria: "Галерея отеля", side: "листайте вбок →", down: "листайте вниз →" },
  en: { eyebrow: "Gallery", title: "What the hotel looks like", aria: "Hotel gallery", side: "swipe sideways →", down: "scroll down →" },
} as const;

const shots = [
  { src: "/images/hotel/entrance.jpg", alt: "Вход в отель Airis Residence", ratio: 0.689, caption: "Вход" },
  { src: "/images/hotel/lobby.jpg", alt: "Лобби и зона отдыха Airis Residence", ratio: 0.5625, caption: "Лобби" },
  { src: "/images/rooms/luxe/01.jpg", alt: "Номер Comfort Plus, 30 м²", ratio: 0.75, caption: "Comfort Plus · 30 м²" },
  { src: "/images/hotel/reception.jpg", alt: "Круглосуточная стойка регистрации", ratio: 0.5625, caption: "Ресепшн 24/7" },
  { src: "/images/hotel/bath-03.jpg", alt: "Ванная комната с тропическим душем", ratio: 1.03, caption: "Ванная комната" },
  { src: "/images/hotel/lounge-01.jpg", alt: "Зона отдыха в лобби", ratio: 0.5625, caption: "Зона отдыха" },
  { src: "/images/rooms/standart-twin/01.jpg", alt: "Номер Standart Twin", ratio: 0.75, caption: "Standart Twin" },
  { src: "/images/hotel/lounge-03.jpg", alt: "Диваны у окна в лобби", ratio: 0.5625, caption: "У окна" },
  { src: "/images/rooms/comfort/01.jpg", alt: "Номер Comfort, 25 м²", ratio: 0.75, caption: "Comfort · 25 м²" },
];

function Caption({ caption, index, total }: { caption: string; index: number; total: number }) {
  return (
    <figcaption className="absolute bottom-4 left-4 flex items-center gap-3 md:bottom-5 md:left-5">
      <span className="font-display text-base text-cream md:text-lg">{caption}</span>
      <span className="text-[0.7rem] text-sand-400 md:text-xs">
        {String(index + 1).padStart(2, "0")}/{String(total).padStart(2, "0")}
      </span>
    </figcaption>
  );
}

function Head({ hint, lang }: { hint: string; lang: Lang }) {
  return (
    <div className="container-page mb-7 flex items-end justify-between gap-6 md:mb-8">
      <div>
        <p className="eyebrow">{T[lang].eyebrow}</p>
        <h2 className="mt-3 font-display text-[clamp(1.7rem,3.6vw,2.8rem)] text-cream">
          {T[lang].title}
        </h2>
      </div>
      <span className="hidden shrink-0 text-xs tracking-[0.14em] text-muted uppercase sm:block">
        {hint}
      </span>
    </div>
  );
}

/**
 * Десктоп: секция «залипает», а лента едет вбок за вертикальной прокруткой.
 * Телефон и планшет: обычный горизонтальный свайп со снапом — привычный жест,
 * и он не отбирает у пользователя контроль над скроллом страницы.
 *
 * Выбор варианта сделан через CSS, а не через JS: иначе после гидрации
 * секция меняла бы высоту (auto ↔ 320vh) и страница дёргалась бы.
 * Скрытая ветка ничего не стоит — картинки в ней ленивые и не грузятся.
 */
export function Gallery({ lang = "ru" }: { lang?: Lang }) {
  const reduced = usePrefersReducedMotion();
  if (reduced) return <GallerySwipe lang={lang} />;

  return (
    <>
      <div className="lg:hidden">
        <GallerySwipe lang={lang} />
      </div>
      <div className="hidden lg:block">
        <GalleryScrollDriven lang={lang} />
      </div>
    </>
  );
}

function GallerySwipe({ lang }: { lang: Lang }) {
  const list = lang === "en" ? shotsEn : shots;
  return (
    <section aria-label={T[lang].aria} className="bg-ink-900 py-16 md:py-24">
      <Head hint={T[lang].side} lang={lang} />
      {/* Отступы по краям через псевдоэлементы-распорки, чтобы снап
          не обрезал первую и последнюю карточку */}
      <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span aria-hidden className="w-1 shrink-0 md:w-6" />
        {list.map((shot, i) => (
          <figure
            key={shot.src}
            style={{ aspectRatio: shot.ratio }}
            className="relative h-[min(118vw,68svh)] max-w-[88vw] shrink-0 snap-center overflow-hidden rounded-card border border-white/8 shadow-lift sm:h-[62svh]"
          >
            <Image
              src={shot.src}
              alt={shot.alt}
              fill
              sizes="(max-width: 640px) 70vw, 45vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-linear-to-t from-ink-950/85 via-transparent to-transparent" />
            <Caption caption={shot.caption} index={i} total={list.length} />
          </figure>
        ))}
        <span aria-hidden className="w-1 shrink-0 md:w-6" />
      </div>
    </section>
  );
}

function GalleryScrollDriven({ lang }: { lang: Lang }) {
  const list = lang === "en" ? shotsEn : shots;
  const ref = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [travel, setTravel] = useState(0);

  // Считаем ход ленты по реальной ширине, а не процентом наугад:
  // иначе последние карточки либо не доезжают, либо уезжают в пустоту.
  useEffect(() => {
    const measure = () => {
      const track = trackRef.current;
      if (!track) return;
      setTravel(Math.max(0, track.scrollWidth - window.innerWidth + 40));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 90, damping: 26, mass: 0.4 });
  const x = useTransform(smooth, [0, 1], [0, -travel]);

  return (
    <section ref={ref} aria-label={T[lang].aria} className="relative h-[320vh] bg-ink-900">
      <div className="sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden">
        <Head hint={T[lang].down} lang={lang} />

        <motion.div ref={trackRef} className="flex gap-7 pl-10" style={{ x }}>
          {list.map((shot, i) => (
            <figure
              key={shot.src}
              style={{ aspectRatio: shot.ratio }}
              className="group relative h-[60vh] shrink-0 overflow-hidden rounded-card border border-white/8 shadow-deep"
            >
              <Image
                src={shot.src}
                alt={shot.alt}
                fill
                sizes="(max-width: 1600px) 40vw, 640px"
                className="object-cover transition-transform duration-700 can-hover:group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-linear-to-t from-ink-950/85 via-transparent to-transparent" />
              <Caption caption={shot.caption} index={i} total={list.length} />
            </figure>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
