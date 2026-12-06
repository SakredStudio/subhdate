// The website's buy block for a paid report: the same buttons, note and restore-code box on every report screen.
// Only rendered when main.ts hands the screen a WebShop, which it never does inside the Play app (Play Billing only there).
import type { WebShop, BackScreen } from '../webpay.ts';
import type { Sku } from '../entitlement.ts';

type T = (k: string, p?: Record<string, string | number>) => string;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Buttons for one report product plus the Family plan. '' when the website sells neither right now.
 *  `scopeKey` is the line that says what one purchase covers (this event, city and dates / this birth). */
export function webBuyHtml(shop: WebShop, single: Sku, singleLabelKey: string, t: T, scopeKey?: string): string {
  const s = shop.prices[single], f = shop.prices.family_annual;
  if (!s && !f) return '';
  return `<div class="row" style="border:0;gap:8px;flex-wrap:wrap;justify-content:flex-start;margin-top:8px">
      ${s ? `<button class="btn btn-gold btn-small" data-webbuy="${single}">${t(singleLabelKey, { price: esc(s) })}</button>` : ''}
      ${f ? `<button class="btn btn-outline btn-small" data-webbuy="family_annual">${t('report.buyFamilyWeb', { price: esc(f) })}</button>` : ''}
    </div>
    <p class="small muted">${s && scopeKey ? `${t(scopeKey)} ` : ''}${t('report.webNote')}${f ? ` ${t('report.webFamilyNote')}` : ''}</p>
    <p class="small muted">${t('report.webRefund')} <a href="refunds.html" target="_blank" rel="noopener">${t('report.webRefundLink')}</a></p>
    <details><summary class="small">${t('report.webRestore')}</summary>
      <div class="row" style="border:0;gap:8px;justify-content:flex-start;margin-top:6px">
        <input id="web-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="XXXX-XXXX-XXXX" aria-label="${esc(t('report.webRestore'))}" style="max-width:190px">
        <button class="btn btn-outline btn-small" id="web-code-go" type="button">${t('report.webRestoreGo')}</button>
      </div></details>`;
}

/** Wire the block made by webBuyHtml. `onUnlocked` re-renders the screen after a restore. A failure opens the error
 *  sheet that stays (`payError`); without one it falls back to a toast. */
export function wireWebBuy(root: ParentNode, shop: WebShop, back: BackScreen, o: { t: T; toast: (m: string) => void; onUnlocked: () => void; payError?: (e: { err: string; retry?: () => void; stage?: 'start' }) => void }) {
  const fail = (e: any, retry: () => void, stage?: 'start') => {
    const err = String(e?.code ?? e?.message ?? 'error');
    if (o.payError) o.payError({ err, retry, stage }); else o.toast(o.t('report.webFailed', { err }));
  };
  for (const btn of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-webbuy]'))) {
    const start = async () => {
      btn.disabled = true; o.toast(o.t('report.webStarting'));
      try { await shop.buy(btn.dataset.webbuy as Sku, back); }
      catch (e: any) { btn.disabled = false; fail(e, () => { void start(); }, 'start'); }
    };
    btn.addEventListener('click', () => { void start(); });
  }
  const go = root.querySelector<HTMLButtonElement>('#web-code-go'), input = root.querySelector<HTMLInputElement>('#web-code');
  const restore = async () => {
    const code = input?.value.trim() ?? ''; if (!code || !go) return;
    go.disabled = true;
    try { await shop.restore(code); o.toast(o.t('report.unlocked')); o.onUnlocked(); }
    catch (e: any) { go.disabled = false; if (['not_found', 'bad_request'].includes(e?.code)) o.toast(o.t('report.webRestoreBad')); else fail(e, () => { void restore(); }); }
  };
  go?.addEventListener('click', () => { void restore(); });
}
