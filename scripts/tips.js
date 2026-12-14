// First visit only: two quick tips, each lighting up the part it's about.
//   1. Swipe the photo left or right to see other days.
//   2. Pick a level and Set background to use the photo in the game.
// "Got it" moves on, "Skip" closes both. Never shown again after that.
const KEY = 'spacebg-tips-seen';

const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
const STEPS = [
  {
    target: '#apod-frame',
    title: touch ? 'Swipe for more photos' : 'Drag for more photos',
    text: touch ? 'Swipe the photo left or right to see other days.' : 'Drag the photo left or right, or use the arrow keys, to see other days.',
    hand: true,
  },
  {
    target: '#background-container',
    title: 'Use it in the game',
    text: 'Pick a level, then tap Set background to fly through this photo.',
  },
];

let layer = null;

function seen() { try { return !!localStorage.getItem(KEY); } catch (e) { return true; } }
function done() { try { localStorage.setItem(KEY, '1'); } catch (e) { /* fine */ } close(); }
function close() { if (layer) { layer.remove(); layer = null; } window.removeEventListener('resize', place); window.removeEventListener('scroll', place); }

let step = 0;
function show(i) {
  step = i;
  const s = STEPS[i], el = document.querySelector(s.target);
  if (!el) { done(); return; }
  el.scrollIntoView({ block: 'center', behavior: 'instant' in document.documentElement.style ? 'instant' : 'auto' });
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'tip-layer';
    layer.innerHTML = `
      <div class="tip-spot"><div class="tip-hand" aria-hidden="true">
        <svg viewBox="0 0 48 48"><path d="M19 44c-4 0-7-3-9-6l-6-10c-1-2 0-4 2-4 1 0 2 0 3 1l4 5V10c0-2 1-3 3-3s3 1 3 3v12h1V6c0-2 1-3 3-3s3 1 3 3v16h1V8c0-2 1-3 3-3s3 1 3 3v15h1v-9c0-2 1-3 3-3s3 1 3 3v17c0 8-6 13-13 13z" fill="#fff" stroke="#0b0a1a" stroke-width="2"/></svg>
      </div></div>
      <div class="tip-box" role="dialog" aria-live="polite">
        <div class="tip-count"></div>
        <div class="tip-title"></div>
        <p class="tip-text"></p>
        <div class="tip-btns"><button type="button" class="tip-skip">Skip</button><button type="button" class="tip-next">Got it</button></div>
      </div>`;
    layer.querySelector('.tip-skip').addEventListener('click', done);
    layer.querySelector('.tip-next').addEventListener('click', () => (step + 1 < STEPS.length ? show(step + 1) : done()));
    document.body.appendChild(layer);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
  }
  layer.querySelector('.tip-count').textContent = `Tip ${i + 1} of ${STEPS.length}`;
  layer.querySelector('.tip-title').textContent = s.title;
  layer.querySelector('.tip-text').textContent = s.text;
  layer.querySelector('.tip-next').textContent = i + 1 < STEPS.length ? 'Got it' : 'Done';
  layer.querySelector('.tip-hand').style.display = s.hand ? '' : 'none';
  requestAnimationFrame(place);
  layer.querySelector('.tip-next').focus({ preventScroll: true });
}

// Puts the lit-up spot over the target and the note above or below it.
function place() {
  if (!layer) return;
  const el = document.querySelector(STEPS[step].target);
  if (!el) return;
  const r = el.getBoundingClientRect(), pad = 8;
  const spot = layer.querySelector('.tip-spot'), box = layer.querySelector('.tip-box');
  Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  const bh = box.offsetHeight, vh = window.innerHeight;
  const below = r.bottom + pad + 14, above = r.top - pad - 14 - bh;
  const top = below + bh < vh ? below : above > 0 ? above : Math.max(12, vh - bh - 12);
  box.style.top = `${top}px`;
}

document.addEventListener('apod:shown', () => {
  if (layer || seen()) return;
  setTimeout(() => { if (!layer && !seen()) show(0); }, 700);
});
