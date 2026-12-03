import { runDays, tailMean, type Behaviour } from './days';
import { systemOptimum, userEquilibrium } from './equilibrium';
import { buildNetwork, type SymmetricRoads } from './network';

export interface SweepPoint {
  demand: number;
  /** Equilibrium minutes without the shortcut, with it free, and with it tolled. */
  without: number;
  free: number;
  tolled: number;
  /** Minutes at the system optimum of the network with the shortcut. */
  optimum: number;
  /** Price of anarchy of the network with the free shortcut. */
  anarchy: number;
}

export function sweepPoint(roads: SymmetricRoads, toll: number, demand: number): SweepPoint {
  const without = userEquilibrium(buildNetwork(roads, false), demand).mean;
  const open = buildNetwork(roads, true);
  const free = userEquilibrium(open, demand);
  const tolled = userEquilibrium(buildNetwork(roads, true, toll), demand).mean;
  const optimum = systemOptimum(open, demand);
  return {
    demand,
    without,
    free: free.mean,
    tolled,
    optimum: optimum.mean,
    anarchy: optimum.total > 0 ? free.total / optimum.total : 1,
  };
}

export interface SimulatedPoint {
  demand: number;
  /** Mean minutes over the last days of the run on each of the three networks. */
  without: number;
  free: number;
  tolled: number;
}

export const SWEEP_TAIL = 30;

/** Runs the day-to-day dynamic on the three networks and averages the last days. */
export function simulatePoint(
  roads: SymmetricRoads,
  toll: number,
  behaviour: Behaviour,
  demand: number,
  days: number,
  seed: number,
): SimulatedPoint {
  const drivers = Math.round(demand);
  const settle = (hasShortcut: boolean, t: number) =>
    tailMean(
      runDays(
        { net: buildNetwork(roads, hasShortcut, t), drivers, openDay: 0, behaviour, seed },
        days,
      ),
      SWEEP_TAIL,
    );
  return {
    demand: drivers,
    without: settle(false, 0),
    free: settle(true, 0),
    tolled: settle(true, toll),
  };
}

export interface TollPoint {
  toll: number;
  /** Equilibrium minutes per driver, toll not counted. */
  mean: number;
  /** Drivers on the shortcut at equilibrium. */
  users: number;
}

export function tollCurve(
  roads: SymmetricRoads,
  demand: number,
  maxToll: number,
  steps: number,
): TollPoint[] {
  const out: TollPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const toll = (maxToll * i) / steps;
    const eq = userEquilibrium(buildNetwork(roads, true, toll), demand);
    out.push({ toll, mean: eq.mean, users: eq.flows[2] });
  }
  return out;
}
