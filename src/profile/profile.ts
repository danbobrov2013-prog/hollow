export type HideSpot = 'wardrobe' | 'bed' | 'none';
export type RunDirection = 'hallway' | 'bedroom' | 'wardrobe' | 'unknown';

export interface PlayerProfile {
  nightsPlayed: number;
  hides: Record<Exclude<HideSpot, 'none'>, number>;
  flashlightToggles: number;
  dangerRuns: Record<RunDirection, number>;
  stillSeconds: number;
  totalSeconds: number;
}

export const EMPTY_PROFILE: PlayerProfile = {
  nightsPlayed: 0,
  hides: { wardrobe: 0, bed: 0 },
  flashlightToggles: 0,
  dangerRuns: { hallway: 0, bedroom: 0, wardrobe: 0, unknown: 0 },
  stillSeconds: 0,
  totalSeconds: 0,
};

const STORAGE_KEY = 'hollow.player-profile.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function normalizeProfile(value: unknown): PlayerProfile {
  if (!isRecord(value)) return structuredClone(EMPTY_PROFILE);
  const hides = isRecord(value.hides) ? value.hides : {};
  const runs = isRecord(value.dangerRuns) ? value.dangerRuns : {};
  const finite = (input: unknown) =>
    typeof input === 'number' && Number.isFinite(input) ? Math.max(0, input) : 0;

  return {
    nightsPlayed: finite(value.nightsPlayed),
    hides: { wardrobe: finite(hides.wardrobe), bed: finite(hides.bed) },
    flashlightToggles: finite(value.flashlightToggles),
    dangerRuns: {
      hallway: finite(runs.hallway),
      bedroom: finite(runs.bedroom),
      wardrobe: finite(runs.wardrobe),
      unknown: finite(runs.unknown),
    },
    stillSeconds: finite(value.stillSeconds),
    totalSeconds: finite(value.totalSeconds),
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? normalizeProfile(JSON.parse(stored) as unknown) : structuredClone(EMPTY_PROFILE);
  } catch {
    return structuredClone(EMPTY_PROFILE);
  }
}

export function saveProfile(profile: PlayerProfile): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeProfile(profile)));
}

export function incrementHide(profile: PlayerProfile, spot: Exclude<HideSpot, 'none'>): void {
  profile.hides[spot] += 1;
  saveProfile(profile);
}

export function recordNight(profile: PlayerProfile, seconds: number): void {
  profile.nightsPlayed += 1;
  profile.totalSeconds += seconds;
  saveProfile(profile);
}

export function topHide(profile: PlayerProfile): Exclude<HideSpot, 'none'> {
  return profile.hides.wardrobe >= profile.hides.bed ? 'wardrobe' : 'bed';
}

export function createDossier(profile: PlayerProfile): string[] {
  const favorite = topHide(profile);
  const runEntries = Object.entries(profile.dangerRuns) as [RunDirection, number][];
  const [run, runCount] = runEntries.sort((a, b) => b[1] - a[1])[0] ?? ['unknown', 0];
  const averageStill =
    profile.totalSeconds > 0 ? Math.round(profile.stillSeconds / profile.totalSeconds * 100) : 0;
  const hideLabel = favorite === 'wardrobe' ? 'шкаф' : 'пространство под кроватью';
  const runLabel: Record<RunDirection, string> = {
    hallway: 'коридор',
    bedroom: 'спальню',
    wardrobe: 'к шкафу',
    unknown: 'никуда',
  };

  return [
    profile.hides.wardrobe + profile.hides.bed > 0
      ? `Ты чаще всего выбираешь ${hideLabel}.`
      : 'Ты пока не доверяешь ни одному укрытию.',
    profile.flashlightToggles > 3
      ? `Ты включал фонарь ${profile.flashlightToggles} раз — свет выдаёт тебя.`
      : 'Ты редко пользуешься фонарём. Темнота тебе знакома.',
    runCount > 0
      ? `В опасности ты обычно бежишь: ${runLabel[run]}.`
      : `Ты замираешь примерно в ${averageStill}% ночи.`,
  ];
}

export function encodeProfile(profile: PlayerProfile): string {
  const bytes = new TextEncoder().encode(JSON.stringify(normalizeProfile(profile)));
  let binary = '';
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function decodeProfile(encoded: string): PlayerProfile | null {
  try {
    const padded = encoded.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return normalizeProfile(JSON.parse(new TextDecoder().decode(bytes)) as unknown);
  } catch {
    return null;
  }
}

export function readSharedProfile(): PlayerProfile | null {
  const match = location.hash.match(/(?:^#|&)invite=([^&]+)/);
  if (!match) return null;
  const profile = decodeProfile(match[1]);
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  return profile;
}
