/**
 * Яндекс Метрика: номер счётчика и отправка целей.
 *
 * Номер не секрет (виден в коде любой страницы), но задаётся переменной
 * NEXT_PUBLIC_YM_ID, чтобы сменить счётчик без правки кода. Пусто — Метрики
 * на сайте нет, цели никуда не уходят.
 */

export const YM_ID = Number(process.env.NEXT_PUBLIC_YM_ID || 0);

type Ym = (...args: unknown[]) => void;

/**
 * Цель в Метрике: «booking_click», «phone_click», «whatsapp_click» — те же
 * имена, что у событий GA4. Счётчик ставится чуть позже страницы, поэтому
 * ждём его до 15 секунд. Европеец без согласия — счётчика нет, цель не уйдёт.
 */
export function reachGoal(name: string) {
  if (!YM_ID || typeof window === "undefined") return;
  let tries = 0;
  const timer = window.setInterval(() => {
    const ym = (window as unknown as { ym?: Ym }).ym;
    tries += 1;
    if (ym) {
      ym(YM_ID, "reachGoal", name);
      window.clearInterval(timer);
    } else if (tries > 50) {
      window.clearInterval(timer);
    }
  }, 300);
}
