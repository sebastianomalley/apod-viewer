// main.js

// Import necessary functions and state variables from other modules.
import { currentDate, normalizeDate, getLikedImages, setCurrentDate, LATEST_APOD_DATE } from './storage.js?v=43';
import { updateLikedImagesList } from './eventHandlers.js?v=43'; // Move the UI update logic there.
import { fetchAndDisplayAPOD } from './api.js?v=43';
import { showNoImageState } from './ui.js?v=43';
import './tips.js?v=43'; // First visit: the swipe and Set background tips.

/**
 * Initializes the application once the window has fully loaded.
 */
window.onload = async () => {
  // Normalize today's date to ensure consistency in date formatting.
  const today = normalizeDate(new Date(Math.min(Date.now(), LATEST_APOD_DATE.getTime())));
  
  // Check if the currentDate is set to a future date.
  if (currentDate.getTime() > today.getTime()) {
    setCurrentDate(today); // Reset currentDate to today if it's in the future.
  }

  // A shared link (?date=YYYY-MM-DD) opens on that day.
  const linked = new URLSearchParams(location.search).get('date');
  if (/^\d{4}-\d{2}-\d{2}$/.test(linked || '')) {
    const [y, mo, d] = linked.split('-').map(Number);
    const day = normalizeDate(new Date(y, mo - 1, d));
    if (day.getTime() <= today.getTime() && (await fetchAndDisplayAPOD(day, true))) {
      setCurrentDate(day);
      updateLikedImagesList();
      return;
    }
  }

  // Fetch and display the Astronomy Picture of the Day (APOD) for the current date.
  let success = await fetchAndDisplayAPOD(currentDate);

  // Some days are videos, pages or photos that aren't free to use; step back to the
  // closest day that has one instead of greeting people with an error.
  for (let i = 0; !success && i < 60; i++) {   // (Up to two months: the gallery skips photos that aren't free to use.)
    const prev = normalizeDate(new Date(currentDate));
    prev.setDate(prev.getDate() - 1);
    setCurrentDate(prev);
    success = await fetchAndDisplayAPOD(prev);
  }
  
  // If fetching the APOD was unsuccessful, alert the user.
  if (!success) {
    showNoImageState(currentDate);
  }

  // Update the list of liked images in the UI.
  updateLikedImagesList();
};
