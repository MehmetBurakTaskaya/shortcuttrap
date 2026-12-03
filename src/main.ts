import './styles.css';
import {
  ROUTE_COUNT,
  createRng,
  createRun,
  paradoxRange,
  priceOfAnarchy,
  routeAllowed,
  stepDay,
  switchOne,
  systemOptimum,
  userEquilibrium,
  type SimulatedPoint,
} from './sim';
import { buildControls } from './ui/controls';
import { int, mins, plain, signedMins } from './ui/format';
import { LaneView, carCount, type LaneData, type SharedScale } from './ui/laneview';
import {
  DEFAULT_STATE,
  LANE_KINDS,
  LIMITS,
  RATES,
  applyPreset,
  behaviourOf,
  cloneState,
  decodeState,
  encodeState,
  networkOf,
  optimalToll,
  roadsOf,
  sliderToll,
  type AppState,
} from './ui/state';
import { SweepView, type SweepData } from './ui/sweepview';
import { initTheme, readPalette } from './ui/theme';
import type { SweepJob, SweepMessage } from './worker/sweep.worker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const ROUTE_NAMES = ['Start–A–End', 'Start–B–End', 'Start–A–B–End'];
/** Days the sweep lets the traffic settle for, and how many volumes it tries. */
const SWEEP_DAYS = 300;
const SWEEP_POINTS = 24;

let state: AppState = decodeState(window.location.search);
let palette = readPalette();
let lanes: LaneData[] = [];
let scale: SharedScale = { low: 0, high: 1, delay: 1 };
/** Simulation time in days; the lanes show its whole part. */
let clock = 0;
let shownDay = -1;
let playing = false;
let needsReset = true;
let dirty = true;
let lastFrame = 0;

const playButton = $<HTMLButtonElement>('play');
const finishButton = $<HTMLButtonElement>('finish');
const seedInput = $<HTMLInputElement>('seed');
const rateOutput = $('rate');
const clockLine = $('clock');
const tollSlider = $<HTMLInputElement>('toll-slider');
const tollOutput = $('toll-output');
const sweepStatus = $('sweep-status');
const sweepSummary = $('sweep-summary');

const laneViews = LANE_KINDS.map((_, i) => new LaneView(i));
$('lanes').append(...laneViews.map((view) => view.root));

const sweepView = new SweepView(
  $<HTMLCanvasElement>('sweep-demand'),
  $<HTMLCanvasElement>('sweep-toll'),
  $('sweep-readout'),
  () => sweepView.draw(palette),
);

const controls = buildControls($<HTMLFormElement>('settings'), () => state, changed);

function day(): number {
  return Math.min(state.days, Math.floor(clock));
}

/**
 * Simulates the whole run for all three networks. It takes a few milliseconds, and knowing
 * the full history up front gives the charts a fixed scale and makes skipping free.
 */
function reset(): void {
  state.openDay = Math.min(state.openDay, state.days);
  const behaviour = behaviourOf(state);
  const cars = Math.min(state.drivers, carCount(state.drivers));
  lanes = LANE_KINDS.map((kind) => {
    const net = networkOf(state, kind);
    const run = createRun({
      net,
      drivers: state.drivers,
      openDay: state.openDay,
      behaviour,
      seed: state.seed,
    });
    const sample = [run.routes.slice(0, cars)];
    while (run.day < state.days) {
      stepDay(run);
      sample.push(run.routes.slice(0, cars));
    }
    return {
      kind,
      net,
      drivers: state.drivers,
      days: state.days,
      openDay: state.openDay,
      history: run.history,
      sample,
      equilibrium: userEquilibrium(net, state.drivers),
      optimum: systemOptimum(net, state.drivers),
      anarchy: priceOfAnarchy(net, state.drivers),
    };
  });

  let low = Infinity;
  let high = -Infinity;
  for (const lane of lanes) {
    low = Math.min(low, lane.equilibrium.mean, lane.optimum.mean);
    high = Math.max(high, lane.equilibrium.mean);
    for (const record of lane.history) {
      low = Math.min(low, record.mean);
      high = Math.max(high, record.mean);
    }
  }
  const pad = Math.max(1.5, (high - low) * 0.14);
  const roads = roadsOf(state);
  scale = {
    low: low - pad,
    high: high + pad,
    delay: Math.max(1, roads.narrowSlope * state.drivers),
  };

  // Where the cars start is decoration, drawn from a stream of its own and the same in
  // every lane, so the three pictures begin alike.
  lanes.forEach((lane, i) => {
    const scatter = createRng(state.seed, 99);
    laneViews[i].setData(lane, () => scatter.next());
  });

  if (reducedMotion.matches) {
    // Nothing plays by itself: the page opens on the finished run.
    playing = false;
    clock = state.days;
  } else {
    playing = true;
    clock = 0;
  }
  shownDay = -1;
  needsReset = false;
  dirty = true;
}

function changed(): void {
  needsReset = true;
  syncChrome();
  scheduleUrl();
  scheduleSweep();
}

let urlTimer = 0;
function scheduleUrl(): void {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => {
    const query = encodeState(state);
    const fresh = query === encodeState(DEFAULT_STATE);
    history.replaceState(null, '', fresh ? window.location.pathname : `?${query}`);
  }, 200);
}

function syncChrome(): void {
  const done = clock >= state.days;
  playButton.textContent = done ? 'Replay' : playing ? 'Pause' : 'Play';
  finishButton.disabled = done;
  rateOutput.textContent = `${state.rate}/s`;
  $<HTMLButtonElement>('slower').disabled = state.rate === RATES[0];
  $<HTMLButtonElement>('faster').disabled = state.rate === RATES[RATES.length - 1];
  if (document.activeElement !== seedInput) seedInput.value = String(state.seed);
  tollSlider.value = String(state.toll);
  tollOutput.textContent = state.toll === 0 ? 'none' : `${plain(state.toll)} min`;
  $('sweep-days').textContent = int(SWEEP_DAYS);
}

function updateVerdict(d: number): void {
  const [without, free, tolled] = lanes.map((lane) => lane.history[d].mean);
  const [eqWithout, eqFree] = lanes.map((lane) => lane.equilibrium.mean);
  const optimum = lanes[1].optimum.mean;
  const shortcutNote =
    state.openDay > 0 && state.openDay <= state.days
      ? ` ∙ the shortcut ${d < state.openDay ? 'opens' : 'opened'} on day ${int(state.openDay)}`
      : '';
  clockLine.innerHTML = `Day <b>${int(d)}</b> of ${int(state.days)} ∙ ${int(state.drivers)} drivers${shortcutNote}`;

  const line = $('verdict-line');
  const sentences: string[] = [];
  if (d < state.openDay) {
    line.textContent = `Day ${int(d)}: the shortcut is not open yet, and a trip takes ${mins(without)} minutes on all three networks.`;
    sentences.push(
      `Same roads, same ${int(state.drivers)} drivers, same seed. Theory puts the equilibrium at ${mins(eqWithout)} minutes.`,
    );
  } else {
    const gap = free - without;
    if (gap > 0.25) {
      line.textContent = `Day ${int(d)}: the free shortcut costs every driver ${mins(gap)} minutes. A trip takes ${mins(free)} with it and ${mins(without)} without.`;
    } else if (gap < -0.25) {
      line.textContent = `Day ${int(d)}: the free shortcut saves ${mins(-gap)} minutes. A trip takes ${mins(free)} with it and ${mins(without)} without.`;
    } else {
      line.textContent = `Day ${int(d)}: the free shortcut makes no difference. A trip takes ${mins(free)} minutes with it and ${mins(without)} without.`;
    }
    sentences.push(
      `Theory puts the equilibrium at ${mins(eqWithout)} minutes without the shortcut and ${mins(eqFree)} with it; the best any split of the drivers could do is ${mins(optimum)}.`,
    );
    if (state.toll > 0) {
      const against = tolled - Math.min(free, without);
      sentences.push(
        `With a toll that a driver weighs as ${plain(state.toll)} minutes of driving — a price, not ` +
          `time spent on the road — the trip takes ${mins(tolled)}` +
          (against < -0.25
            ? ', better than either.'
            : against > 0.25
              ? `, ${mins(against)} more than the better of the two.`
              : ', the same as the better of the two.'),
      );
    }
  }
  if (state.rule === 'best' && state.reconsider >= 50) {
    sentences.push(
      'Most drivers react to yesterday at the same moment, so the crowd keeps arriving where the road was empty the day before.',
    );
  }
  const record = lanes[1].history[d];
  if (state.coordinated > 0 && state.coordinated < 100 && Number.isFinite(record.selfishMean)) {
    sentences.push(
      `On the free shortcut network the ${int(state.coordinated)}% coordinated drivers take ${mins(record.coordinatedMean)} minutes and the selfish ones ${mins(record.selfishMean)}.`,
    );
  }
  $('verdict-detail').textContent = sentences.join(' ');
}

/** The probe: one driver on the busiest route of the free-shortcut network moves alone. */
function updateProbe(d: number): void {
  const lane = lanes[1];
  const lead = $('probe-lead');
  const bars = $('probe-bars');
  const note = $('probe-note');
  if (d < state.openDay) {
    lead.textContent = 'The shortcut is not open yet. Come back once the drivers have found it.';
    bars.replaceChildren();
    note.textContent = '';
    return;
  }
  const flows = lane.history[d].flows;
  let from = 0;
  for (let r = 1; r < ROUTE_COUNT; r++) if (flows[r] > flows[from]) from = r;
  const options = [0, 1, 2]
    .filter((r) => r !== from && routeAllowed(lane.net, r))
    .map((to) => ({ to, ...switchOne(lane.net, flows, from, to) }));
  const stay = options[0].stay;
  const longest = Math.max(stay, ...options.map((o) => o.switched));

  lead.textContent =
    `Free shortcut, day ${int(d)}. Most drivers (${int(flows[from])}) are on ${ROUTE_NAMES[from]}. ` +
    'Take one of them and move only that driver:';
  const row = (label: string, value: number, extra: string, kind: string) => {
    const wrap = document.createElement('div');
    wrap.className = 'probe-row';
    const name = document.createElement('span');
    name.className = 'probe-label';
    name.textContent = label;
    const track = document.createElement('span');
    track.className = 'probe-track';
    const bar = document.createElement('span');
    bar.className = `probe-bar ${kind}`;
    bar.style.width = `${(100 * value) / longest}%`;
    track.append(bar);
    const amount = document.createElement('span');
    amount.className = 'probe-value';
    amount.innerHTML = `<b>${mins(value)}</b> min${extra ? ` <small>${extra}</small>` : ''}`;
    wrap.append(name, track, amount);
    return wrap;
  };
  bars.replaceChildren(
    row(`stays on ${ROUTE_NAMES[from]}`, stay, '', 'is-stay'),
    ...options.map((o) =>
      row(
        `switches to ${ROUTE_NAMES[o.to]}`,
        o.switched,
        signedMins(o.switched - stay),
        o.switched < stay - 0.05 ? 'is-better' : 'is-worse',
      ),
    ),
  );

  const best = options.reduce((a, b) => (b.switched < a.switched ? b : a));
  const gain = stay - best.switched;
  const without = lanes[0].equilibrium.mean;
  const parts: string[] = [];
  if (gain > 0.05) {
    parts.push(
      `Switching to ${ROUTE_NAMES[best.to]} would save this driver ${mins(gain)} minutes, so the traffic has not settled: tomorrow some drivers will make that move.`,
    );
  } else {
    parts.push(
      `Moving alone would cost this driver ${mins(-gain)} minutes at best, so nobody moves. ` +
        (best.others < -0.05
          ? `The others would gain ${mins(-best.others)} minutes between them, which is no reason for the one who pays.`
          : ''),
    );
    if (stay > without + 0.25) {
      parts.push(
        `If all ${int(state.drivers)} agreed to ignore the shortcut, every trip would take ${mins(without)} minutes instead of ${mins(stay)}. Nothing holds such an agreement together: the first driver to break it would get there in ${mins(switchOne(lane.net, lanes[0].equilibrium.flows, 0, 2).switched)}.`,
      );
    }
  }
  note.textContent = parts.join(' ');
}

function draw(dt: number): void {
  const d = day();
  const moving = dt > 0;
  if (d !== shownDay || dirty) {
    laneViews.forEach((view) => {
      view.updateText(d);
      view.drawChart(d, palette, scale);
    });
    updateVerdict(d);
    updateProbe(d);
    shownDay = d;
  }
  if (moving || dirty) {
    laneViews.forEach((view) => view.drawNetwork(d, dt, palette, scale));
  }
  dirty = false;
}

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (needsReset) {
    reset();
    syncChrome();
  }
  if (playing && clock < state.days) {
    clock = Math.min(state.days, clock + dt * state.rate);
    if (clock >= state.days) syncChrome();
  }
  // The cars keep driving after the last day, until the run is paused.
  draw(playing ? dt : 0);
  requestAnimationFrame(frame);
}

// Volume sweep

let worker: Worker | null = null;
let sweepId = 0;
let sweepSeen = false;
let sweepTimer = 0;
let sweepData: SweepData | null = null;

function sweepMaxDemand(): number {
  const range = paradoxRange(roadsOf(state), 60000);
  const wanted = range ? Math.ceil((range.to * 1.2) / 1000) * 1000 : 0;
  return Math.min(40000, Math.max(LIMITS.drivers[1], wanted));
}

function startSweep(): void {
  worker?.terminate();
  worker = new Worker(new URL('./worker/sweep.worker.ts', import.meta.url), { type: 'module' });
  const id = ++sweepId;
  const maxDemand = sweepMaxDemand();
  const simulate: number[] = [];
  for (let i = 1; i <= SWEEP_POINTS; i++) simulate.push(Math.round((maxDemand * i) / SWEEP_POINTS));
  const job: SweepJob = {
    id,
    roads: roadsOf(state),
    toll: state.toll,
    behaviour: behaviourOf(state),
    demand: state.drivers,
    maxDemand,
    maxToll: LIMITS.toll[1],
    simulate,
    days: SWEEP_DAYS,
    seed: state.seed,
  };
  const simulated: SimulatedPoint[] = [];
  sweepStatus.textContent = 'Working out the equilibria…';
  worker.onmessage = (event: MessageEvent<SweepMessage>) => {
    const message = event.data;
    if (message.id !== sweepId) return;
    if (message.kind === 'theory') {
      sweepData = {
        curve: message.curve,
        range: message.range,
        tolls: message.tolls,
        best: message.best,
        simulated,
        maxDemand,
        demand: job.demand,
        toll: job.toll,
      };
      sweepSummary.textContent = describeSweep(sweepData);
    } else {
      simulated.push(message.point);
      sweepStatus.textContent =
        message.done < message.total
          ? `Simulating ${int(SWEEP_DAYS)} days at ${int(message.done)} of ${int(message.total)} traffic volumes…`
          : `${int(message.total)} traffic volumes simulated for ${int(SWEEP_DAYS)} days each, seed ${state.seed}.`;
    }
    sweepView.setData(sweepData);
    sweepView.draw(palette);
  };
  worker.postMessage(job);
}

function scheduleSweep(): void {
  if (!sweepSeen) return;
  window.clearTimeout(sweepTimer);
  sweepTimer = window.setTimeout(startSweep, 350);
}

function describeSweep(data: SweepData): string {
  const parts: string[] = [];
  const n = data.demand;
  if (!data.range) {
    parts.push(
      `With these roads the free shortcut never makes the equilibrium worse, at any volume up to ${int(data.maxDemand)} drivers.`,
    );
  } else {
    const { from, to } = data.range;
    const where =
      n <= from
        ? 'below that range, where the shortcut helps or changes nothing'
        : n >= to
          ? 'above it, where the shortcut is too crowded at both ends to be worth taking'
          : 'inside it';
    parts.push(
      `With these roads the free shortcut makes every trip longer between ${int(from)} and ${int(to)} drivers. At ${int(n)} you are ${where}.`,
    );
    let worst = data.curve[0];
    for (const p of data.curve) if (p.free - p.without > worst.free - worst.without) worst = p;
    parts.push(
      `The damage is greatest near ${int(worst.demand)} drivers: ${mins(worst.free - worst.without)} minutes per trip.`,
    );
  }
  let anarchy = data.curve[0];
  for (const p of data.curve) if (p.anarchy > anarchy.anarchy) anarchy = p;
  parts.push(
    `The price of anarchy peaks at ${anarchy.anarchy.toFixed(3)} near ${int(anarchy.demand)} drivers; for linear delays it can never exceed 4/3 ≈ 1.333.`,
  );
  const best = data.best;
  if (best.toll === 0) {
    parts.push(`At ${int(n)} drivers no toll improves on the free shortcut.`);
  } else {
    const users = userEquilibrium({ ...networkOf(state, 'free'), toll: best.toll }, n).flows[2];
    parts.push(
      `At ${int(n)} drivers a toll worth ${plain(best.toll, 1)} minutes gives the lowest travel time, ${mins(best.mean)} minutes, ` +
        (best.reachesOptimum
          ? 'which is the system optimum'
          : `against ${mins(best.optimum)} at the system optimum`) +
        `; ${users < 0.5 ? 'nobody pays it, because it prices the shortcut out of use' : `${plain((100 * users) / n, 1)}% of the drivers pay it`}.`,
    );
  }
  return parts.join(' ');
}

new IntersectionObserver(
  (entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    sweepSeen = true;
    startSweep();
  },
  { rootMargin: '200px' },
).observe($('sweep'));

// Controls

function togglePlay(): void {
  if (clock >= state.days) {
    clock = 0;
    playing = true;
  } else {
    playing = !playing;
  }
  dirty = true;
  syncChrome();
}

function restart(): void {
  clock = 0;
  playing = !reducedMotion.matches;
  if (reducedMotion.matches) clock = state.days;
  dirty = true;
  syncChrome();
}

function stepOne(): void {
  playing = false;
  clock = Math.min(state.days, Math.floor(clock) + 1);
  dirty = true;
  syncChrome();
}

function finish(): void {
  clock = state.days;
  dirty = true;
  syncChrome();
}

function setRate(direction: number): void {
  const index = RATES.indexOf(state.rate as (typeof RATES)[number]);
  state.rate = RATES[Math.max(0, Math.min(RATES.length - 1, index + direction))];
  syncChrome();
  scheduleUrl();
}

function newSeed(): void {
  state.seed = Math.floor(Math.random() * 1000000);
  changed();
}

function useBestToll(): void {
  state.toll = sliderToll(optimalToll(state).toll);
  controls.sync();
  changed();
}

function replaceState(next: AppState): void {
  state = next;
  controls.sync();
  changed();
}

playButton.addEventListener('click', togglePlay);
$('restart').addEventListener('click', restart);
finishButton.addEventListener('click', finish);
$('slower').addEventListener('click', () => setRate(-1));
$('faster').addEventListener('click', () => setRate(1));
$('reseed').addEventListener('click', newSeed);
$('sweep-run').addEventListener('click', startSweep);
$('toll-best').addEventListener('click', useBestToll);

seedInput.addEventListener('change', () => {
  const value = Number(seedInput.value);
  if (Number.isFinite(value)) {
    state.seed = Math.max(LIMITS.seed[0], Math.min(LIMITS.seed[1], Math.round(value)));
    changed();
  }
});

tollSlider.addEventListener('input', () => {
  state.toll = Number(tollSlider.value);
  controls.sync();
  changed();
});

document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => replaceState(applyPreset(button.dataset.preset!)));
});

$('reset').addEventListener('click', () => replaceState(cloneState(DEFAULT_STATE)));

const copyButton = $<HTMLButtonElement>('copy-link');
copyButton.addEventListener('click', async () => {
  const url = `${window.location.origin}${window.location.pathname}?${encodeState(state)}`;
  let copied = false;
  try {
    await navigator.clipboard.writeText(url);
    copied = true;
  } catch {
    // Clipboard access can be refused; the address bar already holds the same link.
    history.replaceState(null, '', url);
  }
  copyButton.textContent = copied ? 'Link copied' : 'Link is in the address bar';
  window.setTimeout(() => (copyButton.textContent = 'Copy link to this setup'), 1800);
});

const dialog = $<HTMLDialogElement>('shortcuts');
$('shortcuts-open').addEventListener('click', () => dialog.showModal());

const themeLabel = $('theme-label');
const toggleTheme = initTheme(() => {
  palette = readPalette();
  themeLabel.textContent = document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  dirty = true;
  sweepView.draw(palette);
});
$('theme-toggle').addEventListener('click', toggleTheme);

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement;
  const typing =
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && target.type !== 'range');
  if (typing || dialog.open) return;
  const key = event.key.toLowerCase();
  // Space on a focused button already presses it.
  if (key === ' ' && target instanceof HTMLButtonElement) return;
  const actions: Record<string, () => void> = {
    ' ': togglePlay,
    '.': stepOne,
    '[': () => setRate(-1),
    ']': () => setRate(1),
    r: restart,
    s: finish,
    n: newSeed,
    o: useBestToll,
    m: startSweep,
    t: toggleTheme,
    '?': () => dialog.showModal(),
  };
  const action = actions[key];
  if (!action) return;
  event.preventDefault();
  action();
});

// The settings fold away on a phone and stay open beside the lanes on a wide screen.
const settingsDetails = $<HTMLDetailsElement>('settings-details');
const wide = window.matchMedia('(min-width: 62rem)');
const placeSettings = () => (settingsDetails.open = wide.matches);
placeSettings();
wide.addEventListener('change', placeSettings);

new ResizeObserver(() => {
  dirty = true;
  sweepView.draw(palette);
}).observe($('lanes'));

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) playing = false;
  syncChrome();
});

document.fonts?.ready.then(() => {
  dirty = true;
  sweepView.draw(palette);
});

syncChrome();
requestAnimationFrame((now) => {
  lastFrame = now;
  frame(now);
});
