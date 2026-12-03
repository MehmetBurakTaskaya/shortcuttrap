import {
  LINKS,
  ROUTES,
  ROUTE_COUNT,
  VIA_SHORTCUT,
  buildNetwork,
  routeAllowed,
  routeTimes,
  totalTime,
  type LinkName,
  type Network,
  type SymmetricRoads,
  type Triple,
} from './network';

export interface Assignment {
  /** Drivers on each route. */
  flows: Triple;
  /** Minutes on each route at these flows, toll not included. */
  times: Triple;
  /** Minutes per driver, averaged over everyone. */
  mean: number;
  /** Minutes driven by everyone together. */
  total: number;
}

function uses(route: number, link: LinkName): boolean {
  return ROUTES[route].includes(link);
}

/** Solves a small dense linear system in place. Returns null if it is singular. */
function solveLinear(m: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  let scale = 0;
  for (const row of m) for (const v of row) scale = Math.max(scale, Math.abs(v));
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    }
    if (Math.abs(m[pivot][col]) <= 1e-13 * scale) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    [rhs[col], rhs[pivot]] = [rhs[pivot], rhs[col]];
    for (let r = col + 1; r < n; r++) {
      const k = m[r][col] / m[col][col];
      if (k === 0) continue;
      for (let c = col; c < n; c++) m[r][c] -= k * m[col][c];
      rhs[r] -= k * rhs[col];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = rhs[r];
    for (let c = r + 1; c < n; c++) sum -= m[r][c] * x[c];
    x[r] = sum / m[r][r];
  }
  return x;
}

/**
 * Minimises ½·xᵀQx + qᵀx over route flows x ≥ 0 that add up to `demand`, by trying every
 * set of used routes and keeping the one that satisfies the Kuhn–Tucker conditions. With
 * three routes that is at most seven small linear systems.
 */
function minimiseOnSimplex(Q: number[][], q: number[], demand: number, allowed: boolean[]): Triple {
  const routes = [0, 1, 2].filter((r) => allowed[r]);
  let scale = demand;
  for (const r of routes) scale = Math.max(scale, Math.abs(q[r]), Math.abs(Q[r][r]) * demand);
  const tolerance = 1e-9 * Math.max(1, scale);

  const attempt = (ridge: number): Triple | null => {
    for (let mask = 1; mask < 1 << routes.length; mask++) {
      const used = routes.filter((_, i) => mask & (1 << i));
      const n = used.length;
      const m: number[][] = [];
      const rhs: number[] = [];
      for (let i = 0; i < n; i++) {
        const row = used.map((r, j) => Q[used[i]][r] + (i === j ? ridge : 0));
        row.push(-1);
        m.push(row);
        rhs.push(-q[used[i]]);
      }
      m.push([...used.map(() => 1), 0]);
      rhs.push(demand);
      const solution = solveLinear(m, rhs);
      if (!solution) continue;
      const lambda = solution[n];
      const x: Triple = [0, 0, 0];
      let feasible = true;
      used.forEach((r, i) => {
        if (solution[i] < -1e-9 * Math.max(1, demand)) feasible = false;
        x[r] = Math.max(0, solution[i]);
      });
      if (!feasible) continue;
      const optimal = routes.every((r) => {
        if (used.includes(r)) return true;
        const gradient = Q[r][0] * x[0] + Q[r][1] * x[1] + Q[r][2] * x[2] + q[r];
        return gradient >= lambda - tolerance;
      });
      if (optimal) return x;
    }
    return null;
  };

  // Roads with no congestion at all leave the split undetermined; a vanishing ridge then
  // picks the most even one without moving any travel time.
  return (
    attempt(0) ??
    attempt(1e-10) ??
    attempt(1e-6) ?? [demand / routes.length, demand / routes.length, 0]
  );
}

function quadraticForm(net: Network, slopeFactor: number): { Q: number[][]; q: number[] } {
  const Q = [0, 1, 2].map(() => [0, 0, 0]);
  const q = [0, 0, 0];
  for (const link of LINKS) {
    for (let r = 0; r < ROUTE_COUNT; r++) {
      if (!uses(r, link)) continue;
      q[r] += net[link].free;
      for (let s = 0; s < ROUTE_COUNT; s++) {
        if (uses(s, link)) Q[r][s] += slopeFactor * net[link].slope;
      }
    }
  }
  return { Q, q };
}

function describe(net: Network, flows: Triple): Assignment {
  const times = routeTimes(net, flows);
  const total = totalTime(net, flows);
  const demand = flows[0] + flows[1] + flows[2];
  return { flows, times, total, mean: demand > 0 ? total / demand : 0 };
}

function allowedRoutes(net: Network): boolean[] {
  return [0, 1, 2].map((r) => routeAllowed(net, r));
}

/**
 * Wardrop's user equilibrium: every used route costs the same and no unused route is
 * cheaper. It is the minimiser of Beckmann's potential, the sum over links of the integral
 * of the delay function, with the toll counted as part of the cost of the shortcut.
 */
export function userEquilibrium(net: Network, demand: number): Assignment {
  if (demand <= 0) return describe(net, [0, 0, 0]);
  const { Q, q } = quadraticForm(net, 1);
  q[VIA_SHORTCUT] += net.toll;
  return describe(net, minimiseOnSimplex(Q, q, demand, allowedRoutes(net)));
}

/**
 * The system optimum: the split with the least total time. For linear delays its objective
 * is Beckmann's with every slope doubled. The toll is a transfer and does not count.
 */
export function systemOptimum(net: Network, demand: number): Assignment {
  if (demand <= 0) return describe(net, [0, 0, 0]);
  const { Q, q } = quadraticForm(net, 2);
  return describe(net, minimiseOnSimplex(Q, q, demand, allowedRoutes(net)));
}

/** Total time at equilibrium over total time at the optimum. */
export function priceOfAnarchy(net: Network, demand: number): number {
  const optimum = systemOptimum(net, demand).total;
  return optimum > 0 ? userEquilibrium(net, demand).total / optimum : 1;
}

export interface TollResult {
  /** The toll that gives the lowest equilibrium travel time. */
  toll: number;
  /** Mean minutes at equilibrium with that toll. */
  mean: number;
  /** Mean minutes at the system optimum. */
  optimum: number;
  /** Whether a toll on the shortcut alone gets all the way to the optimum. */
  reachesOptimum: boolean;
  /** Tolls at or above this leave the shortcut empty. */
  ceiling: number;
}

/** The toll above which no selfish driver uses the shortcut. */
export function tollCeiling(net: Network, demand: number): number {
  const closed = userEquilibrium({ ...net, hasShortcut: false, toll: 0 }, demand);
  const best = Math.min(
    ...[0, 1].filter((r) => closed.flows[r] > 0 || demand <= 0).map((r) => closed.times[r]),
  );
  return Math.max(0, best - closed.times[VIA_SHORTCUT]);
}

/**
 * Searches the toll on the shortcut for the lowest equilibrium travel time. In the
 * symmetric network one toll is enough to reach the optimum; in general it need not be,
 * and the result says which.
 */
export function bestToll(net: Network, demand: number): TollResult {
  const open = { ...net, hasShortcut: true };
  const optimum = systemOptimum(open, demand).mean;
  const ceiling = tollCeiling(open, demand);
  const at = (toll: number) => userEquilibrium({ ...open, toll }, demand).mean;
  const steps = 240;
  const tolerance = 1e-9 * Math.max(1, optimum);

  let low = Infinity;
  const values: number[] = [];
  for (let i = 0; i <= steps; i++) {
    values.push(at((ceiling * i) / steps));
    low = Math.min(low, values[i]);
  }
  const centre = values.findIndex((v) => v <= low + tolerance);
  // The curve is piecewise quadratic in the toll, so the lowest grid point can sit beside
  // the true minimum; a ternary search in the two neighbouring cells settles it.
  let a = (ceiling * Math.max(0, centre - 1)) / steps;
  let b = (ceiling * Math.min(steps, centre + 1)) / steps;
  for (let i = 0; i < 100; i++) {
    const m1 = a + (b - a) / 3;
    const m2 = b - (b - a) / 3;
    if (at(m1) <= at(m2)) b = m2;
    else a = m1;
  }
  let hi = (a + b) / 2;
  // No toll at all wins a tie, and so does the ceiling against a point a hair below it.
  if (at(0) <= at(hi) + tolerance) hi = 0;
  else if (ceiling - hi < 1e-6 * Math.max(1, ceiling)) hi = ceiling;
  const mean = at(hi);
  return {
    toll: hi,
    mean,
    optimum,
    reachesOptimum: mean <= optimum + 1e-7 * Math.max(1, optimum),
    ceiling,
  };
}

/** Equilibrium minutes with the shortcut minus equilibrium minutes without it. */
export function shortcutPenalty(roads: SymmetricRoads, demand: number, toll = 0): number {
  const withIt = userEquilibrium(buildNetwork(roads, true, toll), demand).mean;
  const without = userEquilibrium(buildNetwork(roads, false), demand).mean;
  return withIt - without;
}

const PENALTY_FLOOR = 1e-7;

/**
 * The range of demand, up to `maxDemand`, in which the free shortcut makes the equilibrium
 * travel time longer. Found by scanning and bisecting; null if it never does.
 */
export function paradoxRange(
  roads: SymmetricRoads,
  maxDemand: number,
): { from: number; to: number } | null {
  const steps = 800;
  const hurts = (demand: number) => shortcutPenalty(roads, demand) > PENALTY_FLOOR;
  const edge = (outside: number, inside: number) => {
    for (let i = 0; i < 60; i++) {
      const mid = (outside + inside) / 2;
      if (hurts(mid)) inside = mid;
      else outside = mid;
    }
    return (outside + inside) / 2;
  };
  let from: number | null = null;
  let to: number | null = null;
  let previous = 0;
  for (let i = 1; i <= steps; i++) {
    const demand = (maxDemand * i) / steps;
    const now = hurts(demand);
    if (now && from === null) from = edge(previous, demand);
    if (!now && from !== null && to === null) to = edge(demand, previous);
    previous = demand;
  }
  if (from === null) return null;
  return { from, to: to ?? maxDemand };
}

/**
 * Closed form for the symmetric network with uncongested wide roads and shortcut: with
 * K = (wide − shortcut − narrowFree) / slope, the shortcut hurts for 2K/3 < demand < 2K.
 */
export function textbookParadoxRange(roads: SymmetricRoads): { from: number; to: number } | null {
  if (roads.wideSlope !== 0 || roads.shortcutSlope !== 0 || roads.narrowSlope <= 0) return null;
  const k = (roads.wideFree - roads.shortcutFree - roads.narrowFree) / roads.narrowSlope;
  return k > 0 ? { from: (2 * k) / 3, to: 2 * k } : null;
}

export interface Deviation {
  /** The driver's minutes today, on the route they are on. */
  stay: number;
  /** Their minutes on the other route once they have joined it. */
  switched: number;
  /** Minutes gained (negative) or lost by all other drivers together. */
  others: number;
}

/** What happens if a single driver moves from one route to another and nobody else reacts. */
export function switchOne(
  net: Network,
  flows: ArrayLike<number>,
  from: number,
  to: number,
): Deviation {
  const before: Triple = [flows[0], flows[1], flows[2]];
  const after: Triple = [flows[0], flows[1], flows[2]];
  after[from] -= 1;
  after[to] += 1;
  const stay = routeTimes(net, before)[from];
  const switched = routeTimes(net, after)[to];
  return {
    stay,
    switched,
    others: totalTime(net, after) - switched - (totalTime(net, before) - stay),
  };
}
