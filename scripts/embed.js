// When the gallery is opened from inside STARHALT (the title screen's photo
// button, or CHANGE THIS LEVEL'S PHOTO in the pause menu), it shows a BACK TO
// GAME button, starts on the level being played, and tells the game when a
// level's photo is set.
export const EMBEDDED = new URLSearchParams(location.search).has('embed') && window.parent !== window;

export function tellGame(msg) {
  if (EMBEDDED) window.parent.postMessage(msg, '*');
}

if (EMBEDDED) {
  document.body.classList.add('embedded');
  const back = document.createElement('button');
  back.id = 'back-to-game';
  back.type = 'button';
  back.textContent = '‹ Back to game';
  back.addEventListener('click', () => tellGame({ type: 'starhalt:close' }));
  document.body.appendChild(back);
  // Start on the level being played.
  const level = parseInt(new URLSearchParams(location.search).get('level'), 10);
  const select = document.getElementById('background-level');
  if (select && level && select.querySelector(`option[value="level${level}"]`)) {
    select.value = `level${level}`;
    select.dispatchEvent(new Event('change'));
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tellGame({ type: 'starhalt:close' }); });
}
