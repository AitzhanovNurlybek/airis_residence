/**
 * Согласие на cookie — общая логика для баннера и счётчиков.
 *
 * Баннер показываем только тем, кто по часовому поясу из Европы (ЕЭЗ,
 * Великобритания, Швейцария): там без согласия счётчики ставить нельзя.
 * Гостям из Казахстана и России он не нужен.
 */

export const CONSENT_KEY = "airis-consent";
/** Событие на window, когда гость нажал «Согласен». */
export const CONSENT_GRANTED_EVENT = "airis-consent-granted";

/** Часовые пояса «Europe/…», где согласие не требуется: Россия, Беларусь, Турция и т. п. */
const NOT_CONSENT_ZONES = new Set([
  "Europe/Moscow",
  "Europe/Minsk",
  "Europe/Kaliningrad",
  "Europe/Samara",
  "Europe/Volgograd",
  "Europe/Kirov",
  "Europe/Astrakhan",
  "Europe/Saratov",
  "Europe/Ulyanovsk",
  "Europe/Simferopol",
  "Europe/Istanbul",
]);

/** Посетителю нужно спросить согласие (судя по часовому поясу). */
export function needsConsent(): boolean {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    return zone.startsWith("Europe/") && !NOT_CONSENT_ZONES.has(zone);
  } catch {
    return false;
  }
}

/** Что гость ответил в баннере: "granted", "denied" или null — ещё не отвечал. */
export function savedConsent(): string | null {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return null;
  }
}
