import { clamp } from '../utils/math.js';
import { DEFAULT_BINDINGS, normalizeBindings, remapBinding } from './Bindings.js';

const STORAGE_KEY = 'phantom.settings.v1';

const DEFAULTS = Object.freeze({
  sensitivity: 1,
  fov: 78,
  // Master gain plus four independent buses: weapon/impact effects, interface
  // feedback, ambience and radio voice. All range 0..1.
  volume: 0.65,
  sfxVolume: 0.9,
  uiVolume: 0.8,
  ambienceVolume: 0.85,
  radioVolume: 0.9,
  quality: 'high',
  invertY: false,
  reducedMotion: false,
  highContrast: false,
  colorblind: 'off',
  subtitles: true,
  subtitleSize: 'standard',
  sprintMode: 'hold',
  adsMode: 'hold',
  tutorialHints: true,
  bindings: DEFAULT_BINDINGS,
});

const QUALITY_VALUES = new Set(['high', 'medium', 'low']);
const COLORBLIND_VALUES = new Set(['off', 'deuteranopia', 'protanopia', 'tritanopia']);
const SUBTITLE_SIZES = new Set(['standard', 'large']);
const TOGGLE_MODES = new Set(['hold', 'toggle']);

const NUMBER_RANGES = {
  sensitivity: [0.2, 3],
  fov: [65, 105],
  volume: [0, 1],
  sfxVolume: [0, 1],
  uiVolume: [0, 1],
  ambienceVolume: [0, 1],
  radioVolume: [0, 1],
};

const BOOLEAN_KEYS = new Set([
  'invertY',
  'reducedMotion',
  'highContrast',
  'subtitles',
  'tutorialHints',
]);

/**
 * User settings are deliberately kept outside the game modules.
 * Persisted values are validated on read so a corrupted local entry can never
 * produce an unusable camera, an empty key map or a muted simulation.
 */
export class Settings {
  constructor() {
    this.values = { ...DEFAULTS, bindings: { ...DEFAULT_BINDINGS } };
    this.#load();
  }

  get(key) {
    return this.values[key];
  }

  set(key, value) {
    if (!(key in DEFAULTS)) return this.values[key];

    if (key === 'bindings') {
      this.values.bindings = normalizeBindings(value);
      this.#save();
      return { ...this.values.bindings };
    }
    if (key in NUMBER_RANGES) {
      const [min, max] = NUMBER_RANGES[key];
      const fallback = DEFAULTS[key];
      value = clamp(Number.isFinite(Number(value)) ? Number(value) : fallback, min, max);
    } else if (key === 'quality') {
      value = QUALITY_VALUES.has(value) ? value : DEFAULTS.quality;
    } else if (key === 'colorblind') {
      value = COLORBLIND_VALUES.has(value) ? value : DEFAULTS.colorblind;
    } else if (key === 'subtitleSize') {
      value = SUBTITLE_SIZES.has(value) ? value : DEFAULTS.subtitleSize;
    } else if (key === 'sprintMode' || key === 'adsMode') {
      value = TOGGLE_MODES.has(value) ? value : DEFAULTS[key];
    } else if (BOOLEAN_KEYS.has(key)) {
      value = Boolean(value);
    }

    this.values[key] = value;
    this.#save();
    return value;
  }

  /** Rebind one action, swapping keys instead of creating a duplicate. */
  setBinding(actionId, code) {
    this.values.bindings = remapBinding(this.values.bindings, actionId, code);
    this.#save();
    return { ...this.values.bindings };
  }

  resetBindings() {
    this.values.bindings = { ...DEFAULT_BINDINGS };
    this.#save();
    return { ...this.values.bindings };
  }

  reset() {
    this.values = { ...DEFAULTS, bindings: { ...DEFAULT_BINDINGS } };
    this.#save();
    return this.values;
  }

  #load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      for (const [key, [min, max]] of Object.entries(NUMBER_RANGES)) {
        const fallback = DEFAULTS[key];
        const numeric = Number(parsed[key]);
        this.values[key] = Number.isFinite(numeric) ? clamp(numeric, min, max) : fallback;
      }
      this.values.quality = QUALITY_VALUES.has(parsed.quality) ? parsed.quality : DEFAULTS.quality;
      this.values.colorblind = COLORBLIND_VALUES.has(parsed.colorblind)
        ? parsed.colorblind
        : DEFAULTS.colorblind;
      this.values.subtitleSize = SUBTITLE_SIZES.has(parsed.subtitleSize)
        ? parsed.subtitleSize
        : DEFAULTS.subtitleSize;
      this.values.sprintMode = TOGGLE_MODES.has(parsed.sprintMode)
        ? parsed.sprintMode
        : DEFAULTS.sprintMode;
      this.values.adsMode = TOGGLE_MODES.has(parsed.adsMode) ? parsed.adsMode : DEFAULTS.adsMode;
      for (const key of BOOLEAN_KEYS) {
        if (parsed[key] !== undefined) this.values[key] = Boolean(parsed[key]);
      }
      this.values.bindings = normalizeBindings(parsed.bindings);
    } catch {
      // Storage can be unavailable in private contexts. Defaults remain valid.
    }
  }

  #save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.values));
      this.saveFailed = false;
    } catch {
      this.saveFailed = true;
    }
  }
}

export { DEFAULTS, STORAGE_KEY };
