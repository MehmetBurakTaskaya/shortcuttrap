import {
  TEXTBOOK,
  TEXTBOOK_DEMAND,
  bestToll,
  buildNetwork,
  type Behaviour,
  type ChoiceRule,
  type Network,
  type SymmetricRoads,
} from '../sim';

export interface AppState {
  drivers: number;
  /** Narrow roads: minutes added per 100 drivers, and minutes when empty. */
  narrowPer100: number;
  narrowFree: number;
  /** Wide roads: minutes when empty, and minutes added per 100 drivers. */
  wideFree: number;
  widePer100: number;
  shortcutFree: number;
  shortcutPer100: number;
  /** Toll on the shortcut in the third network, in minutes. */
  toll: number;
  /** First day the shortcut can be used. */
  openDay: number;
  days: number;
  rule: ChoiceRule;
  noise: number;
  /** Percent of drivers who reconsider on a given day. */
  reconsider: number;
  /** Percent of drivers who follow the coordinating rule. */
  coordinated: number;
  /** Days per second. */
  rate: number;
  seed: number;
}

export const RATES = [1, 2, 4, 8, 16, 32, 64] as const;

export const LIMITS = {
  drivers: [500, 12000],
  narrowPer100: [0.2, 3],
  narrowFree: [0, 20],
  wideFree: [10, 90],
  widePer100: [0, 1],
  shortcutFree: [0, 30],
  shortcutPer100: [0, 1],
  toll: [0, 40],
  openDay: [0, 60],
  days: [40, 400],
  noise: [0.1, 10],
  reconsider: [1, 100],
  coordinated: [0, 100],
  seed: [0, 999999],
} as const;

export const DEFAULT_STATE: AppState = {
  drivers: TEXTBOOK_DEMAND,
  narrowPer100: TEXTBOOK.narrowSlope * 100,
  narrowFree: TEXTBOOK.narrowFree,
  wideFree: TEXTBOOK.wideFree,
  widePer100: TEXTBOOK.wideSlope * 100,
  shortcutFree: TEXTBOOK.shortcutFree,
  shortcutPer100: TEXTBOOK.shortcutSlope * 100,
  // The toll that restores the optimum on the textbook roads.
  toll: 22.5,
  openDay: 15,
  days: 100,
  rule: 'logit',
  noise: 1,
  reconsider: 8,
  coordinated: 0,
  rate: 8,
  // The year of Braess's paper.
  seed: 1968,
};

export function cloneState(state: AppState): AppState {
  return { ...state };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function nearest(stops: readonly number[], value: number): number {
  return stops.reduce((best, x) => (Math.abs(x - value) < Math.abs(best - value) ? x : best));
}

const trim = (value: number) => String(Number(value.toPrecision(6)));

const KEYS: Array<
  [key: string, field: keyof AppState, limits: readonly [number, number], whole: boolean]
> = [
  ['n', 'drivers', LIMITS.drivers, true],
  ['ns', 'narrowPer100', LIMITS.narrowPer100, false],
  ['nf', 'narrowFree', LIMITS.narrowFree, false],
  ['wf', 'wideFree', LIMITS.wideFree, false],
  ['ws', 'widePer100', LIMITS.widePer100, false],
  ['sf', 'shortcutFree', LIMITS.shortcutFree, false],
  ['ss', 'shortcutPer100', LIMITS.shortcutPer100, false],
  ['toll', 'toll', LIMITS.toll, false],
  ['open', 'openDay', LIMITS.openDay, true],
  ['days', 'days', LIMITS.days, true],
  ['noise', 'noise', LIMITS.noise, false],
  ['rec', 'reconsider', LIMITS.reconsider, true],
  ['co', 'coordinated', LIMITS.coordinated, true],
  ['seed', 'seed', LIMITS.seed, true],
];

export function encodeState(state: AppState): string {
  const params = new URLSearchParams();
  for (const [key, field] of KEYS) params.set(key, trim(state[field] as number));
  params.set('rule', state.rule);
  params.set('rate', String(state.rate));
  return params.toString();
}

export function decodeState(query: string): AppState {
  const params = new URLSearchParams(query);
  const state = cloneState(DEFAULT_STATE);
  const numbers = state as unknown as Record<string, number>;
  for (const [key, field, [min, max], whole] of KEYS) {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    numbers[field] = clamp(whole ? Math.round(value) : value, min, max);
  }
  if (params.get('rule') === 'best' || params.get('rule') === 'logit') {
    state.rule = params.get('rule') as ChoiceRule;
  }
  const rate = Number(params.get('rate'));
  if (params.get('rate') && Number.isFinite(rate)) state.rate = nearest(RATES, rate);
  state.openDay = Math.min(state.openDay, state.days);
  return state;
}

export function roadsOf(state: AppState): SymmetricRoads {
  return {
    narrowSlope: state.narrowPer100 / 100,
    narrowFree: state.narrowFree,
    wideSlope: state.widePer100 / 100,
    wideFree: state.wideFree,
    shortcutSlope: state.shortcutPer100 / 100,
    shortcutFree: state.shortcutFree,
  };
}

export function behaviourOf(state: AppState): Behaviour {
  return {
    rule: state.rule,
    noise: state.noise,
    reconsider: state.reconsider / 100,
    coordinated: state.coordinated / 100,
  };
}

export type LaneKind = 'without' | 'free' | 'tolled';
export const LANE_KINDS: readonly LaneKind[] = ['without', 'free', 'tolled'];

export function networkOf(state: AppState, kind: LaneKind): Network {
  return buildNetwork(roadsOf(state), kind !== 'without', kind === 'tolled' ? state.toll : 0);
}

/** The toll that gives the lowest equilibrium time for the current roads and demand. */
export function optimalToll(state: AppState) {
  return bestToll(networkOf(state, 'free'), state.drivers);
}

/** The best toll, rounded to the slider's half-minute steps and kept within its range. */
export function sliderToll(toll: number): number {
  return clamp(Math.round(toll * 2) / 2, LIMITS.toll[0], LIMITS.toll[1]);
}

export const PRESETS: Record<string, (state: AppState) => void> = {
  textbook: () => {},
  light: (state) => {
    state.drivers = 2000;
  },
  worst: (state) => {
    state.drivers = 4500;
  },
  heavy: (state) => {
    state.drivers = 10000;
  },
  herd: (state) => {
    state.rule = 'best';
    state.reconsider = 100;
    state.days = 60;
    state.rate = 4;
  },
  noisy: (state) => {
    state.noise = 5;
  },
  app: (state) => {
    state.coordinated = 50;
    state.days = 150;
  },
  narrow: (state) => {
    state.shortcutFree = 5;
    state.shortcutPer100 = 0.5;
  },
};

/** Presets keep the toll at the value that is best for the roads they set up. */
export function applyPreset(name: string): AppState {
  const state = cloneState(DEFAULT_STATE);
  PRESETS[name]?.(state);
  state.toll = sliderToll(optimalToll(state).toll);
  return state;
}
