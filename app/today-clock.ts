// "Today" must follow the calendar. The Today screen keeps the date it shows; when the app comes back to the
// foreground on a new calendar day (a phone left open overnight), the screen moves to the new day, unless the user
// had paged to some other date on purpose. Pure, so it is tested without a browser (engine/test/today-clock.test.ts).
export interface TodayState {
  /** the date the Today screen shows (YYYY-MM-DD) */
  shown: string;
  /** what "today" was the last time we looked */
  today: string;
}
/** `nowToday` is today's date in the chosen city, read now. `changed` says the screen should be drawn again. */
export function rollToday(s: TodayState, nowToday: string): TodayState & { changed: boolean } {
  if (nowToday === s.today) return { ...s, changed: false };
  const onToday = s.shown === s.today;
  return { shown: onToday ? nowToday : s.shown, today: nowToday, changed: onToday };
}
