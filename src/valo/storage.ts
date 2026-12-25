import type { CareerStats, SavedSettings } from './types';

const STATS_KEY = 'valostrike_career_v1';
const SETTINGS_KEY = 'valostrike_settings_v1';

export const DEFAULT_CAREER: CareerStats = {
  matches: 0,
  wins: 0,
  kills: 0,
  headshots: 0,
  aces: 0,
};

export const DEFAULT_SETTINGS: SavedSettings = {
  sensitivity: 1.0,
  volume: 0.75,
  side: 'attack',
  difficulty: 'normal',
  crosshairColor: '#18e0c1',
};

export function loadCareer(): CareerStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { ...DEFAULT_CAREER };
    return { ...DEFAULT_CAREER, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CAREER };
  }
}

export function saveCareer(stats: CareerStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

export function loadSettings(): SavedSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: SavedSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}
