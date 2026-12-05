/* Sundown: pieces the TV and the phones share. Cards are drawn with plain HTML and SVG, so
   there is no artwork to download and every card stays sharp on a big screen. */
'use strict';
(function () {
  const COLORS = {
    dawn: { name: 'Dawn', hex: '#ff9bb0' },
    noon: { name: 'Noon', hex: '#ffd24a' },
    dusk: { name: 'Dusk', hex: '#ff6b3d' },
    night: { name: 'Night', hex: '#6f8cff' },
  };
  const SUNS = { apricot: '#ffb070', lemon: '#ffe066', mint: '#7ff0c4', sky: '#8fc8ff', rose: '#ff9bb0', lilac: '#c9a2ff', lime: '#b5e86b', cream: '#f5ecd9' };
  const KIND = {
    rest: { name: 'Rest', say: 'the next person rests' },
    back: { name: 'Turn back', say: 'turn the other way' },
    gift: { name: 'Gift', say: 'give a card to anyone' },
    swap: { name: 'Swap', say: 'trade a card with someone' },
    sun: { name: 'Sun', say: 'pick the colour' },
  };

  /* One small picture per time of day, so colour is never the only clue. */
  const ICONS = {
    dawn: '<svg viewBox="0 0 48 48"><path d="M6 34h36" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M13 34a11 11 0 0 1 22 0z" fill="currentColor"/><path d="M24 12v5M10.5 18.5l3.5 3.5M37.5 18.5L34 22" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>',
    noon: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="9" fill="currentColor"/><g stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M38 10l-4 4M14 34l-4 4"/></g></svg>',
    dusk: '<svg viewBox="0 0 48 48"><path d="M13 30a11 11 0 0 1 22 0z" fill="currentColor"/><path d="M6 30h36M12 36h24M18 42h12" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>',
    night: '<svg viewBox="0 0 48 48"><path d="M31 8a17 17 0 1 0 9 26A14 14 0 0 1 31 8z" fill="currentColor"/><circle cx="38" cy="12" r="2.5" fill="currentColor"/></svg>',
  };
  const KICONS = {
    rest: '<svg viewBox="0 0 48 48"><path d="M30 6a16 16 0 1 0 12 26A13 13 0 0 1 30 6z" fill="currentColor"/><text x="8" y="20" font-size="13" font-weight="700" fill="currentColor" font-family="Fredoka,sans-serif">z</text><text x="15" y="12" font-size="9" font-weight="700" fill="currentColor" font-family="Fredoka,sans-serif">z</text></svg>',
    back: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M38 18A15 15 0 0 0 11 14"/><path d="M10 6v9h9"/><path d="M10 30a15 15 0 0 0 27 4"/><path d="M38 42v-9h-9"/></svg>',
    gift: '<svg viewBox="0 0 48 48" fill="currentColor"><rect x="7" y="20" width="34" height="22" rx="3"/><rect x="4" y="13" width="40" height="9" rx="2.5"/><path d="M24 13c-3-7-12-9-12-3 0 3 6 3 12 3zM24 13c3-7 12-9 12-3 0 3-6 3-12 3z"/><rect x="21.5" y="13" width="5" height="29" fill="rgba(0,0,0,.28)"/></svg>',
    swap: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 16h30l-8-8"/><path d="M40 32H10l8 8"/></svg>',
    sun: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="10" fill="currentColor"/><g stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M24 3v7M24 38v7M3 24h7M38 24h7M9 9l5 5M34 34l5 5M39 9l-5 5M14 34l-5 5"/></g></svg>',
  };

  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  function cardEl(c) {
    const e = el('div', 'card ' + (c.k === 'sun' ? 'wild' : 'c-' + c.c) + ' k-' + c.k);
    e.dataset.id = c.id;
    if (c.k === 'n') {
      e.innerHTML = '<span class="corner">' + c.n + '</span><span class="big">' + c.n + '</span><span class="tod">' + ICONS[c.c] + '</span><span class="corner br">' + c.n + '</span>';
      e.setAttribute('aria-label', COLORS[c.c].name + ' ' + c.n);
    } else {
      const ic = KICONS[c.k];
      e.innerHTML = '<span class="corner">' + (c.c ? ICONS[c.c] : '') + '</span><span class="sym">' + ic + '</span><span class="kname">' + KIND[c.k].name + '</span>';
      e.setAttribute('aria-label', (c.c ? COLORS[c.c].name + ' ' : '') + KIND[c.k].name);
    }
    return e;
  }
  function backEl() { return el('div', 'card back', '<span class="backsun"></span>'); }

  function sunEl(sun, size) {
    const e = el('span', 'token', '<svg viewBox="0 0 48 48"><g stroke="currentColor" stroke-width="3.6" stroke-linecap="round"><path d="M24 2v7M24 39v7M2 24h7M39 24h7M8.5 8.5l5 5M34.5 34.5l5 5M39.5 8.5l-5 5M13.5 34.5l-5 5"/></g><circle cx="24" cy="24" r="11" fill="currentColor"/></svg>');
    e.style.color = SUNS[sun] || '#ffb070';
    if (size) e.style.setProperty('--s', size);
    return e;
  }

  function cardName(c) {
    if (!c) return '';
    if (c.k === 'n') return COLORS[c.c].name + ' ' + c.n;
    return c.k === 'sun' ? 'a Sun' : COLORS[c.c].name + ' ' + KIND[c.k].name;
  }

  async function api(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
    if (!r.ok) { const e = new Error(j.error || 'Something went wrong'); e.status = r.status; throw e; }
    return j;
  }

  /* TV remote: arrows move between buttons by where they sit on screen. */
  function moveFocus(dir, root) {
    const all = [...(root || document).querySelectorAll('button,[tabindex="0"]')].filter((b) => !b.disabled && b.getClientRects().length && !b.closest('[hidden]'));
    const cur = document.activeElement;
    if (!all.includes(cur)) { if (all[0]) all[0].focus(); return; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bs = Infinity;
    for (const b of all) {
      if (b === cur) continue;
      const r = b.getBoundingClientRect(), dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
      const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
      const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      if (along <= 4) continue;
      const score = along + across * 2.5;
      if (score < bs) { bs = score; best = b; }
    }
    if (best) best.focus();
  }

  /* Live view from the table server; reconnects on its own after Wi-Fi blips. */
  /* stillThere() is asked after the connection closes for good; resolve false to stop trying. */
  function listen(url, onView, onState, stillThere) {
    let es = null, dead = false;
    function open() {
      es = new EventSource(url);
      es.onopen = () => onState && onState(true);
      es.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } if (m.t === 'view') onView(m); };
      es.onerror = () => {
        onState && onState(false);
        if (es.readyState !== 2 || dead) return;
        setTimeout(async () => {
          let go = true;
          if (stillThere) { try { go = await stillThere(); } catch (err) { go = true; } }
          if (go && !dead) open();
        }, 2500);
      };
    }
    open();
    return { close() { dead = true; es && es.close(); } };
  }

  window.SD = { COLORS, SUNS, KIND, ICONS, el, cardEl, backEl, sunEl, cardName, api, moveFocus, listen };
})();
