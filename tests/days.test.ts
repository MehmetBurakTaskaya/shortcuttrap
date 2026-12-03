import { describe, expect, it } from 'vitest';
import {
  TEXTBOOK,
  VIA_SHORTCUT,
  buildNetwork,
  createRun,
  runDays,
  stepDay,
  systemOptimum,
  tailMean,
  tailSwing,
  today,
  userEquilibrium,
  type Behaviour,
  type RunSetup,
} from '../src/sim';

const calm: Behaviour = { rule: 'logit', noise: 0.5, reconsider: 0.05, coordinated: 0 };

function setup(
  hasShortcut: boolean,
  behaviour: Behaviour = calm,
  extra: Partial<RunSetup> = {},
): RunSetup {
  return {
    net: buildNetwork(TEXTBOOK, hasShortcut),
    drivers: 4000,
    openDay: 0,
    behaviour,
    seed: 1968,
    ...extra,
  };
}

describe('the day-to-day dynamic', () => {
  it('is reproducible from the seed', () => {
    const a = runDays(setup(true), 60);
    const b = runDays(setup(true), 60);
    expect(a.history.map((d) => d.mean)).toEqual(b.history.map((d) => d.mean));
    const c = runDays(setup(true, calm, { seed: 1969 }), 60);
    expect(c.history.map((d) => d.mean)).not.toEqual(a.history.map((d) => d.mean));
  });

  it('keeps every driver on exactly one route', () => {
    const run = createRun(setup(true));
    for (let d = 0; d < 50; d++) {
      stepDay(run);
      const f = today(run).flows;
      expect(f[0] + f[1] + f[2]).toBe(4000);
    }
  });

  it('starts all three networks from the same drivers and keeps them together until the shortcut opens', () => {
    const openDay = 20;
    const without = runDays(setup(false, calm, { openDay }), 40);
    const withIt = runDays(setup(true, calm, { openDay }), 40);
    for (let d = 0; d < openDay; d++) {
      expect(withIt.history[d].flows).toEqual(without.history[d].flows);
    }
    expect(withIt.history[openDay].flows[VIA_SHORTCUT]).toBeGreaterThan(0);
    expect(without.history[40].flows[VIA_SHORTCUT]).toBe(0);
  });

  it('converges to the analytical equilibrium for small noise, without the shortcut', () => {
    const run = runDays(setup(false), 300);
    const eq = userEquilibrium(buildNetwork(TEXTBOOK, false), 4000);
    expect(tailMean(run, 50)).toBeCloseTo(eq.mean, 1);
    expect(Math.abs(today(run).flows[0] - eq.flows[0])).toBeLessThan(40);
  });

  it('converges to the analytical equilibrium for small noise, with the shortcut', () => {
    const run = runDays(setup(true), 300);
    const eq = userEquilibrium(buildNetwork(TEXTBOOK, true), 4000);
    expect(eq.mean).toBeCloseTo(80, 9);
    expect(Math.abs(tailMean(run, 50) - eq.mean)).toBeLessThan(0.05);
    expect(today(run).flows[VIA_SHORTCUT]).toBeGreaterThan(3990);
  });

  it('converges at other demands and on a partly used shortcut', () => {
    for (const drivers of [2000, 6000, 7500, 10000]) {
      const eq = userEquilibrium(buildNetwork(TEXTBOOK, true), drivers);
      const run = runDays(setup(true, { ...calm, reconsider: 0.02 }, { drivers }), 600);
      expect(Math.abs(tailMean(run, 50) - eq.mean) / eq.mean).toBeLessThan(0.01);
    }
  });

  it('gets closer to the equilibrium as the noise shrinks', () => {
    const gap = (noise: number) =>
      Math.abs(tailMean(runDays(setup(true, { ...calm, noise }), 400), 50) - 80);
    expect(gap(0.5)).toBeLessThan(gap(2));
    expect(gap(2)).toBeLessThan(gap(5));
  });

  it('slides from 65 to 80 minutes once the shortcut opens', () => {
    const run = runDays(setup(true, calm, { openDay: 30 }), 330);
    expect(run.history[29].mean).toBeCloseTo(65, 0);
    expect(tailMean(run, 30)).toBeGreaterThan(79.9);
  });

  it('flips between the two old routes forever when everyone best-responds at once', () => {
    const herd: Behaviour = { rule: 'best', noise: 0, reconsider: 1, coordinated: 0 };
    const run = runDays(setup(false, herd), 100);
    const last = run.history[100].flows;
    const before = run.history[99].flows;
    expect(Math.max(last[0], last[1])).toBe(4000);
    expect(last[0]).toBe(before[1]);
    expect(tailMean(run, 20)).toBeCloseTo(85, 6);
  });

  it('stays close to equilibrium under best response when few drivers reconsider', () => {
    const few: Behaviour = { rule: 'best', noise: 0, reconsider: 0.02, coordinated: 0 };
    const run = runDays(setup(false, few), 300);
    expect(Math.abs(tailMean(run, 50) - 65)).toBeLessThan(0.05);
    expect(tailSwing(run, 50)).toBeLessThan(0.2);
  });

  it('reaches the system optimum when every driver is coordinated', () => {
    const all: Behaviour = { ...calm, coordinated: 1 };
    const run = runDays(setup(true, all), 400);
    const best = systemOptimum(buildNetwork(TEXTBOOK, true), 4000);
    expect(Math.abs(tailMean(run, 50) - best.mean)).toBeLessThan(0.05);
  });

  it('leaves coordinated drivers slower than the selfish ones they make room for', () => {
    const half: Behaviour = { ...calm, coordinated: 0.5 };
    const day = today(runDays(setup(true, half), 400));
    expect(day.coordinatedMean).toBeGreaterThan(day.selfishMean + 5);
    expect(day.mean).toBeLessThan(80);
  });

  it('settles at the optimum under the toll that restores it', () => {
    const tolled = { ...setup(true), net: buildNetwork(TEXTBOOK, true, 22.5) };
    const run = runDays(tolled, 400);
    expect(Math.abs(tailMean(run, 50) - 64.6875)).toBeLessThan(0.05);
  });
});
