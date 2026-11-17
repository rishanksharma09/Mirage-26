/**
 * Plays /notification.mp3 for in-game notifications.
 *
 * Phones block audio until the user has touched the page, so the sound is "unlocked"
 * on the first tap/click (a silent play + pause). After that it can play from socket events.
 */
const SRC = '/notification.mp3';

let audio: HTMLAudioElement | null = null;
let unlocked = false;

function getAudio() {
  if (!audio && typeof Audio !== 'undefined') {
    audio = new Audio(SRC);
    audio.preload = 'auto';
  }
  return audio;
}

function unlock() {
  const a = getAudio();
  if (!a || unlocked) return;
  a.muted = true;
  a.play()
    .then(() => {
      a.pause();
      a.currentTime = 0;
      a.muted = false;
      unlocked = true;
      removeListeners();
    })
    .catch(() => {
      a.muted = false; // try again on the next gesture
    });
}

const EVENTS = ['pointerdown', 'touchend', 'keydown'] as const;
function removeListeners() {
  EVENTS.forEach((e) => window.removeEventListener(e, unlock, true));
}

if (typeof window !== 'undefined') {
  EVENTS.forEach((e) => window.addEventListener(e, unlock, true));
}

let lastPlayed = 0;

export function playNotificationSound() {
  const a = getAudio();
  if (!a) return;
  // Several notifications arriving together play one sound
  const now = Date.now();
  if (now - lastPlayed < 400) return;
  lastPlayed = now;
  try {
    a.muted = false;
    a.currentTime = 0;
    a.play().catch(() => {}); // still locked (no tap yet) or blocked: stay silent
  } catch {
    /* ignore */
  }
}
