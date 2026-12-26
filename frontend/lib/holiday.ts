/**
 * Новогоднее оформление сайта: снег, гирлянда под шапкой, строка на первом
 * экране. Включается само с 15 декабря по 10 января (по Алматы) — каждый
 * год, без пересборки: дата проверяется в браузере.
 *
 * Ручное управление — переменная Vercel NEXT_PUBLIC_NEW_YEAR:
 *   "on"  — включить вне сезона (например, посмотреть летом),
 *   "off" — выключить, даже если сезон.
 * Переменная NEXT_PUBLIC_* применяется после пересборки.
 */

const FORCE = process.env.NEXT_PUBLIC_NEW_YEAR;

/** Месяц и день по времени Алматы (UTC+5), чтобы не зависеть от пояса гостя. */
function almatyMonthDay(now: Date): { month: number; day: number; year: number } {
  const t = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  return { month: t.getUTCMonth() + 1, day: t.getUTCDate(), year: t.getUTCFullYear() };
}

export function isNewYearSeason(now: Date = new Date()): boolean {
  if (FORCE === "off") return false;
  if (FORCE === "on") return true;
  const { month, day } = almatyMonthDay(now);
  return (month === 12 && day >= 15) || (month === 1 && day <= 10);
}

/** Какой год встречаем: в декабре — следующий, в январе — текущий. */
export function newYearNumber(now: Date = new Date()): { year: number; arrived: boolean } {
  const { month, year } = almatyMonthDay(now);
  return month === 12 ? { year: year + 1, arrived: false } : { year, arrived: true };
}
