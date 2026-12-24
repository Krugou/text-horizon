import { loadFeed, parseUsername, readCache, toLines } from './github.ts';
import { Horizon } from './horizon';
import { fallbackLines, type Line } from './lines.ts';
import { connectLively } from './lively';
import { applySetting, applyUrlSettings, settings } from './settings';

/** With fewer commits than this, fallback lines join in so the screen does not repeat itself. */
const ENOUGH_LINES = 24;
/** Lively sends all properties right after load, and text boxes on every key press. */
const STARTUP_DELAY = 300;
const TYPING_DELAY = 1200;
const MINUTE = 60_000;

applyUrlSettings(location.search);
const horizon = new Horizon(document.querySelector<HTMLCanvasElement>('#horizon')!);

let paused = false;
let reloadTimer = 0;
/** Counts source changes, so a slow answer for a previous username is ignored. */
let generation = 0;
let nextFetch = Infinity;
let hasLines = false;

function shuffled(lines: Line[]): Line[] {
  const deck = [...lines];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

function compose(github: Line[]): Line[] {
  const fallback = shuffled(fallbackLines(settings.customLines));
  return shuffled([...github, ...fallback.slice(0, Math.max(0, ENOUGH_LINES - github.length))]);
}

function show(lines: Line[]): void {
  hasLines = true;
  horizon.show(lines);
}

/** Shows the configured source from scratch. */
async function reload(): Promise<void> {
  const current = ++generation;
  nextFetch = Infinity;
  const user = parseUsername(settings.githubUsername);
  if (!user) {
    show(shuffled(fallbackLines(settings.customLines)));
    return;
  }

  // Do not leave the screen empty while GitHub answers.
  const saved = readCache(user)?.activity ?? [];
  if (saved.length || !hasLines) show(compose(toLines(saved)));

  const feed = await loadFeed(user);
  if (current !== generation) return;
  nextFetch = feed.nextFetch;
  if (feed.activity !== saved && JSON.stringify(feed.activity) !== JSON.stringify(saved)) {
    show(compose(toLines(feed.activity)));
  } else if (!saved.length) {
    show(compose([]));
  }
}

/** Picks up new commits in the background, without disturbing what is on screen. */
async function refresh(): Promise<void> {
  const user = parseUsername(settings.githubUsername);
  if (!user || paused || Date.now() < nextFetch) return;
  const current = generation;
  nextFetch = Infinity;
  const feed = await loadFeed(user);
  if (current !== generation) return;
  nextFetch = feed.nextFetch;
  if (feed.activity.length) horizon.replenish(compose(toLines(feed.activity)));
}

function scheduleReload(delay: number): void {
  clearTimeout(reloadTimer);
  reloadTimer = window.setTimeout(reload, delay);
}

connectLively({
  onProperty(name, value) {
    switch (applySetting(name, value)) {
      case 'githubUsername':
      case 'customLines':
        scheduleReload(hasLines ? TYPING_DELAY : STARTUP_DELAY);
        break;
      case 'fontSize':
      case 'lineDensity':
        horizon.layout();
        break;
      case 'colorTheme':
        horizon.recolor();
        break;
      case 'scrollSpeed':
      case 'opacity':
        horizon.wake();
        break;
    }
  },
  onPause(value) {
    paused = value;
    horizon.setPaused(value);
    if (!value) void refresh();
  },
});

scheduleReload(STARTUP_DELAY);
setInterval(refresh, MINUTE);
