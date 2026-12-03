import {
  ROUTE_COUNT,
  VIA_A,
  VIA_B,
  VIA_SHORTCUT,
  routeExternalities,
  routeTimes,
  type Network,
  type Triple,
} from './network';
import { createRng, type Rng } from './rng';

export type ChoiceRule = 'best' | 'logit';

export interface Behaviour {
  /** 'best': take yesterday's fastest route. 'logit': prefer it, with some noise. */
  rule: ChoiceRule;
  /** Scale of the logit noise in minutes; a route this much slower is chosen e times less. */
  noise: number;
  /** Share of drivers who think about their route again on a given day. */
  reconsider: number;
  /** Share of drivers who count the delay they cause to others as their own. */
  coordinated: number;
}

export interface RunSetup {
  net: Network;
  drivers: number;
  /** First day on which the shortcut can be used. */
  openDay: number;
  behaviour: Behaviour;
  seed: number;
}

export interface DayRecord {
  flows: Triple;
  times: Triple;
  mean: number;
  /** Mean minutes of the selfish and of the coordinated drivers; NaN if there are none. */
  selfishMean: number;
  coordinatedMean: number;
}

export interface Run {
  setup: RunSetup;
  day: number;
  /** Route of each driver today. */
  routes: Uint8Array;
  /** 1 for drivers who follow the coordinating rule. */
  coordinated: Uint8Array;
  /** Coordinated drivers on each route today. */
  coordinatedFlows: Triple;
  history: DayRecord[];
  decisions: Rng;
}

const CHARACTER_STREAM = 1;
const DECISION_STREAM = 2;

function shortcutOpen(setup: RunSetup, day: number): boolean {
  return setup.net.hasShortcut && day >= setup.openDay;
}

function record(run: Run): void {
  const flows: Triple = [0, 0, 0];
  const coordinatedFlows: Triple = [0, 0, 0];
  for (let i = 0; i < run.routes.length; i++) {
    flows[run.routes[i]] += 1;
    if (run.coordinated[i]) coordinatedFlows[run.routes[i]] += 1;
  }
  const times = routeTimes(run.setup.net, flows);
  let all = 0;
  let coordinated = 0;
  let coordinatedCount = 0;
  for (let r = 0; r < ROUTE_COUNT; r++) {
    all += flows[r] * times[r];
    coordinated += coordinatedFlows[r] * times[r];
    coordinatedCount += coordinatedFlows[r];
  }
  const drivers = run.routes.length;
  const selfishCount = drivers - coordinatedCount;
  run.coordinatedFlows = coordinatedFlows;
  run.history.push({
    flows,
    times,
    mean: drivers > 0 ? all / drivers : 0,
    selfishMean: selfishCount > 0 ? (all - coordinated) / selfishCount : NaN,
    coordinatedMean: coordinatedCount > 0 ? coordinated / coordinatedCount : NaN,
  });
}

/**
 * Day 0: every driver picks one of the two original routes by a coin flip. Who is
 * coordinated and which way the coin falls depend only on the seed and the driver's
 * number, so the same people start the same way on every network.
 */
export function createRun(setup: RunSetup): Run {
  const character = createRng(setup.seed, CHARACTER_STREAM);
  const routes = new Uint8Array(setup.drivers);
  const coordinated = new Uint8Array(setup.drivers);
  for (let i = 0; i < setup.drivers; i++) {
    coordinated[i] = character.next() < setup.behaviour.coordinated ? 1 : 0;
    routes[i] = character.next() < 0.5 ? VIA_A : VIA_B;
  }
  const run: Run = {
    setup,
    day: 0,
    routes,
    coordinated,
    coordinatedFlows: [0, 0, 0],
    history: [],
    decisions: createRng(setup.seed, DECISION_STREAM),
  };
  record(run);
  return run;
}

export function today(run: Run): DayRecord {
  return run.history[run.day];
}

/** Cumulative logit probabilities over the routes, for costs in minutes. */
function logitCumulative(costs: number[], noise: number): Triple {
  const finite = costs.filter(Number.isFinite);
  const least = Math.min(...finite);
  const weights = costs.map((c) => (Number.isFinite(c) ? Math.exp(-(c - least) / noise) : 0));
  const sum = weights[0] + weights[1] + weights[2];
  return [weights[0] / sum, (weights[0] + weights[1]) / sum, 1];
}

/**
 * One day passes. Each driver who reconsiders looks at what every route took yesterday,
 * toll included, and chooses for today; everyone else repeats yesterday's route. All
 * drivers decide at once, so nobody sees what the others are about to do.
 */
export function stepDay(run: Run): void {
  const { setup } = run;
  const { behaviour, net } = setup;
  const yesterday = today(run);
  const open = shortcutOpen(setup, run.day + 1);
  const external = routeExternalities(net, yesterday.flows);

  const selfish = [0, 1, 2].map((r) => {
    if (r === VIA_SHORTCUT && !open) return Infinity;
    return yesterday.times[r] + (r === VIA_SHORTCUT ? net.toll : 0);
  });
  const considerate = selfish.map((cost, r) => cost + external[r]);
  const costs = [selfish, considerate];

  const logit = behaviour.rule === 'logit' && behaviour.noise > 0;
  const cumulative = logit ? costs.map((c) => logitCumulative(c, behaviour.noise)) : [];
  const minima = costs.map((c) => {
    const least = Math.min(...c);
    return [0, 1, 2].filter((r) => c[r] <= least + 1e-9);
  });

  const rng = run.decisions;
  for (let i = 0; i < run.routes.length; i++) {
    // Both numbers are drawn for every driver, so the streams stay aligned across networks.
    const u = rng.next();
    const v = rng.next();
    if (u >= behaviour.reconsider) continue;
    const kind = run.coordinated[i];
    if (logit) {
      const c = cumulative[kind];
      run.routes[i] = v < c[0] ? 0 : v < c[1] ? 1 : 2;
    } else {
      const best = minima[kind];
      // A driver already on one of the fastest routes has no reason to move.
      if (best.includes(run.routes[i])) continue;
      run.routes[i] = best[Math.min(best.length - 1, Math.floor(v * best.length))];
    }
  }
  run.day += 1;
  record(run);
}

export function runDays(setup: RunSetup, days: number): Run {
  const run = createRun(setup);
  while (run.day < days) stepDay(run);
  return run;
}

/** Mean travel time over the last `window` recorded days. */
export function tailMean(run: Run, window: number): number {
  const from = Math.max(0, run.history.length - window);
  let sum = 0;
  for (let d = from; d < run.history.length; d++) sum += run.history[d].mean;
  return sum / (run.history.length - from);
}

/** Largest minus smallest daily mean over the last `window` days: how much it still swings. */
export function tailSwing(run: Run, window: number): number {
  const from = Math.max(0, run.history.length - window);
  let low = Infinity;
  let high = -Infinity;
  for (let d = from; d < run.history.length; d++) {
    low = Math.min(low, run.history[d].mean);
    high = Math.max(high, run.history[d].mean);
  }
  return high - low;
}
