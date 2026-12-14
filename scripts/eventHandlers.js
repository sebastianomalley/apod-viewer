// eventHandlers.js

// Import necessary functions and elements from other modules.
import { fetchAndDisplayAPOD, changeDate, thumbSrc } from './api.js?v=42';
import { EMBEDDED, tellGame } from './embed.js?v=42';
import { levelOpen } from './levelPicker.js?v=42';
import { currentDate, setCurrentDate, formatDate, normalizeDate, getLikedImages, setLikedImages, saveBackground, getBackgrounds } from './storage.js?v=42';
import { apodImage, apodTitle, apodDescription, currentMediaType, shownDate, showToast } from './ui.js?v=42';

// Select DOM elements for interaction.
const prevBtn = document.getElementById('prev-btn'); // Previous button element.
const nextBtn = document.getElementById('next-btn'); // Next button element.
const likeBtn = document.getElementById('like-btn'); // Like button element.
const likedImagesList = document.getElementById('liked-images-list'); // List container for liked images.
const dateInput = document.getElementById('date-input'); // Date input field.
if (dateInput) { const t = new Date(); dateInput.max = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
const searchBtn = document.getElementById('search-btn'); // Search button element.
const sortOptions = document.getElementById('sort-options'); // Sort options dropdown.

const backgroundLevelSelect = document.getElementById('background-level'); // Background level selection dropdown.
const setBackgroundBtn = document.getElementById('set-background-btn'); // Set background button element.

// -----------------------------------------------------------------------------
// Functions Related to Liked Images and Updating the UI
// -----------------------------------------------------------------------------

/**
 * Updates the list of liked images in the UI.
 */
export function updateLikedImagesList() {
  likedImagesList.innerHTML = ''; // Clear the existing list.
  const likedImages = getLikedImages(); // Retrieve liked images from storage.
  
  const empty = document.getElementById('liked-empty');
  if (empty) empty.hidden = likedImages.length > 0;

  likedImages.forEach(image => {
    const listItem = document.createElement('li'); // One card in the grid.
    listItem.className = 'liked-image-item';

    const imgElement = document.createElement('img');
    imgElement.src = image.isVideo ? 'assets/images/video_icon.png' : thumbSrc(image.url);
    imgElement.loading = 'lazy';
    imgElement.alt = image.title;
    imgElement.className = 'liked-thumbnail';

    const caption = document.createElement('div');
    caption.className = 'liked-caption';
    const dateEl = document.createElement('span');
    dateEl.className = 'liked-date';
    const [y, m, d] = image.date.split('-').map(Number);
    dateEl.textContent = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const titleEl = document.createElement('span');
    titleEl.className = 'liked-title';
    titleEl.textContent = image.title;
    caption.append(dateEl, titleEl);

    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-btn';
    deleteButton.setAttribute('aria-label', `Remove ${image.title} from Liked Images`);
    deleteButton.textContent = '\u2715';
    deleteButton.addEventListener('click', (e) => {
      e.stopPropagation(); // Don't open the photo.
      removeLikedImage(image.date);
      showToast('Removed from Liked Images');
    });

    listItem.addEventListener('click', async () => {
      const utcDate = new Date(y, m - 1, d);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const success = await fetchAndDisplayAPOD(utcDate, true);
      if (success) setCurrentDate(utcDate);
      else showToast("Couldn't load that photo");
    });

    listItem.append(imgElement, caption, deleteButton);
    likedImagesList.appendChild(listItem);
  });
  refreshLikeButton();
}

/**
 * Saves the list of liked images and updates the UI.
 *
 * @param {Array} images - The array of liked images to save.
 */
function saveLikedImagesList(images) {
  setLikedImages(images); // Save the liked images to storage.
  updateLikedImagesList(); // Update the liked images list in the UI.
}

/**
 * Removes a liked image based on its date.
 *
 * @param {string} imageDate - The date of the image to remove.
 */
function removeLikedImage(imageDate) {
  const likedImages = getLikedImages().filter(image => image.date !== imageDate); // Filter out the image to remove.
  saveLikedImagesList(likedImages); // Save the updated list.
}

/**
 * Adds the current image to the list of liked images.
 */
function likeCurrentImage() {
  const likedImages = getLikedImages(); // Retrieve liked images from storage.
  const currentDateStr = shownDate(); // Get the current APOD date.
  if (!currentDateStr) return; // Exit if no date is present.

  const currentImage = {
    date: currentDateStr, // Set the image date.
    title: apodTitle.textContent, // Set the image title.
    url: (apodImage.style.display === 'none') ? 'assets/images/video_icon.png' : apodImage.src, // Set the image URL based on media type.
    isVideo: apodImage.style.display === 'none', // Determine if the media is a video.
  };

  const isDuplicate = likedImages.some(image => image.date === currentImage.date); // Check for duplicates.
  if (!isDuplicate) {
    likedImages.push(currentImage); // Add the new image to the list.
    saveLikedImagesList(likedImages); // Save and update the UI.
    showToast('Added to Liked Images');
    likeBtn.classList.remove('pop'); void likeBtn.offsetWidth; likeBtn.classList.add('pop');
  } else {
    // Tapping the filled heart again removes it.
    removeLikedImage(currentDateStr);
    showToast('Removed from Liked Images');
  }
}

/**
 * Sorts the liked images based on the selected criteria.
 *
 * @param {string} criteria - The criteria to sort by.
 */
function sortLikedImages(criteria) {
  const likedImages = getLikedImages(); // Retrieve liked images from storage.
  switch (criteria) { // Determine sorting based on criteria.
    case 'date-asc':
      likedImages.sort((a, b) => new Date(a.date) - new Date(b.date)); // Sort by ascending date.
      break;
    case 'date-desc':
      likedImages.sort((a, b) => new Date(b.date) - new Date(a.date)); // Sort by descending date.
      break;
  }
  saveLikedImagesList(likedImages); // Save and update the UI.
}

// -----------------------------------------------------------------------------
// Event Listeners for Sorting, Navigation, and Interactions
// -----------------------------------------------------------------------------

// Add change event listener to the sort options dropdown.
sortOptions.addEventListener('change', (e) => {
  sortLikedImages(e.target.value); // Sort the liked images based on selected value.
});

// Add click event listeners to the previous and next buttons.
prevBtn.addEventListener('click', () => changeDate(-1, currentDate, setCurrentDate, fetchAndDisplayAPOD)); // Navigate to the previous date.
nextBtn.addEventListener('click', () => changeDate(1, currentDate, setCurrentDate, fetchAndDisplayAPOD)); // Navigate to the next date.

// Add click event listener to the like button.
likeBtn.addEventListener('click', likeCurrentImage); // Like the current image.

// Add keydown event listener for arrow key navigation.
document.addEventListener('keydown', (event) => {
  if (!viewer.hidden) { if (event.key === 'Escape') closeViewer(); return; }
  if (event.target === dateInput) return;
  if (event.key === 'ArrowLeft') changeDate(-1, currentDate, setCurrentDate, fetchAndDisplayAPOD); // Navigate to the previous date with left arrow.
  if (event.key === 'ArrowRight') changeDate(1, currentDate, setCurrentDate, fetchAndDisplayAPOD); // Navigate to the next date with right arrow.
});

// Add click event listener to the search button.
searchBtn.addEventListener('click', async () => {
  const inputDate = dateInput.value.trim(); // Get the input date.
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(inputDate); // Validate the date format.

  if (isValidDate) {
    const [year, month, day] = inputDate.split('-').map(Number); // Split the date components.
    const selectedDate = normalizeDate(new Date(year, month - 1, day)); // Create a normalized date object.
    const today = normalizeDate(new Date()); // Get today's date.

    if (selectedDate.getTime() > today.getTime()) { // Check if the selected date is in the future.
      showToast("Our telescopes can't see the future!!");
      return; // Exit the function.
    }

    const success = await fetchAndDisplayAPOD(selectedDate, true); // Fetch and display the APOD for the selected date.
    if (success) {
      setCurrentDate(selectedDate); // Update the current date state.
    }
  } else {
    showToast('Pick a date first'); // Nothing chosen yet.
  }
});

// Add keydown event listener to the date input for handling the Enter key.
dateInput.addEventListener('keydown', async (event) => {
  if (event.key === 'Enter') { // Check if the Enter key was pressed.
    const inputDate = dateInput.value.trim(); // Get the input date.
    const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(inputDate); // Validate the date format.

    if (isValidDate) {
      const [year, month, day] = inputDate.split('-').map(Number); // Split the date components.
      const selectedDate = normalizeDate(new Date(year, month - 1, day)); // Create a normalized date object.
      const today = normalizeDate(new Date()); // Get today's date.

      if (selectedDate.getTime() > today.getTime()) { // Check if the selected date is in the future.
        showToast("Our telescopes can't see the future!!");
        return; // Exit the function.
      }

      const success = await fetchAndDisplayAPOD(selectedDate, true); // Fetch and display the APOD for the selected date.
      if (success) {
        setCurrentDate(selectedDate); // Update the current date state.
      }
    } else {
      showToast('Pick a date first'); // Nothing chosen yet.
    }
  }
});

// Add click event listener to the set background button.
setBackgroundBtn.addEventListener('click', () => {
  if (currentMediaType.type === 'video') { // Check if the current media is a video.
    showToast('Videos can\'t be game backgrounds');
    return; // Exit the function.
  }
  if (currentMediaType.type === 'unavailable') { // A day not shown in this gallery.
    showToast('Pick a photo from the gallery');
    return;
  }
  const selectedLevel = backgroundLevelSelect.value; // Get the selected background level.
  if (!levelOpen(parseInt(selectedLevel.replace('level', ''), 10))) {   // Full game only.
    showToast('That level is in the full game, coming soon to the App Store');
    return;
  }
  const selectedDate = shownDate(); // Get the current APOD date.
  if (!selectedDate) { // Check if a date is selected.
    showToast('Wait for the photo to load');
    return; // Exit the function.
  }
  saveBackground(selectedLevel, selectedDate); // Save the selected background.
  const formattedLevel = selectedLevel.replace('level', 'Level '); // Format the background level text.
  if (EMBEDDED) {
    // Opened from inside the game: let the game know (it puts the photo up).
    showToast(`Set as the ${formattedLevel} background`);
    tellGame({ type: 'starhalt:photo', level: parseInt(selectedLevel.replace('level', ''), 10) });
    return;
  }
  showToast(`Set as the ${formattedLevel} background`, { label: 'Play now \u203A', href: 'https://sebastianomalley.github.io/space-game/beta/' });
});

// -----------------------------------------------------------------------------
// Initialization Function to Set Up Event Handlers and Initial State
// -----------------------------------------------------------------------------

/**
 * Initializes event handlers and updates the liked images UI.
 *
 * @param {Function} initialFetchFunc - The initial function to fetch and display APOD.
 * @param {Function} updateLikedImagesUI - The function to update the liked images UI.
 */
export function initializeEventHandlers(initialFetchFunc, updateLikedImagesUI) {
  // Update the liked images list in the UI.
  updateLikedImagesUI();
  
  // Perform the initial fetch to display today's APOD.
  initialFetchFunc();
}

// -----------------------------------------------------------------------------
// Like button state, share, swipe, full screen viewer, Read more
// -----------------------------------------------------------------------------

// Filled heart when the photo on screen is already liked.
function refreshLikeButton() {
  const liked = getLikedImages().some((image) => image.date === shownDate());
  likeBtn.classList.toggle('is-liked', liked);
  likeBtn.setAttribute('aria-label', liked ? 'Remove from Liked Images' : 'Like this photo');
  likeBtn.setAttribute('aria-pressed', liked ? 'true' : 'false');
}

// Description: first few lines, with Read more when there's more.
const description = document.getElementById('apod-description');
const readMore = document.getElementById('read-more');
function setupReadMore() {
  description.classList.add('clamped');
  readMore.textContent = 'Read more';
  // Only offer it when the text is actually cut off.
  requestAnimationFrame(() => { readMore.hidden = description.scrollHeight <= description.clientHeight + 2; });
}
readMore.addEventListener('click', () => {
  const open = description.classList.toggle('clamped') === false;
  readMore.textContent = open ? 'Show less' : 'Read more';
});

// Long titles shrink a little so they always fit in the same two lines.
function fitTitle() {
  apodTitle.style.fontSize = '';
  let size = parseFloat(getComputedStyle(apodTitle).fontSize);
  while (apodTitle.scrollHeight > apodTitle.clientHeight + 1 && size > 16) {
    size -= 1;
    apodTitle.style.fontSize = size + 'px';
  }
  apodTitle.title = apodTitle.textContent; // Full title on hover, just in case.
}
window.addEventListener('resize', fitTitle);

document.addEventListener('apod:shown', () => {
  refreshLikeButton();
  fitTitle();
  setupReadMore();
});

// Share: the iPhone share sheet where available, otherwise copy the link.
document.getElementById('share-btn').addEventListener('click', async () => {
  const day = shownDate();
  if (!day) return;
  const url = `${location.origin}${location.pathname}?date=${day}`;
  const title = apodTitle.textContent;
  try {
    if (navigator.share) {
      await navigator.share({ title, text: `${title}, NASA's Astronomy Picture of the Day`, url });
    } else {
      await navigator.clipboard.writeText(url);
      showToast('Link copied');
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // Share sheet closed.
    // Sharing can be blocked (for example inside another site's window): copy instead.
    try { await navigator.clipboard.writeText(url); showToast('Link copied'); }
    catch (err) { showToast("Couldn't share from here"); }
  }
});

// Swipe the photo: left for the next day, right for the day before.
const frame = document.getElementById('apod-frame');
let swipe = null;
frame.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  swipe = { x: e.clientX, y: e.clientY, t: Date.now() };
});
frame.addEventListener('pointerup', (e) => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, quick = Date.now() - swipe.t < 600;
  swipe = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && quick) {
    changeDate(dx < 0 ? 1 : -1, currentDate, setCurrentDate, fetchAndDisplayAPOD);
  } else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
    openViewer(); // A tap opens the photo full screen.
  }
});
frame.addEventListener('pointercancel', () => { swipe = null; });

// Full screen viewer with pinch, drag and double-tap zoom.
const viewer = document.getElementById('viewer');
const viewerImg = document.getElementById('viewer-image');
let zoom = { s: 1, x: 0, y: 0 };
const pointers = new Map();
let gesture = null, lastTap = 0;

function applyZoom() {
  viewerImg.style.transform = `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`;
}
function resetZoom() {
  zoom = { s: 1, x: 0, y: 0 };
  viewerImg.style.transition = 'transform .25s ease';
  applyZoom();
  setTimeout(() => { viewerImg.style.transition = ''; }, 260);
}
function openViewer() {
  if (currentMediaType.type !== 'image' || !apodImage.src || apodImage.style.display === 'none') return;
  viewerImg.src = apodImage.src;
  viewerImg.alt = apodTitle.textContent;
  // Swap in a sharper copy for zooming, when NASA's site can resize it.
  const big = apodImage.src.match(/^(https:\/\/assets\.science\.nasa\.gov\/dynamicimage\/[^?]+)/);
  if (big) {
    const hi = new Image();
    hi.onload = () => { if (!viewer.hidden) viewerImg.src = hi.src; };
    hi.src = `${big[1]}?w=2400&fit=clip`;
  }
  zoom = { s: 1, x: 0, y: 0 };
  applyZoom();
  viewer.hidden = false;
  document.body.style.overflow = 'hidden';
  const hint = viewer.querySelector('.viewer-hint');
  hint.style.animation = 'none'; void hint.offsetWidth; hint.style.animation = '';
}
function closeViewer() {
  viewer.hidden = true;
  document.body.style.overflow = '';
}
document.getElementById('viewer-close').addEventListener('click', (e) => { e.stopPropagation(); closeViewer(); });

// Zoom around a point (screen coordinates), keeping that point still.
function zoomAt(px, py, newScale) {
  const rect = viewerImg.getBoundingClientRect();
  const ox = rect.left - zoom.x, oy = rect.top - zoom.y; // Image position at no translation.
  const k = newScale / zoom.s;
  zoom.x = px - ox - (px - ox - zoom.x) * k;
  zoom.y = py - oy - (py - oy - zoom.y) * k;
  zoom.s = newScale;
}

viewer.addEventListener('pointerdown', (e) => {
  if (e.target.id === 'viewer-close') return;
  viewer.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { type: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), s: zoom.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  } else {
    gesture = { type: 'pan', x: e.clientX, y: e.clientY, zx: zoom.x, zy: zoom.y, moved: false };
  }
});
viewer.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture && gesture.type === 'pinch' && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const s = Math.min(6, Math.max(1, gesture.s * Math.hypot(a.x - b.x, a.y - b.y) / gesture.dist));
    zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, s);
    applyZoom();
  } else if (gesture && gesture.type === 'pan') {
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) gesture.moved = true;
    if (zoom.s > 1) { zoom.x = gesture.zx + dx; zoom.y = gesture.zy + dy; applyZoom(); }
    else if (dy > 0) { viewerImg.style.transform = `translateY(${dy}px)`; viewer.style.background = `rgba(0,0,0,${Math.max(0.3, 1 - dy / 400)})`; }
  }
});
function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (gesture && gesture.type === 'pan' && pointers.size === 0) {
    const dy = e.clientY - gesture.y;
    viewer.style.background = '';
    if (zoom.s === 1 && dy > 120) { closeViewer(); }          // Swipe down to close.
    else if (zoom.s === 1) { applyZoom(); }
    if (!gesture.moved) {
      const now = Date.now();
      if (now - lastTap < 300) {                              // Double-tap: zoom in or back out.
        if (zoom.s > 1) resetZoom();
        else { viewerImg.style.transition = 'transform .25s ease'; zoomAt(e.clientX, e.clientY, 2.5); applyZoom(); setTimeout(() => { viewerImg.style.transition = ''; }, 260); }
        lastTap = 0;
      } else lastTap = now;
    }
  }
  if (pointers.size === 0) {
    gesture = null;
    if (zoom.s < 1.02) resetZoom();
  } else if (pointers.size === 1) {
    const [p] = [...pointers.values()];
    gesture = { type: 'pan', x: p.x, y: p.y, zx: zoom.x, zy: zoom.y, moved: true };
  }
}
viewer.addEventListener('pointerup', endPointer);
viewer.addEventListener('pointercancel', endPointer);
// Mouse wheel / trackpad zoom on a computer.
viewer.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomAt(e.clientX, e.clientY, Math.min(6, Math.max(1, zoom.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15))));
  if (zoom.s === 1) { zoom.x = 0; zoom.y = 0; }
  applyZoom();
}, { passive: false });

// "Report this photo": an email to the studio with the photo's date and title filled in.
const reportLink = document.getElementById('report-photo');
document.addEventListener('apod:shown', (e) => {
  if (!reportLink) return;
  const d = e.detail || {};
  const subject = `Report a photo: ${d.date || ''}`;
  const body = `Photo: ${d.title || ''} (${d.date || ''})\n\nWhat's wrong with it:\n\n`;
  reportLink.href = `mailto:hello@adigitalmediastudio.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  reportLink.hidden = false;
});
