// levelPicker.js
// The "Use this photo in the space game" level chooser, styled to match the
// site and the game: a button that opens a panel of all 30 levels, grouped by
// world. The plain <select> stays on the page (hidden) and still holds the
// chosen level, so the rest of the site works exactly as before.
import { getBackgrounds } from './storage.js?v=40';

const WORLDS = [
  { name: 'Near Earth', boss: 'The Storm', color: '#22e4ff' },
  { name: 'The Asteroid Belt', boss: 'The Comet', color: '#ffb347' },
  { name: 'The Gas Giants', boss: 'The Twins', color: '#ff7a59' },
  { name: 'The Ice Rings', boss: 'The Ring Guardian', color: '#9fe8ff' },
  { name: 'The Nebula', boss: 'The Swarm Queen', color: '#ff3df2' },
  { name: 'The Black Hole', boss: 'Dark Star', color: '#a78bff' },
];

// The free version (the website) plays World 1 and the first level of
// World 2. Levels after that are in the full game (the App Store app with
// the $2.99 unlock), so their photos can only be set there.
export const FREE_LEVELS = 6;
export function fullGame() {
  try {
    // Opened from the full game (the game adds full=1, also on its ?debug&full test links).
    if (new URLSearchParams(location.search).get('full') === '1') return true;
    return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() &&
      localStorage.getItem('starhalt-full') === '1');
  } catch (e) { return false; }
}
export const levelOpen = (lv) => fullGame() || lv <= FREE_LEVELS;
const LOCK = '<svg class="lp-lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.6"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke-width="1.8"/></svg>';

const select = document.getElementById('background-level');
const container = document.getElementById('background-container');

if (select && container) {
  // The button that shows the current choice.
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'level-picker-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  container.insertBefore(btn, select);
  select.hidden = true;

  // The panel with every level.
  const panel = document.createElement('div');
  panel.id = 'level-picker';
  panel.hidden = true;
  panel.setAttribute('role', 'listbox');
  panel.innerHTML = WORLDS.map((w, wi) => `
    <div class="lp-world" style="--world:${w.color}">
      <div class="lp-head"><span class="lp-num">World ${wi + 1}</span><span class="lp-name">${w.name}</span></div>
      <div class="lp-levels">
        ${[1, 2, 3, 4, 5].map((k) => {
          const lv = wi * 5 + k;
          const boss = k === 5;
          const locked = !levelOpen(lv);
          return `<button type="button" role="option" class="lp-level${boss ? ' lp-boss' : ''}${locked ? ' lp-locked' : ''}" data-level="level${lv}" aria-label="Level ${lv}${boss ? ', boss: ' + w.boss : ''}${locked ? ', in the full game' : ''}">
            <span class="lp-n">${lv}</span>${boss ? `<span class="lp-b">Boss</span>` : ''}${locked ? LOCK : ''}<span class="lp-dot" aria-hidden="true"></span></button>`;
        }).join('')}
      </div>
    </div>`).join('') + '<p class="lp-note"><span class="lp-dot lp-dot-key" aria-hidden="true"></span>Has a photo you picked</p>' +
    (fullGame() ? '' : `<p class="lp-note lp-full-note">${LOCK}Levels ${FREE_LEVELS + 1} to 30 are in the full game, coming soon to the App Store.</p>`);
  container.insertBefore(panel, select);   // Opens right under the button, above Set background.

  const labelFor = (value) => {
    const lv = parseInt(String(value).replace('level', ''), 10) || 1;
    const w = WORLDS[Math.floor((lv - 1) / 5)];
    const boss = lv % 5 === 0;
    return { lv, w, text: boss ? `Level ${lv} · ${w.boss}` : `Level ${lv} · ${w.name}` };
  };

  const refresh = () => {
    const { w, text } = labelFor(select.value);
    btn.innerHTML = `<span class="lp-swatch" style="background:${w.color}"></span><span class="lp-label">${text}</span>`;
    const saved = getBackgrounds() || {};
    panel.querySelectorAll('.lp-level').forEach((b) => {
      b.classList.toggle('is-selected', b.dataset.level === select.value);
      b.setAttribute('aria-selected', b.dataset.level === select.value ? 'true' : 'false');
      b.classList.toggle('has-photo', !!saved[b.dataset.level]);
    });
  };

  const open = (show) => {
    panel.hidden = !show;
    btn.setAttribute('aria-expanded', show ? 'true' : 'false');
    btn.classList.toggle('is-open', show);
    if (show) { refresh(); (panel.querySelector('.is-selected') || panel.querySelector('.lp-level')).focus({ preventScroll: true }); }
  };

  btn.addEventListener('click', (e) => { e.stopPropagation(); open(panel.hidden); });
  panel.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('.lp-level');
    if (!b) return;
    if (b.classList.contains('lp-locked')) {   // Full game only: point to the note.
      const note = panel.querySelector('.lp-full-note');
      if (note) { note.classList.remove('is-flash'); void note.offsetWidth; note.classList.add('is-flash'); }
      return;
    }
    select.value = b.dataset.level;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    refresh();
    open(false);
    btn.focus({ preventScroll: true });
  });
  document.addEventListener('click', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) open(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { open(false); btn.focus(); }
  });
  // After "Set background", the level gets its dot.
  document.getElementById('set-background-btn')?.addEventListener('click', () => setTimeout(refresh, 50));
  select.addEventListener('change', refresh);
  refresh();
}
