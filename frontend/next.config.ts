import type { NextConfig } from "next";

/**
 * Фотографии, загруженные через админку, лежат на бэкенде и отдаются
 * с его домена. next/image оптимизирует только разрешённые источники,
 * поэтому домен бэкенда нужно указать явно.
 */
function mediaPatterns(): NonNullable<NextConfig["images"]>["remotePatterns"] {
  // BACKEND_URL — когда фото лежат на диске бэкенда и отдаются им же.
  // NEXT_PUBLIC_MEDIA_BASE — когда включено S3-хранилище: там свой домен
  // и свои пути (rooms/...), а не /media/.
  const sources = [
    { url: process.env.BACKEND_URL, pathname: "/media/**" },
    { url: process.env.NEXT_PUBLIC_MEDIA_BASE, pathname: "/**" },
  ].filter((item) => Boolean(item.url));

  const patterns: NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> = [];
  for (const source of sources) {
    try {
      const url = new URL(source.url as string);
      patterns.push({
        protocol: url.protocol.replace(":", "") as "http" | "https",
        hostname: url.hostname,
        port: url.port || undefined,
        pathname: source.pathname,
      });
    } catch {
      console.warn(`Не удалось разобрать адрес для фотографий: ${source.url}`);
    }
  }
  return patterns;
}

/**
 * Короткие ссылки по каналам: airisresidence.kz/ig ведёт на главную с
 * метками источника. Длинную ссылку с ?utm_… в профиль Instagram или в
 * карточку 2ГИС ставить неудобно, а без меток не видно, откуда пришёл гость:
 * GA4 и Яндекс Метрика берут источник из адреса, а виджет Exely переносит
 * метки в бронь (lib/utm.ts). Список ссылок — docs/РЕКЛАМА_И_ССЫЛКИ.md.
 */
const CHANNEL_LINKS: [path: string, source: string, medium: string, campaign: string][] = [
  ["/ig", "instagram", "social", "profile"],
  ["/tt", "tiktok", "social", "profile"],
  ["/tg", "telegram", "social", "post"],
  ["/2gis", "2gis", "maps", "card"],
  ["/ya", "yandex", "maps", "card"],
  ["/gm", "google", "maps", "gbp"],
];

const nextConfig: NextConfig = {
  /**
   * Номер «Comfort Plus» раньше назывался Luxe, и адрес его страницы был
   * /nomera/luxe. Код переименован, но старая ссылка могла разойтись —
   * попасть в поиск, в переписку, в рекламу. Постоянный редирект (308)
   * переносит и гостя, и накопленный вес страницы на новый адрес.
   */
  async redirects() {
    return [
      { source: "/nomera/luxe", destination: "/nomera/comfort-plus", permanent: true },
      /**
       * Бронь переехала с нашей формы-заявки на форму Exely (/booking).
       * Старый адрес успел попасть в поиск — и, пока редиректа не было,
       * оставался в sitemap с высоким приоритетом: гость шёл по выдаче
       * мимо движка бронирования. Страница /bronirovanie не удалена
       * намеренно — если Exely придётся отключать, откат в одну строку.
       */
      { source: "/bronirovanie", destination: "/booking", permanent: true },
      ...CHANNEL_LINKS.map(([path, source, medium, campaign]) => ({
        source: path,
        destination: `/?utm_source=${source}&utm_medium=${medium}&utm_campaign=${campaign}`,
        // Временный (307): если канал переименуем или метку поправим,
        // браузеры не запомнят старый адрес навсегда.
        permanent: false,
      })),
    ];
  },

  images: {
    remotePatterns: mediaPatterns(),
    // На Vercel проект собран как два сервиса (vercel.json), и в этом режиме
    // адрес /_next/image не поднимается — оптимизатор отдавал 404, а с ним
    // не грузилась ни одна фотография. Поэтому картинки отдаём как есть:
    // исходники в public/ заранее сжаты (ширина ≤1800, качество 82),
    // а фото из админки жмёт бэкенд (Pillow → WebP) при загрузке.
    unoptimized: true,
  },
};

export default nextConfig;
