// api.js

// Import necessary functions and elements from other modules.
import { showNoImageState, showLoadingState, clearVideoContainer, apodImage, apodTitle, apodDate, apodDescription, currentMediaType } from './ui.js?v=7';
import { currentDate, normalizeDate, formatDate, LATEST_APOD_DATE } from './storage.js?v=7'; // Put date helpers in storage.js.



/**
 * Fetch and display Astronomy Picture of the Day (APOD) for a given date.
 *
 * @param {Date} utcdate - The date for which to fetch the APOD.
 * @param {boolean} isSearch - Indicates if the fetch is part of a search operation.
 * @returns {Promise<boolean>} - Returns true if the fetch and display are successful, otherwise false.
 */

export async function fetchNasaKey() {
  return 'YqggPbVWuluTgrNrJdcuO7bqsTJCNAZfPk2AHbgL';
}


// ---------------------------------------------------------------------------
// Local APOD archive (2007-01-01 to 2025-12-23), one JSON file per year in /data.
// NASA moved APOD to science.nasa.gov in 2026 and the API now hands back a NASA
// logo instead of the day's image, so the gallery reads from this archive first.
// ---------------------------------------------------------------------------
const archiveCache = {};
async function fromArchive(dateStr) {
  const year = dateStr.slice(0, 4);
  if (!(year in archiveCache)) {
    archiveCache[year] = fetch(`data/apod-${year}.json`).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  }
  const entry = (await archiveCache[year])[dateStr];
  if (!entry) return null;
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
export function imageSources(url) {
  const bare = url.replace(/^https?:\/\//, '');
  return {
    proxy: proxied(bare, fitWidth()),
    archive: 'https://web.archive.org/web/2025id_/https://' + bare,
    direct: url,
  };
}
// A tiny, blurred copy (about 1 KB) shows right away while the real photo loads.
export function previewSrc(url) {
  return proxied(url.replace(/^https?:\/\//, ''), 48, '&blur=2');
}
// Smaller copy for the Liked Images thumbnails.
export function thumbSrc(src) {
  return /images\.weserv\.nl/.test(src) ? src.replace(/([?&])w=\d+/, '$1w=360').replace(/&blur=\d+/, '') : src;
}

const raceCache = {};
let fastest = 'proxy';
const BACKUP_DELAY = 2500; // ms to wait on a source before also trying the next
export function raceImage(url) {
  if (raceCache[url]) return raceCache[url];
  const sources = imageSources(url);
  const order = [fastest, ...Object.keys(sources).filter(k => k !== fastest)];
  raceCache[url] = new Promise((resolve, reject) => {
    let failed = 0, started = 0, done = false, timer = null;
    const next = () => {
      if (done || started >= order.length) return;
      const key = order[started++];
      const probe = new Image();
      probe.decoding = 'async';
      probe.onload = () => {
        if (done) return;
        done = true; clearTimeout(timer); fastest = key; resolve(sources[key]);
      };
      probe.onerror = () => {
        if (done) return;
        if (++failed === order.length) { delete raceCache[url]; reject(new Error('No source loaded')); return; }
        clearTimeout(timer); next();          // failed fast: go straight to the next one
      };
      probe.src = sources[key];
      timer = setTimeout(next, BACKUP_DELAY);  // slow: add the next one alongside
    };
    next();
  });
  return raceCache[url];
}

// Warm up the day before and after so Previous / Next feel instant, but only
// once the current photo is on screen so they don't slow it down.
function preloadNeighbors(dateStr) {
  [-1, 1].forEach(async step => {
    const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate() + step);
    const e = await fromArchive(d.toISOString().split('T')[0]);
    if (e && e.media_type === 'image') raceImage(e.url).catch(() => {});
  });
}

export async function fetchAndDisplayAPOD(utcdate, isSearch = false) {
  // Format the provided date to 'YYYY-MM-DD'.
  const formattedDate = utcdate.toISOString().split('T')[0];
  
  // Construct the APOD API URL with the formatted date and API key.
  const key = await fetchNasaKey();
  const APOD_URL = `https://api.nasa.gov/planetary/apod?api_key=${key}&date=${formattedDate}`;
  
  console.log("Fetching APOD data for date:", formattedDate);

  // Show the loading state in the UI.
  showLoadingState();

  try {
    // Use the local archive first; only ask NASA's API for dates outside it.
    let data = await fromArchive(formattedDate);
    if (!data) {
      const response = await fetch(APOD_URL);
      if (!response.ok) {
        throw new Error('Media not available for this date.');
      }
      data = await response.json();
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
      apodImage.classList.remove('loaded');
      apodImage.classList.add('preview');
      apodImage.onerror = null;
      apodImage.onload = () => apodImage.classList.add('loaded');
      apodImage.src = previewSrc(data.url);
      const forDate = formattedDate;
      raceImage(data.url).then(src => {
        if (apodDate.textContent !== forDate) return;      // moved on to another day
        apodImage.onload = () => { apodImage.classList.remove('preview'); apodImage.classList.add('loaded'); };
        apodImage.src = src;
        preloadNeighbors(forDate);
      }).catch(() => { apodImage.classList.remove('preview'); });
      apodImage.alt = data.title;
      
      // Display the image in the UI.
      apodImage.style.display = 'block';
    } else if (data.media_type === 'video') {
      // Set the current media type to video.
      currentMediaType.type = 'video';
      
      // Create and display the video container with the provided URL.
      createVideoContainer(data.url);
    } else {
      // Throw error if the media type is neither image nor video.
      throw new Error('No valid media for this date.');
    }

    // Update the APOD title, date, and description in the UI.
    apodTitle.textContent = data.title;
    apodDate.textContent = formattedDate;
    apodDescription.textContent = data.explanation;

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
  // Normalize today's date.
  const today = normalizeDate(new Date(Math.min(Date.now(), LATEST_APOD_DATE.getTime())));
  
  // Normalize the new date based on the current date state.
  const newDate = normalizeDate(new Date(currentDateState));
  newDate.setDate(newDate.getDate() + days);

  // Stop at the start of the local archive so we never loop through empty days.
  if (days < 0 && newDate.getTime() < new Date(2007, 0, 1).getTime()) {
    alert("That's the start of the archive. Try heading forward!");
    return;
  }

  // Prevent the user from selecting a future date.
  if (days > 0 && newDate.getTime() > today.getTime()) {
    alert("Our telescopes can't look into the future!!  Try looking back!");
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
