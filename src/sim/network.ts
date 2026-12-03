/** Travel time on a link in minutes when `flow` drivers use it: slope ∙ flow + free. */
export interface Link {
  slope: number;
  free: number;
}

/**
 * The four-node network of Braess (1968): Start, two junctions A and B, End.
 *
 *        A
 *      /   \
 *  Start    End      plus, optionally, the shortcut A → B
 *      \   /
 *        B
 */
export interface Network {
  startA: Link;
  aEnd: Link;
  startB: Link;
  bEnd: Link;
  shortcut: Link;
  /** False for the network before the shortcut is built. */
  hasShortcut: boolean;
  /** Charged on the shortcut, in minutes of driving a driver would give up to avoid it. */
  toll: number;
}

export const LINKS = ['startA', 'aEnd', 'startB', 'bEnd', 'shortcut'] as const;
export type LinkName = (typeof LINKS)[number];

/** Routes: 0 = Start–A–End, 1 = Start–B–End, 2 = Start–A–B–End over the shortcut. */
export const ROUTES: readonly (readonly LinkName[])[] = [
  ['startA', 'aEnd'],
  ['startB', 'bEnd'],
  ['startA', 'shortcut', 'bEnd'],
];
export const ROUTE_COUNT = 3;
export const VIA_A = 0;
export const VIA_B = 1;
export const VIA_SHORTCUT = 2;

export type Triple = [number, number, number];
export type LinkValues = Record<LinkName, number>;

export interface SymmetricRoads {
  /** Congestible links (Start–A and B–End). */
  narrowSlope: number;
  narrowFree: number;
  /** Wide links (A–End and Start–B). */
  wideSlope: number;
  wideFree: number;
  shortcutSlope: number;
  shortcutFree: number;
}

/** The numbers used in most textbook statements of the paradox. */
export const TEXTBOOK: SymmetricRoads = {
  narrowSlope: 0.01,
  narrowFree: 0,
  wideSlope: 0,
  wideFree: 45,
  shortcutSlope: 0,
  shortcutFree: 0,
};
export const TEXTBOOK_DEMAND = 4000;

export function buildNetwork(roads: SymmetricRoads, hasShortcut: boolean, toll = 0): Network {
  const narrow = { slope: roads.narrowSlope, free: roads.narrowFree };
  const wide = { slope: roads.wideSlope, free: roads.wideFree };
  return {
    startA: { ...narrow },
    aEnd: { ...wide },
    startB: { ...wide },
    bEnd: { ...narrow },
    shortcut: { slope: roads.shortcutSlope, free: roads.shortcutFree },
    hasShortcut,
    toll: hasShortcut ? toll : 0,
  };
}

export function routeAllowed(net: Network, route: number): boolean {
  return route !== VIA_SHORTCUT || net.hasShortcut;
}

export function linkFlows(routeFlows: ArrayLike<number>): LinkValues {
  return {
    startA: routeFlows[VIA_A] + routeFlows[VIA_SHORTCUT],
    aEnd: routeFlows[VIA_A],
    startB: routeFlows[VIA_B],
    bEnd: routeFlows[VIA_B] + routeFlows[VIA_SHORTCUT],
    shortcut: routeFlows[VIA_SHORTCUT],
  };
}

export function linkTimes(net: Network, flows: LinkValues): LinkValues {
  const out = {} as LinkValues;
  for (const name of LINKS) out[name] = net[name].slope * flows[name] + net[name].free;
  return out;
}

/** Minutes on each route at the given route flows. The toll is not part of travel time. */
export function routeTimes(net: Network, routeFlows: ArrayLike<number>): Triple {
  const t = linkTimes(net, linkFlows(routeFlows));
  return [t.startA + t.aEnd, t.startB + t.bEnd, t.startA + t.shortcut + t.bEnd];
}

/**
 * What one more driver on a route adds to everybody else's journey, in minutes summed over
 * all drivers: flow ∙ slope on each link of the route.
 */
export function routeExternalities(net: Network, routeFlows: ArrayLike<number>): Triple {
  const f = linkFlows(routeFlows);
  const e = {} as LinkValues;
  for (const name of LINKS) e[name] = net[name].slope * f[name];
  return [e.startA + e.aEnd, e.startB + e.bEnd, e.startA + e.shortcut + e.bEnd];
}

/** Total minutes driven by everyone. */
export function totalTime(net: Network, routeFlows: ArrayLike<number>): number {
  const t = routeTimes(net, routeFlows);
  return t[0] * routeFlows[0] + t[1] * routeFlows[1] + t[2] * routeFlows[2];
}

export function meanTime(net: Network, routeFlows: ArrayLike<number>): number {
  const n = routeFlows[0] + routeFlows[1] + routeFlows[2];
  return n > 0 ? totalTime(net, routeFlows) / n : 0;
}
