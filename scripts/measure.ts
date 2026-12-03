/**
 * Prints the figures quoted in the README.
 * Usage: npm run measure
 */
import {
  TEXTBOOK,
  bestToll,
  buildNetwork,
  createRng,
  paradoxRange,
  priceOfAnarchy,
  runDays,
  shortcutPenalty,
  systemOptimum,
  tailMean,
  tailSwing,
  userEquilibrium,
  type Behaviour,
  type Network,
  type Run,
} from '../src/sim';

const SEED = 1968;
const DAYS = 400;
const TAIL = 50;
const usual: Behaviour = { rule: 'logit', noise: 1, reconsider: 0.08, coordinated: 0 };

const title = (text: string) => console.log(`\n${text}\n${'-'.repeat(text.length)}`);
const f = (x: number, digits = 2) => (Number.isFinite(x) ? x.toFixed(digits) : '–');
const pad = (text: string | number, width: number) => String(text).padStart(width);

function settle(net: Network, drivers: number, behaviour = usual, days = DAYS): Run {
  return runDays({ net, drivers, openDay: 0, behaviour, seed: SEED }, days);
}

title(
  `1. Textbook roads: theory against ${DAYS} simulated days (mean of the last ${TAIL}, seed ${SEED})`,
);
console.log(
  ' drivers | no shortcut: theory  sim | free: theory  sim | optimum | toll 22.5: theory  sim | anarchy',
);
for (const n of [2000, 3000, 4000, 4500, 6000, 8000, 10000]) {
  const closed = buildNetwork(TEXTBOOK, false);
  const open = buildNetwork(TEXTBOOK, true);
  const tolled = buildNetwork(TEXTBOOK, true, 22.5);
  console.log(
    `${pad(n, 8)} |${pad(f(userEquilibrium(closed, n).mean), 20)} ${pad(f(tailMean(settle(closed, n), TAIL)), 5)}` +
      ` |${pad(f(userEquilibrium(open, n).mean), 13)} ${pad(f(tailMean(settle(open, n), TAIL)), 5)}` +
      ` |${pad(f(systemOptimum(open, n).mean), 8)}` +
      ` |${pad(f(userEquilibrium(tolled, n).mean), 18)} ${pad(f(tailMean(settle(tolled, n), TAIL)), 5)}` +
      ` |${pad(f(priceOfAnarchy(open, n), 4), 8)}`,
  );
}

title('2. Where the shortcut hurts');
{
  const range = paradoxRange(TEXTBOOK, 12000)!;
  console.log(`  textbook roads: ${f(range.from, 1)} to ${f(range.to, 1)} drivers`);
  let worst = 0;
  let worstAt = 0;
  let anarchy = 0;
  let anarchyAt = 0;
  for (let n = 100; n <= 12000; n += 10) {
    const penalty = shortcutPenalty(TEXTBOOK, n);
    if (penalty > worst) [worst, worstAt] = [penalty, n];
    const poa = priceOfAnarchy(buildNetwork(TEXTBOOK, true), n);
    if (poa > anarchy) [anarchy, anarchyAt] = [poa, n];
  }
  console.log(`  largest penalty: ${f(worst)} min at ${worstAt} drivers`);
  console.log(
    `  largest price of anarchy: ${f(anarchy, 5)} at ${anarchyAt} drivers (4/3 = ${f(4 / 3, 5)})`,
  );
  for (const shortcutFree of [5, 10, 20]) {
    const r = paradoxRange({ ...TEXTBOOK, shortcutFree }, 12000);
    console.log(
      `  shortcut taking ${shortcutFree} min: ${r ? `${f(r.from, 0)} to ${f(r.to, 0)}` : 'never'}`,
    );
  }
}

title('3. The toll that gives the lowest equilibrium time (textbook roads)');
console.log(
  ' drivers | best toll | time with it | optimum | shortcut users | free shortcut | no shortcut',
);
for (const n of [2000, 3000, 4000, 4500, 6000, 8000, 10000]) {
  const open = buildNetwork(TEXTBOOK, true);
  const best = bestToll(open, n);
  const users = userEquilibrium({ ...open, toll: best.toll }, n).flows[2];
  console.log(
    `${pad(n, 8)} |${pad(f(best.toll), 10)} |${pad(f(best.mean, 3), 13)} |${pad(f(best.optimum, 3), 8)} |${pad(f(users, 0), 15)} |${pad(f(userEquilibrium(open, n).mean), 14)} |${pad(f(userEquilibrium(buildNetwork(TEXTBOOK, false), n).mean), 12)}`,
  );
}

title('4. How the drivers learn (4,000 drivers, free shortcut and no shortcut)');
console.log(' rule   noise  reconsider | no shortcut: mean  swing | free shortcut: mean  swing');
const habits: Array<[Behaviour['rule'], number, number]> = [
  ['logit', 0.5, 0.08],
  ['logit', 1, 0.08],
  ['logit', 2, 0.08],
  ['logit', 5, 0.08],
  ['logit', 1, 0.2],
  ['logit', 1, 0.5],
  ['best', 0, 0.02],
  ['best', 0, 0.08],
  ['best', 0, 0.5],
  ['best', 0, 1],
];
for (const [rule, noise, reconsider] of habits) {
  const behaviour: Behaviour = { rule, noise, reconsider, coordinated: 0 };
  const a = settle(buildNetwork(TEXTBOOK, false), 4000, behaviour);
  const b = settle(buildNetwork(TEXTBOOK, true), 4000, behaviour);
  console.log(
    ` ${rule.padEnd(6)} ${pad(rule === 'best' ? '–' : noise, 5)} ${pad(`${reconsider * 100}%`, 10)} |${pad(f(tailMean(a, TAIL)), 18)} ${pad(f(tailSwing(a, TAIL)), 6)} |${pad(f(tailMean(b, TAIL)), 20)} ${pad(f(tailSwing(b, TAIL)), 6)}`,
  );
}

title('5. Coordinated drivers on the free shortcut (4,000 drivers, usual habits)');
console.log(' share | everyone | selfish | coordinated | on the shortcut');
for (const share of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
  const run = settle(buildNetwork(TEXTBOOK, true), 4000, { ...usual, coordinated: share });
  const tail = run.history.slice(-TAIL);
  const mean = (pick: (d: (typeof tail)[number]) => number) =>
    tail.reduce((s, d) => s + pick(d), 0) / tail.length;
  console.log(
    `${pad(`${share * 100}%`, 6)} |${pad(f(mean((d) => d.mean)), 9)} |${pad(f(mean((d) => d.selfishMean)), 8)} |${pad(f(mean((d) => d.coordinatedMean)), 12)} |${pad(
      f(
        mean((d) => d.flows[2]),
        0,
      ),
      16,
    )}`,
  );
}

title('6. The slide after the shortcut opens on day 15 (default page settings)');
{
  const run = runDays(
    { net: buildNetwork(TEXTBOOK, true), drivers: 4000, openDay: 15, behaviour: usual, seed: SEED },
    100,
  );
  const first = (level: number) => run.history.findIndex((d, i) => i >= 15 && d.mean >= level);
  console.log(
    `  day 14: ${f(run.history[14].mean)} min; day 16: ${f(run.history[16].mean)}; lowest: ${f(Math.min(...run.history.map((d) => d.mean)))}`,
  );
  console.log(`  first day at or above 70: ${first(70)}, 75: ${first(75)}, 79: ${first(79)}`);
  console.log(
    `  day 100: ${f(run.history[100].mean)} min, flows ${run.history[100].flows.join(' / ')}`,
  );
}

title('7. Unequal roads: 20,000 random networks with linear delays');
{
  const rng = createRng(SEED, 7);
  const link = () => ({
    slope: rng.next() < 0.25 ? 0 : rng.next() * 0.03,
    free: rng.next() < 0.25 ? 0 : rng.next() * 60,
  });
  let worst = 0;
  let hurt = 0;
  let tollNeeded = 0;
  let tollReaches = 0;
  const total = 20000;
  for (let i = 0; i < total; i++) {
    const net: Network = {
      startA: link(),
      aEnd: link(),
      startB: link(),
      bEnd: link(),
      shortcut: link(),
      hasShortcut: true,
      toll: 0,
    };
    const n = 1 + rng.next() * 9000;
    const ue = userEquilibrium(net, n);
    const so = systemOptimum(net, n);
    if (so.total > 0) worst = Math.max(worst, ue.total / so.total);
    const closed = userEquilibrium({ ...net, hasShortcut: false }, n);
    if (ue.mean > closed.mean + 1e-6) hurt += 1;
    if (ue.mean > so.mean * (1 + 1e-6)) {
      tollNeeded += 1;
      if (bestToll(net, n).reachesOptimum) tollReaches += 1;
    }
  }
  console.log(`  largest price of anarchy: ${f(worst, 4)}`);
  console.log(`  shortcut makes the equilibrium worse in ${f((100 * hurt) / total, 1)}% of them`);
  console.log(
    `  equilibrium short of the optimum in ${tollNeeded}; a toll on the shortcut alone closes the gap in ${tollReaches} (${f((100 * tollReaches) / tollNeeded, 1)}%)`,
  );
}
