import properties from '../lively/LivelyProperties.json';

export interface Settings {
  githubUsername: string;
  customLines: string;
  /** 0–100 */
  scrollSpeed: number;
  /** 0–100 */
  lineDensity: number;
  /** CSS pixels on a 1080p screen */
  fontSize: number;
  /** 5–100 */
  opacity: number;
  /** Index into THEMES */
  colorTheme: number;
}

/** Text colors, in the order of the dropdown items in LivelyProperties.json. */
export const THEMES = ['#e6e6e3', '#7df2a0', '#e2a350'] as const;

/** Short names accepted in the page URL, next to the full property names. */
const ALIASES: Record<string, keyof Settings> = {
  user: 'githubUsername',
  lines: 'customLines',
  speed: 'scrollSpeed',
  density: 'lineDensity',
  size: 'fontSize',
  theme: 'colorTheme',
};

const THEME_NAMES: Record<string, number> = { mono: 0, monochrome: 0, green: 1, phosphor: 1, amber: 2 };

export const settings: Settings = {
  githubUsername: properties.githubUsername.value,
  customLines: properties.customLines.value,
  scrollSpeed: properties.scrollSpeed.value,
  lineDensity: properties.lineDensity.value,
  fontSize: properties.fontSize.value,
  opacity: properties.opacity.value,
  colorTheme: properties.colorTheme.value,
};

/** Validates and stores one setting. Returns its name if the value changed. */
export function applySetting(name: string, value: unknown): keyof Settings | null {
  if (!Object.hasOwn(settings, name)) return null;
  const key = name as keyof Settings;
  let next: string | number;

  if (key === 'githubUsername' || key === 'customLines') {
    next = String(value ?? '').trim();
  } else {
    if (value === null || value === '') return null;
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    if (key === 'colorTheme') {
      if (!(number in THEMES)) return null;
      next = number;
    } else {
      const { min, max } = properties[key];
      next = Math.min(max, Math.max(min, number));
    }
  }

  if (settings[key] === next) return null;
  Object.assign(settings, { [key]: next });
  return key;
}

/** Lively has no settings menu for wallpapers added by URL, so the URL can carry them. */
export function applyUrlSettings(search: string): void {
  for (const [name, value] of new URLSearchParams(search)) {
    const key = ALIASES[name] ?? name;
    applySetting(key, key === 'colorTheme' ? (THEME_NAMES[value.toLowerCase()] ?? value) : value);
  }
}
