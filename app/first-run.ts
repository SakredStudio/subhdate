// The first-run screen (main.ts renderWelcome): which screen the visitor's link asked for, and what the button that
// leads on says. A visitor who follows a page's link ("See the festivals for your city", "Times for your city in
// May") still passes the first-run screen once; its button used to say "Today" for every link but one, and then
// opened the linked screen. The button now names the screen it opens, with words each language already has.
export type FirstRunTarget = 'milan' | 'naam' | 'muhurta' | 'festivals' | 'shagun';

/** The screen a link asked for (#/festivals, #/muhurta/vivaha/2027-05, #/milan ...), or null for Today. */
export function firstRunTarget(hash: string): FirstRunTarget | null {
  const m = /^#\/(milan|naam|muhurta|festivals|shagun)(?:$|\/)/.exec(hash ?? '');
  return m ? (m[1] as FirstRunTarget) : null;
}

/** The start button's icon and the key of its words (i18n/ui.json). */
export function firstRunGo(target: FirstRunTarget | null): { icon: string; key: string } {
  switch (target) {
    case 'milan': return { icon: '💞', key: 'milan.title' };
    case 'naam': return { icon: '👶', key: 'naam.title' };
    case 'muhurta': return { icon: '✨', key: 'muhurta.title' };
    case 'festivals': return { icon: '🪔', key: 'fest.title' };
    case 'shagun': return { icon: '🎁', key: 'shagun.title' };
    default: return { icon: '✨', key: 'nav.today' };
  }
}
