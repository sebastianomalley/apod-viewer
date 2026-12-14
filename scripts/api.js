// api.js

// Import necessary functions and elements from other modules.
import { showNoImageState, showNotFreeState, showLoadingState, clearVideoContainer, apodImage, apodTitle, apodDescription, currentMediaType, setDisplayedDate, shownDate, setCredit, setLoading, showToast } from './ui.js?v=41';
import { currentDate, normalizeDate, formatDate, LATEST_APOD_DATE } from './storage.js?v=41'; // Put date helpers in storage.js.



/**
 * Fetch and display Astronomy Picture of the Day (APOD) for a given date.
 *
 * @param {Date} utcdate - The date for which to fetch the APOD.
 * @param {boolean} isSearch - Indicates if the fetch is part of a search operation.
 * @returns {Promise<boolean>} - Returns true if the fetch and display are successful, otherwise false.
 */

// ---------------------------------------------------------------------------
// Local APOD archive (2007-01-01 onward), one JSON file per year in /data.
// NASA moved APOD to science.nasa.gov in 2026 and the API now hands back a NASA
// logo instead of the day's image, so the gallery reads from this archive first.
// ---------------------------------------------------------------------------
const archiveCache = {};
// Days whose photo has labels, charts or text on it; browsing skips them.
// Built by tools/find-text-days.py.
// Also skips photos with big black gaps along the edges (ragged mosaics).
const skipList = f => fetch(f).then(r => (r.ok ? r.json() : [])).catch(() => []);
const textDays = Promise.all([skipList('data/text-days.json'), skipList('data/gap-days.json')])
  .then(([a, b]) => new Set([...a, ...b]));
async function archiveEntry(dateStr) {
  const year = dateStr.slice(0, 4);
  if (!(year in archiveCache)) {
    archiveCache[year] = fetch(`data/apod-${year}.json`).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  }
  return (await archiveCache[year])[dateStr] || null;
}
// The gallery only shows pictures that are free to use in STARHALT: photos
// (not videos) with no copyright holder named in APOD's credit line ('NA'),
// checked and clear of people (p: 0, from tools/scan-people.py) and of any
// writing on the image (x: 0, from tools/find-text-days.py), such as a label or
// a photographer's name. Everything else, and anything not yet checked, stays hidden.
function freeToUse(entry) {
  return !!entry && entry.m === 'image' && entry.c === 'NA' && entry.p === 0 && entry.x === 0;
}
async function fromArchive(dateStr) {
  const entry = await archiveEntry(dateStr);
  if (!freeToUse(entry)) return null;
  return { title: entry.t, explanation: entry.e, url: entry.u, hdurl: entry.h, media_type: entry.m, copyright: entry.c, date: dateStr };
}

// apod.nasa.gov is slow or unreachable since NASA's 2026 move. The image proxy
// (weserv) resizes and caches each photo on a fast CDN, so it goes first, sized
// to the screen and sent as WebP. Backups only start if it is slow, one at a
// time, so they never fight it for bandwidth.
function fitWidth() {
  const frame = document.getElementById('apod-frame');
  const css = (frame && frame.clientWidth) || window.innerWidth || 1000;
  return Math.min(1600, Math.max(480, Math.round(css * Math.min(window.devicePixelRatio || 1, 2) / 160) * 160));
}
function proxied(bare, w, extra = '') {
  return 'https://images.weserv.nl/?url=' + encodeURIComponent('ssl:' + bare) + '&w=' + w + '&we&output=webp&q=78' + extra;
}
// NASA's current site resizes its own images: add ?w= to the address.
const NASA_SIZED = /^https:\/\/assets\.science\.nasa\.gov\/dynamicimage\//;
function nasaSized(url, w) {
  return NASA_SIZED.test(url) ? url.split('?')[0] + '?w=' + w + '&fit=clip' : url;
}
function isOldNasa(url) { return /^https?:\/\/apod\.nasa\.gov\//.test(url); }

export function imageSources(url) {
  const bare = url.replace(/^https?:\/\//, '');
  const w = fitWidth();
  if (!isOldNasa(url)) {
    // Photos on NASA's current site: straight from NASA, sized to the screen,
    // with the image CDN as a backup.
    return {
      nasa: nasaSized(url, w),
      proxy: proxied(bare.split('?')[0], w),
    };
  }
  // Days not yet moved to NASA's current site: the Internet Archive's copy
  // of the old link, through the image CDN. (Being phased out.)
  return {
    proxyArchive: proxied('web.archive.org/web/2025id_/https://' + bare, w),
    archive: 'https://web.archive.org/web/2025id_/https://' + bare,
  };
}
// A tiny, blurred copy (about 1 KB) shows right away while the real photo loads.
export function previewSrc(url) {
  return NASA_SIZED.test(url) ? nasaSized(url, 48) : proxied(url.replace(/^https?:\/\//, ''), 48, '&blur=2');
}
// Smaller copy for the Liked Images thumbnails.
export function thumbSrc(src) {
  if (NASA_SIZED.test(src)) return nasaSized(src, 360);
  return /images\.weserv\.nl/.test(src) ? src.replace(/([?&])w=\d+/, '$1w=360').replace(/&blur=\d+/, '') : src;
}

const raceCache = {};
const ready = {};   // photos already downloaded
let fastest = null;
const BACKUP_DELAY = 2000; // ms to wait on a source before also trying the next
export function raceImage(url) {
  if (raceCache[url]) return raceCache[url];
  const sources = imageSources(url);
  const keys = Object.keys(sources);
  const order = fastest && keys.includes(fastest) ? [fastest, ...keys.filter(k => k !== fastest)] : keys;
  raceCache[url] = new Promise((resolve, reject) => {
    let failed = 0, started = 0, done = false, timer = null;
    const next = () => {
      if (done || started >= order.length) return;
      const key = order[started++];
      const probe = new Image();
      probe.decoding = 'async';
      probe.onload = () => {
        if (done) return;
        done = true; clearTimeout(timer); fastest = key; ready[url] = sources[key]; resolve(sources[key]);
      };
      probe.onerror = () => {
        if (done) return;
        if (++failed === order.length) { delete raceCache[url]; reject(new Error('No source loaded')); return; }
        clearTimeout(timer); next();
      };
      probe.src = sources[key];
      // The first two start together; any others wait a bit.
      if (started < 2) next();
      else timer = setTimeout(next, BACKUP_DELAY);
    };
    next();
  });
  return raceCache[url];
}

// Warm up the next few days in the direction you're browsing (and one the other
// way), one after another, so Previous / Next are usually already loaded.
let direction = -1;
export function setDirection(d) { direction = d < 0 ? -1 : 1; }
async function dayEntry(dateStr, offset) {
  const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate() + offset);
  return fromArchive(d.toISOString().split('T')[0]);
}
// Finds the next few days with a photo in one direction, skipping videos and gaps.
async function photoDays(dateStr, step, count) {
  const out = [];
  for (let off = step; out.length < count && Math.abs(off) <= 40; off += step) {
    const e = await dayEntry(dateStr, off);
    if (e && e.media_type === 'image' && /^https?:/.test(e.url || '') && !(await textDays).has(e.date)) out.push(e.url);
  }
  return out;
}
async function preloadNeighbors(dateStr) {
  const ahead = await photoDays(dateStr, direction, 3);
  const behind = await photoDays(dateStr, -direction, 1);
  for (const url of [ahead[0], behind[0], ahead[1], ahead[2]].filter(Boolean)) {
    if (shownDate() !== dateStr) return;   // they moved on; the new day starts its own warm-up
    await raceImage(url).catch(() => {});
  }
}

export async function fetchAndDisplayAPOD(utcdate, isSearch = false) {
  // Format the provided date to 'YYYY-MM-DD'.
  const formattedDate = utcdate.toISOString().split('T')[0];
  
  console.log("Fetching APOD data for date:", formattedDate);

  // Show the loading state in the UI.
  showLoadingState();

  try {
    // Everything comes from the local archive (2007 onward), which a daily job
    // fills from science.nasa.gov. No NASA API key is used.
    const data = await fromArchive(formattedDate);
    if (!data) {
      // A date search for a day whose picture isn't free to use: say so, and
      // point to that day on NASA's own site.
      if (isSearch) { const e = await archiveEntry(formattedDate); if (e) { showNotFreeState(utcdate, e.c !== 'NA' || e.m !== 'image' ? '' : e.p === 1 ? 'people' : e.x === 1 ? 'text' : ''); return true; } }
      throw new Error('Not in the archive.');
    }

    // Browsing skips photos with labels or text on them; a date search still shows them.
    if (!isSearch && data && (await textDays).has(formattedDate)) {
      throw new Error('Photo has text on it, skipping.');
    }

    // Skip NASA's post-migration placeholder entries.
    if (!data || data.title === 'NASA Science' || /nasa-logo|nasa_logo/i.test(data.url || '')) {
      throw new Error('Placeholder entry, no APOD for this date.');
    }

    console.log("Fetched APOD data for date:", formattedDate, data);

    // Clear any existing video containers in the UI.
    clearVideoContainer();
    
    // Hide the APOD image element, initially.
    apodImage.style.display = 'none';

    // Check the media type of the APOD.
    if (data.media_type === 'image') {
      // Set the current media type to image.
      currentMediaType.type = 'image';
      
      // Set the source and alt text for the APOD image. NASA's old apod.nasa.gov
      // image server stopped answering reliably after the 2026 move to
      // science.nasa.gov, so fall back to the Internet Archive, then an image proxy.
      const forDate = formattedDate;
      // Soft blurred copy of the photo fills any empty space around it.
      const backdrop = document.getElementById('apod-backdrop');
      if (backdrop) {
        backdrop.style.backgroundImage = `url("${previewSrc(data.url)}")`;
        backdrop.style.display = '';
      }
      if (ready[data.url]) {
        // Already warmed up: show it straight away, no blur step.
        apodImage.classList.remove('preview');
        apodImage.onerror = null;
        apodImage.onload = () => apodImage.classList.add('loaded');
        apodImage.src = ready[data.url];
        if (apodImage.complete && apodImage.naturalWidth) apodImage.classList.add('loaded');
        setTimeout(() => preloadNeighbors(forDate), 0);
      } else {
        apodImage.classList.remove('loaded');
        apodImage.classList.add('preview');
        apodImage.onerror = null;
        apodImage.onload = () => apodImage.classList.add('loaded');
        apodImage.src = previewSrc(data.url);
        raceImage(data.url).then(src => {
          if (shownDate() !== forDate) return;      // moved on to another day
          apodImage.onload = () => { apodImage.classList.remove('preview'); apodImage.classList.add('loaded'); };
          apodImage.src = src;
          preloadNeighbors(forDate);
        }).catch(() => { apodImage.classList.remove('preview'); });
      }
      apodImage.alt = data.title;
      
      // Display the image in the UI.
      apodImage.style.display = 'block';
    } else if (data.media_type === 'video' && !isSearch) {
      // Browsing skips video days and goes on to the next photo.
      throw new Error('Video day, skipping.');
    } else if (data.media_type === 'video') {
      const backdrop = document.getElementById('apod-backdrop');
      if (backdrop) backdrop.style.display = 'none';
      // Set the current media type to video.
      currentMediaType.type = 'video';
      
      // Create and display the video container with the provided URL.
      createVideoContainer(data.url);
      setTimeout(() => preloadNeighbors(formattedDate), 0);
    } else {
      // Throw error if the media type is neither image nor video.
      throw new Error('No valid media for this date.');
    }

    // Update the APOD title, date, and description in the UI.
    apodTitle.textContent = data.title;
    setDisplayedDate(formattedDate);
    setCredit(data.copyright);
    apodDescription.textContent = data.explanation;
    setLoading(false);
    document.dispatchEvent(new CustomEvent('apod:shown', { detail: data }));

    return true; // Indicate a successful fetch and display.
  } catch (error) {
    // Log any errors encountered during the fetch.
    console.error("Error fetching APOD data:", error);
    
    // If the fetch was part of a search, show the "No Image" state.
    if (isSearch) showNoImageState(utcdate);
    
    return false; // Indicate a failed fetch or display.
  }
}

/**
 * Creates a video container with an embedded iframe for displaying videos.
 *
 * @param {string} url - The URL of the video to embed.
 */
function createVideoContainer(url) {
  // Create a div element to contain the video.
  const videoContainer = document.createElement('div');
  videoContainer.id = 'video-container';
  videoContainer.className = 'video-container';

  // Create an iframe element for the video.
  const videoElement = document.createElement('iframe');
  videoElement.src = url;
  videoElement.width = '100%'; // Set the iframe width to 100% of its container.
  videoElement.height = '100%'; // Set the iframe height to 100% of its container.
  videoElement.style.border = 'none';       // Remove the default border from the iframe.

  // Append the iframe to the video container.
  videoContainer.appendChild(videoElement);
  
  // Insert the video container into the DOM before the APOD image element.
  apodImage.parentNode.insertBefore(videoContainer, apodImage);
}

/**
 * Changes the current date for which the APOD is displayed and fetches the new APOD.
 *
 * @param {number} days - The number of days to change the current date by.
 * @param {Date} currentDateState - The current date state.
 * @param {Function} setCurrentDate - Function to update the current date state.
 * @param {Function} fetchAndDisplayFunc - Function to fetch and display the APOD.
 */
export async function changeDate(days, currentDateState, setCurrentDate, fetchAndDisplayFunc) {
  setDirection(days);
  // Normalize today's date.
  const today = normalizeDate(new Date(Math.min(Date.now(), LATEST_APOD_DATE.getTime())));
  
  // Normalize the new date based on the current date state.
  const newDate = normalizeDate(new Date(currentDateState));
  newDate.setDate(newDate.getDate() + days);

  // Stop at the start of the local archive so we never loop through empty days.
  if (days < 0 && newDate.getTime() < new Date(2007, 0, 1).getTime()) {
    showToast("That's the start of the archive");
    return;
  }

  // Prevent the user from selecting a future date.
  if (days > 0 && newDate.getTime() > today.getTime()) {
    showToast("Our telescopes can't see the future!!");
    return;
  }

  // Fetch and display the APOD for the new date.
  const success = await fetchAndDisplayFunc(newDate);
  
  // If the fetch is successful, update the current date state.
  if (success) {
    setCurrentDate(newDate);
  } else {
    // If the fetch fails, recursively attempt to change the date.
    changeDate(days, newDate, setCurrentDate, fetchAndDisplayFunc);
  }
}
