import { describe, expect, it } from 'vitest';
import {
  TEXTBOOK,
  TEXTBOOK_DEMAND,
  VIA_A,
  VIA_SHORTCUT,
  bestToll,
  buildNetwork,
  createRng,
  paradoxRange,
  priceOfAnarchy,
  routeAllowed,
  shortcutPenalty,
  switchOne,
  systemOptimum,
  textbookParadoxRange,
  totalTime,
  userEquilibrium,
  type Network,
  type Triple,
} from '../src/sim';

const closed = buildNetwork(TEXTBOOK, false);
const open = buildNetwork(TEXTBOOK, true);

/** A network with arbitrary non-negative linear delays on all five links. */
function randomNetwork(rng: { next(): number }, hasShortcut = true): Network {
  const link = () => ({
    slope: rng.next() < 0.25 ? 0 : rng.next() * 0.03,
    free: rng.next() < 0.25 ? 0 : rng.next() * 60,
  });
  return {
    startA: link(),
    aEnd: link(),
    startB: link(),
    bEnd: link(),
    shortcut: link(),
    hasShortcut,
    toll: 0,
  };
}

describe('the textbook example', () => {
  it('takes 65 minutes without the shortcut, split evenly', () => {
    const eq = userEquilibrium(closed, TEXTBOOK_DEMAND);
    expect(eq.flows[0]).toBeCloseTo(2000, 6);
    expect(eq.flows[1]).toBeCloseTo(2000, 6);
    expect(eq.flows[2]).toBe(0);
    expect(eq.mean).toBeCloseTo(65, 9);
  });

  it('takes 80 minutes with the shortcut, which everybody uses', () => {
    const eq = userEquilibrium(open, TEXTBOOK_DEMAND);
    expect(eq.flows[VIA_SHORTCUT]).toBeCloseTo(4000, 6);
    expect(eq.mean).toBeCloseTo(80, 9);
    expect(eq.times[VIA_A]).toBeCloseTo(85, 9);
  });

  it('gives a lone driver who goes back 85 minutes instead of 80', () => {
    const eq = userEquilibrium(open, TEXTBOOK_DEMAND);
    const move = switchOne(open, eq.flows, VIA_SHORTCUT, VIA_A);
    expect(move.stay).toBeCloseTo(80, 9);
    expect(move.switched).toBeCloseTo(85, 9);
    // The 3,999 who stay each save a hundredth of a minute on B–End.
    expect(move.others).toBeCloseTo(-39.99, 6);
  });

  it('has an optimum that still sends 500 drivers over the shortcut', () => {
    const best = systemOptimum(open, TEXTBOOK_DEMAND);
    expect(best.flows[VIA_SHORTCUT]).toBeCloseTo(500, 5);
    expect(best.mean).toBeCloseTo(64.6875, 8);
    expect(priceOfAnarchy(open, TEXTBOOK_DEMAND)).toBeCloseTo(80 / 64.6875, 8);
  });
});

describe('equilibrium conditions', () => {
  it('hold on random networks: used routes are equal, unused ones no faster', () => {
    const rng = createRng(7);
    for (let i = 0; i < 2000; i++) {
      const net = randomNetwork(rng, rng.next() < 0.8);
      net.toll = net.hasShortcut && rng.next() < 0.5 ? rng.next() * 30 : 0;
      const demand = 1 + rng.next() * 9000;
      const eq = userEquilibrium(net, demand);
      const cost = eq.times.map((t, r) => t + (r === VIA_SHORTCUT ? net.toll : 0));
      const used = [0, 1, 2].filter((r) => eq.flows[r] > 1e-6);
      const least = Math.min(...used.map((r) => cost[r]));
      expect(eq.flows[0] + eq.flows[1] + eq.flows[2]).toBeCloseTo(demand, 6);
      for (const r of [0, 1, 2]) {
        expect(eq.flows[r]).toBeGreaterThanOrEqual(0);
        if (!routeAllowed(net, r)) expect(eq.flows[r]).toBe(0);
        else if (used.includes(r)) expect(cost[r]).toBeCloseTo(least, 4);
        else expect(cost[r]).toBeGreaterThanOrEqual(least - 1e-4);
      }
    }
  });

  it('give an optimum that no other split beats', () => {
    const rng = createRng(11);
    for (let i = 0; i < 300; i++) {
      const net = randomNetwork(rng);
      const demand = 1 + rng.next() * 9000;
      const best = systemOptimum(net, demand).total;
      for (let k = 0; k < 40; k++) {
        const a = rng.next();
        const b = rng.next();
        const split: Triple = [
          demand * Math.min(a, b),
          demand * Math.abs(a - b),
          demand * (1 - Math.max(a, b)),
        ];
        expect(totalTime(net, split)).toBeGreaterThanOrEqual(best - 1e-6 * best);
      }
    }
  });
});

describe('the price of anarchy', () => {
  it('is at least 1 and never above 4/3 for linear delays', () => {
    const rng = createRng(13);
    let worst = 1;
    for (let i = 0; i < 5000; i++) {
      const net = randomNetwork(rng, rng.next() < 0.9);
      const demand = 1 + rng.next() * 12000;
      const ue = userEquilibrium(net, demand).total;
      const so = systemOptimum(net, demand).total;
      expect(so).toBeLessThanOrEqual(ue * (1 + 1e-9));
      if (so > 0) {
        expect(ue / so).toBeLessThanOrEqual(4 / 3 + 1e-9);
        worst = Math.max(worst, ue / so);
      }
    }
    expect(worst).toBeGreaterThan(1.2);
  });

  it('reaches 4/3 exactly at 4,500 drivers on the textbook roads', () => {
    expect(priceOfAnarchy(open, 4500)).toBeCloseTo(4 / 3, 9);
    let worst = 0;
    for (let n = 100; n <= 12000; n += 50) worst = Math.max(worst, priceOfAnarchy(open, n));
    expect(worst).toBeCloseTo(4 / 3, 9);
  });
});

describe('the range of demand in which the shortcut hurts', () => {
  it('is 3,000 to 9,000 drivers on the textbook roads', () => {
    const range = paradoxRange(TEXTBOOK, 12000)!;
    expect(range.from).toBeCloseTo(3000, 1);
    expect(range.to).toBeCloseTo(9000, 1);
    expect(textbookParadoxRange(TEXTBOOK)).toEqual({ from: 3000, to: 9000 });
  });

  it('has the shortcut helping below it and standing empty above it', () => {
    expect(shortcutPenalty(TEXTBOOK, 2000)).toBeCloseTo(-15, 9);
    expect(shortcutPenalty(TEXTBOOK, 2900)).toBeLessThan(0);
    expect(shortcutPenalty(TEXTBOOK, 3100)).toBeGreaterThan(0);
    expect(shortcutPenalty(TEXTBOOK, 8900)).toBeGreaterThan(0);
    expect(shortcutPenalty(TEXTBOOK, 9100)).toBeCloseTo(0, 9);
    expect(userEquilibrium(open, 9100).flows[VIA_SHORTCUT]).toBeCloseTo(0, 6);
  });

  it('matches the closed form for other symmetric roads', () => {
    const rng = createRng(17);
    for (let i = 0; i < 40; i++) {
      const roads = {
        ...TEXTBOOK,
        narrowSlope: 0.004 + rng.next() * 0.02,
        narrowFree: rng.next() * 10,
        wideFree: 30 + rng.next() * 40,
        shortcutFree: rng.next() * 10,
      };
      const exact = textbookParadoxRange(roads)!;
      const found = paradoxRange(roads, exact.to * 1.25)!;
      expect(found.from / exact.from).toBeCloseTo(1, 4);
      expect(found.to / exact.to).toBeCloseTo(1, 4);
    }
  });

  it('is empty when the shortcut is too slow to tempt anyone', () => {
    expect(paradoxRange({ ...TEXTBOOK, shortcutFree: 45 }, 12000)).toBeNull();
  });
});

describe('the toll', () => {
  it('that restores the optimum on the textbook roads is 22.5 minutes', () => {
    const result = bestToll(open, TEXTBOOK_DEMAND);
    expect(result.toll).toBeCloseTo(22.5, 4);
    expect(result.mean).toBeCloseTo(64.6875, 6);
    expect(result.reachesOptimum).toBe(true);
    const eq = userEquilibrium({ ...open, toll: result.toll }, TEXTBOOK_DEMAND);
    expect(eq.flows[VIA_SHORTCUT]).toBeCloseTo(500, 1);
  });

  it('is zero where the free shortcut is already optimal', () => {
    expect(bestToll(open, 2000).toll).toBe(0);
    expect(bestToll(open, 10000).toll).toBe(0);
  });

  it('never leaves drivers worse off than a free shortcut or than no shortcut', () => {
    const rng = createRng(19);
    for (let i = 0; i < 200; i++) {
      const net = randomNetwork(rng);
      const demand = 1 + rng.next() * 9000;
      const result = bestToll(net, demand);
      const free = userEquilibrium(net, demand).mean;
      const without = userEquilibrium({ ...net, hasShortcut: false }, demand).mean;
      expect(result.mean).toBeLessThanOrEqual(Math.min(free, without) + 1e-6);
      expect(result.mean).toBeGreaterThanOrEqual(result.optimum - 1e-6);
    }
  });
});
