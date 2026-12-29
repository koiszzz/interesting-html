// Browser localStorage persistence for NO CHUTE (records, gear, settings).
import { GEAR_ITEMS } from './config.js';

const STORAGE_KEY = 'no_chute_save_v1';

const DEFAULT_SAVE = {
  bestOpening: null,
  bestByRoute: {},
  totalLandings: 0,
  equippedGear: 'navy',
  settings: {
    reducedMotion: false,
    invertPitch: false,
    quality: 'high',
    volume: 0.75,
  },
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return {
      bestOpening: typeof parsed.bestOpening === 'number' ? parsed.bestOpening : null,
      bestByRoute: parsed.bestByRoute && typeof parsed.bestByRoute === 'object' ? parsed.bestByRoute : {},
      totalLandings: Number(parsed.totalLandings) || 0,
      equippedGear: typeof parsed.equippedGear === 'string' ? parsed.equippedGear : 'navy',
      settings: {
        reducedMotion: Boolean(parsed.settings?.reducedMotion),
        invertPitch: Boolean(parsed.settings?.invertPitch),
        quality: ['high', 'medium', 'low'].includes(parsed.settings?.quality) ? parsed.settings.quality : 'high',
        volume: typeof parsed.settings?.volume === 'number' ? Math.max(0, Math.min(1, parsed.settings.volume)) : 0.75,
      },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function recordLanding(save, routeId, openingHeightM) {
  const h = Math.max(1, Math.round(openingHeightM));
  save.totalLandings += 1;
  let isNewBest = false;
  if (save.bestOpening === null || h < save.bestOpening) {
    save.bestOpening = h;
    isNewBest = true;
  }
  const prevRoute = save.bestByRoute[routeId];
  if (typeof prevRoute !== 'number' || h < prevRoute) {
    save.bestByRoute[routeId] = h;
    isNewBest = true;
  }
  persistSave(save);
  return { height: h, isNewBest };
}

export function isGearUnlocked(save, gearId) {
  const item = GEAR_ITEMS.find((g) => g.id === gearId);
  if (!item) return false;
  return item.unlockedByDefault || item.check(save);
}

export function getEquippedGear(save) {
  const item = GEAR_ITEMS.find((g) => g.id === save.equippedGear);
  if (item && isGearUnlocked(save, item.id)) return item;
  return GEAR_ITEMS[0];
}
