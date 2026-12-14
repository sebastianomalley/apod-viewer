// ui.js

// Select and export the APOD image element from the DOM.
export const apodImage = document.getElementById('apod-image');

// Select and export the APOD title element from the DOM.
export const apodTitle = document.getElementById('apod-title');

// Select and export the APOD date element from the DOM.
export const apodDate = document.getElementById('apod-date');

// Select and export the APOD description element from the DOM.
export const apodDescription = document.getElementById('apod-description');

// Photo credit line under the title.
export const apodCredit = document.getElementById('apod-credit');
const container = document.getElementById('apod-container');

/**
 * Shows a date like "December 11, 2026" and keeps the YYYY-MM-DD form on the
 * element (data-iso) for the code that needs it.
 */
export function setDisplayedDate(iso) {
  apodDate.dataset.iso = iso || '';
  if (!iso) { apodDate.textContent = ''; return; }
  const [y, m, d] = iso.split('-').map(Number);
  apodDate.textContent = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}
// The YYYY-MM-DD date of the photo on screen ('' while loading).
export const shownDate = () => apodDate.dataset.iso || '';

/** Credit line: "© Name", or nothing when NASA's data has none. */
export function setCredit(copyright) {
  const name = (copyright || '').replace(/\s+/g, ' ').replace(/;\s*Text:.*$/i, '').trim();
  apodCredit.textContent = name && name !== 'NA' ? `\u00A9 ${name}` : '';
}

/** Dim the current text while the next day loads (or undim when done). */
export function setLoading(on) {
  if (container) container.classList.toggle('is-loading', on);
}

// Short message at the bottom of the screen that fades away on its own.
let toastTimer = null;
export function showToast(text, link) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = text;
  // Optional action, e.g. "Play now" after setting a game background.
  if (link) {
    const a = document.createElement('a');
    a.href = link.href; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = link.label;
    toast.append(' ', a);
  }
  toast.classList.toggle('has-link', !!link);
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), link ? 4000 : 2200);
}

// Export an object to track the current media type (image or video).
export const currentMediaType = { type: '' };

/**
 * Displays the loading state in the UI by hiding the image and showing loading messages.
 */
export function showLoadingState() {
  apodImage.style.display = 'none'; // Hide the APOD image (the frame shows a loading shimmer).
  apodDate.dataset.iso = ''; // No photo on screen yet.
  setLoading(true); // Keep the old text, dimmed, until the new day is ready.
}

/**
 * Displays a state indicating that no image is available for the selected date.
 *
 * @param {Date} date - The date for which no image is available.
 */
export function showNoImageState(date) {
  const rp = document.getElementById('report-photo'); if (rp) rp.hidden = true;   // Nothing to report here.
  apodImage.style.display = 'none'; // Hide the APOD image.
  apodTitle.textContent = 'No photo for this day'; // Set the title to indicate absence of image.
  currentMediaType.type = 'unavailable'; // Nothing here to set as a background.
  setDisplayedDate(date.toISOString().split('T')[0]); // Display the selected date.
  setCredit('');
  apodDescription.textContent = 'Try a different date.'; // Suggest navigating to another date.
  setLoading(false);
  document.dispatchEvent(new CustomEvent('apod:shown'));
}

// A searched day whose picture belongs to its photographer, is a video, shows
// people, or has writing on it: it isn't shown here, but NASA's own page for
// that day is one tap away. reason: 'people', 'text', or '' (owned or a video).
export function showNotFreeState(date, reason = '') {
  const rp = document.getElementById('report-photo'); if (rp) rp.hidden = true;   // Nothing to report here.
  clearVideoContainer();
  apodImage.style.display = 'none';
  currentMediaType.type = 'unavailable';
  const ds = date.toISOString().split('T')[0];
  apodTitle.textContent = 'Not in this gallery';
  setDisplayedDate(ds);
  setCredit('');
  const [y, m, d] = ds.split('-');
  apodDescription.textContent = reason === 'people'
    ? "This day's picture shows people, so it isn't used in STARHALT. You can still see it on NASA's site: "
    : reason === 'text'
      ? "This day's picture has writing or a photographer's mark on it, so it isn't used in STARHALT. You can still see it on NASA's site: "
      : "This day's picture belongs to the person who made it (or is a video), so it can't be used in STARHALT. You can still see it on NASA's site: ";
  const link = document.createElement('a');
  link.href = `https://apod.nasa.gov/apod/ap${y.slice(2)}${m}${d}.html`;
  link.target = '_blank'; link.rel = 'noopener';
  link.textContent = 'Astronomy Picture of the Day';
  apodDescription.append(link, '.');
  setLoading(false);
  document.dispatchEvent(new CustomEvent('apod:shown'));
}

/**
 * Clears the video container from the UI by removing the video iframe if it exists.
 */
export function clearVideoContainer() {
  const videoContainer = document.getElementById('video-container'); // Select the video container element.
  if (videoContainer) { // Check if the video container exists.
    videoContainer.remove(); // Remove the video container from the DOM.
  }
}
