/** Bindings for what Lively Wallpaper calls or fires on `window`. */

declare global {
  interface Window {
    livelyPropertyListener?: (name: string, val: unknown) => void;
    livelyWallpaperPlaybackChanged?: (data: string | { IsPaused?: boolean }) => void;
  }
}

interface Handlers {
  onProperty(name: string, value: unknown): void;
  onPause(paused: boolean): void;
}

export function connectLively({ onProperty, onPause }: Handlers): void {
  window.livelyPropertyListener = onProperty;

  // Lively's own pause callback. Needs "--pause-event true" in LivelyInfo.json.
  window.livelyWallpaperPlaybackChanged = (data) => {
    try {
      const state = typeof data === 'string' ? JSON.parse(data) : data;
      onPause(Boolean(state?.IsPaused));
    } catch {
      // Not a playback message; keep the current state.
    }
  };

  // DOM event equivalents, for other hosts and scripts.
  // `lively-pause` pauses unless it carries `detail: false` or `detail: { paused: false }`.
  window.addEventListener('lively-pause', (event) => {
    const detail: unknown = (event as CustomEvent).detail;
    onPause(detail !== false && (detail as { paused?: boolean } | null)?.paused !== false);
  });
  window.addEventListener('lively-resume', () => onPause(false));
}
