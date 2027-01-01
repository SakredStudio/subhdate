// The tab bar's seven icons are our own drawings, never emoji (which differ from phone to phone).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../app/index.html', import.meta.url), 'utf8');
const bar = html.slice(html.indexOf('id="tabbar"'), html.indexOf('</nav>', html.indexOf('id="tabbar"')));

describe('tab bar icons', () => {
  it('gives every tab one hidden-from-readers svg and keeps its label', () => {
    for (const k of ['today', 'muhurta', 'festivals', 'naam', 'shagun', 'saved', 'settings'])
      expect(bar, k).toMatch(new RegExp(`data-tab="${k}"><svg class="tab-icon" viewBox="0 0 24 24" aria-hidden="true"[^>]*>.+?</svg><span class="tab-label" data-i18n="nav\\.${k}">`));
    expect(bar.match(/<svg /g)).toHaveLength(7);
  });
  it('holds no emoji and no fixed colour', () => {
    expect(bar).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(bar).not.toMatch(/#[0-9a-f]{3,8}"|rgb\(|style=/i);
  });
});
