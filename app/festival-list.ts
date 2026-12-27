/** The Festivals page shows the closest few dates of each kind and keeps the rest behind "View more". */
export const FEST_SHOWN = 3;

/** Split a date-sorted list into the closest `n` dates from `today` on (today counts) and the later ones.
    Dates before `today` are left out: the page is about what is coming. Dates are ISO days, so text order is date order. */
export function nearest<T extends { date: string }>(list: T[], today: string, n = FEST_SHOWN): { shown: T[]; rest: T[] } {
  const coming = list.filter(f => f.date >= today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { shown: coming.slice(0, n), rest: coming.slice(n) };
}

/** The hidden part of a list and the button that opens it. Nothing at all when there is nothing more to show.
    `more` and `less` are the button's two texts, already translated and safe to print. */
export function moreBlock(id: string, restHtml: string, count: number, more: string, less: string): string {
  if (count <= 0) return '';
  return `<div id="${id}" hidden>${restHtml}</div><button type="button" class="btn btn-outline btn-small fest-more" data-more="${id}" data-more-text="${more}" data-less-text="${less}" aria-expanded="false" aria-controls="${id}">${more}</button>`;
}

/** Wire every "View more" button under `root`: it opens or closes its list and changes its own text. */
export function wireMore(root: ParentNode): void {
  root.querySelectorAll<HTMLButtonElement>('button[data-more]').forEach(btn => {
    btn.addEventListener('click', () => {
      const box = root.querySelector<HTMLElement>(`#${btn.dataset.more}`);
      if (!box) return;
      const open = box.hidden;
      box.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? btn.dataset.lessText! : btn.dataset.moreText!;
    });
  });
}
