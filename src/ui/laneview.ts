import {
  LINKS,
  ROUTES,
  linkFlows,
  linkTimes,
  type Assignment,
  type DayRecord,
  type LinkName,
  type Network,
} from '../sim';
import { int, mins, ratio } from './format';
import type { LaneKind } from './state';
import { fitCanvas, ramp, withAlpha, type Palette } from './theme';

export interface LaneData {
  kind: LaneKind;
  net: Network;
  drivers: number;
  days: number;
  openDay: number;
  history: DayRecord[];
  /** Route of each drawn car's driver on each day. */
  sample: Uint8Array[];
  equilibrium: Assignment;
  optimum: Assignment;
  anarchy: number;
}

export interface SharedScale {
  /** Minutes at the bottom and top of every lane's chart. */
  low: number;
  high: number;
  /** Congestion delay, in minutes, that gets the hottest colour. */
  delay: number;
}

interface Car {
  route: number;
  /** Minutes into the trip, on the drawing's clock. */
  progress: number;
  /** Position across the road, −1 to 1. */
  side: number;
}

interface Point {
  x: number;
  y: number;
}

const NET_HEIGHT = 216;
const CHART_HEIGHT = 216;
/** Trip minutes covered per second of animation. */
const CAR_SPEED = 13;
/** A link that takes no time would be skipped in one frame; give every link a visible length. */
const MIN_VISIBLE_MINUTES = 5;

const LINK_ENDS: Record<LinkName, [keyof Nodes, keyof Nodes]> = {
  startA: ['start', 'a'],
  aEnd: ['a', 'end'],
  startB: ['start', 'b'],
  bEnd: ['b', 'end'],
  shortcut: ['a', 'b'],
};

interface Nodes {
  start: Point;
  a: Point;
  b: Point;
  end: Point;
}

const TITLES: Record<LaneKind, string> = {
  without: 'No shortcut',
  free: 'Free shortcut',
  tolled: 'Tolled shortcut',
};

export function carCount(drivers: number): number {
  return Math.max(24, Math.min(150, Math.round(drivers / 50)));
}

export class LaneView {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly result: HTMLElement;
  private readonly theory: HTMLElement;
  private readonly note: HTMLElement;
  private readonly aside: HTMLElement;
  private readonly netCanvas: HTMLCanvasElement;
  private readonly chartCanvas: HTMLCanvasElement;
  private data: LaneData | null = null;
  private cars: Car[] = [];

  constructor(index: number) {
    this.root = document.createElement('article');
    this.root.className = 'lane';
    this.root.innerHTML = `
      <header class="lane-head">
        <h3><span class="lane-index">${index + 1}</span><span class="lane-title"></span></h3>
        <p class="lane-result"></p>
        <p class="lane-theory"></p>
      </header>
      <p class="lane-aside" hidden></p>
      <div class="lane-body">
        <canvas class="lane-net" role="img"></canvas>
        <canvas class="lane-chart" role="img"></canvas>
      </div>
      <p class="lane-note"></p>`;
    this.title = this.root.querySelector('.lane-title')!;
    this.result = this.root.querySelector('.lane-result')!;
    this.theory = this.root.querySelector('.lane-theory')!;
    this.note = this.root.querySelector('.lane-note')!;
    this.aside = this.root.querySelector('.lane-aside')!;
    this.netCanvas = this.root.querySelector('.lane-net')!;
    this.chartCanvas = this.root.querySelector('.lane-chart')!;
  }

  setData(data: LaneData, random: () => number): void {
    this.data = data;
    const { equilibrium, optimum } = data;
    this.title.textContent =
      data.kind === 'tolled'
        ? `Shortcut with a ${mins(data.net.toll)} min toll`
        : TITLES[data.kind];
    const tolled = data.kind === 'tolled' && data.net.toll > 0;
    this.aside.hidden = !tolled;
    this.aside.textContent = tolled
      ? `The toll is a price written in minutes, not extra driving. A driver picks their route as ` +
        `if the shortcut took ${mins(data.net.toll)} minutes longer than it does, so most of them ` +
        `stay off it. The times below are minutes actually spent on the road; the toll is not added to them.`
      : '';
    const same = Math.abs(equilibrium.mean - optimum.mean) < 0.05;
    this.theory.textContent =
      `Theory: equilibrium ${mins(equilibrium.mean)} min ∙ ` +
      (same ? 'which is also the optimum' : `optimum ${mins(optimum.mean)} min`) +
      ` ∙ price of anarchy ${ratio(data.anarchy)}`;

    const count = data.sample[0].length;
    this.cars = [];
    for (let i = 0; i < count; i++) {
      const route = data.sample[0][i];
      const total = this.visibleMinutes(route, 0).reduce((s, v) => s + v, 0);
      this.cars.push({ route, progress: random() * total, side: random() * 2 - 1 });
    }
  }

  /** Text that changes with the day. */
  updateText(day: number): void {
    const data = this.data;
    if (!data) return;
    const record = data.history[day];
    this.result.innerHTML = `<strong>${mins(record.mean)}</strong> min on day ${int(day)}`;
    const f = record.flows;
    const parts = [`${int(f[0])} over A`, `${int(f[1])} over B`];
    if (data.net.hasShortcut) {
      parts.push(
        day < data.openDay
          ? `shortcut opens on day ${int(data.openDay)}`
          : `${int(f[2])} over the shortcut${data.kind === 'tolled' ? ', paying the toll' : ''}`,
      );
    }
    let text = parts.join(' ∙ ');
    if (Number.isFinite(record.coordinatedMean) && Number.isFinite(record.selfishMean)) {
      text += ` ∙ selfish drivers ${mins(record.selfishMean)} min, coordinated ${mins(record.coordinatedMean)} min`;
    }
    this.note.textContent = text;
    this.netCanvas.setAttribute(
      'aria-label',
      `${this.title.textContent}, day ${day}: ${parts.join(', ')}; ${mins(record.mean)} minutes on average.`,
    );
    this.chartCanvas.setAttribute(
      'aria-label',
      `Travel time per day for ${this.title.textContent}: ${mins(record.mean)} minutes on day ${day}, equilibrium ${mins(data.equilibrium.mean)}.`,
    );
  }

  private visibleMinutes(route: number, day: number): number[] {
    const data = this.data!;
    const times = linkTimes(data.net, linkFlows(data.history[day].flows));
    return ROUTES[route].map((link) => Math.max(MIN_VISIBLE_MINUTES, times[link]));
  }

  private nodes(width: number, height: number): Nodes {
    const inset = Math.min(46, width * 0.14);
    return {
      start: { x: inset, y: height / 2 },
      a: { x: width / 2, y: 34 },
      b: { x: width / 2, y: height - 34 },
      end: { x: width - inset, y: height / 2 },
    };
  }

  /** Moves the cars by `dt` seconds and draws the network as it stands on `day`. */
  drawNetwork(day: number, dt: number, palette: Palette, scale: SharedScale): void {
    const data = this.data;
    const width = this.netCanvas.clientWidth;
    if (!data || width === 0) return;
    const height = NET_HEIGHT;
    const ctx = fitCanvas(this.netCanvas, width, height);
    ctx.clearRect(0, 0, width, height);

    const nodes = this.nodes(width, height);
    const record = data.history[day];
    const flows = linkFlows(record.flows);
    const times = linkTimes(data.net, flows);
    const open = data.net.hasShortcut && day >= data.openDay;
    const maxWidth = Math.min(22, width * 0.065);
    const thickness = {} as Record<LinkName, number>;

    ctx.lineCap = 'round';
    ctx.font = `600 11px ${palette.fontSans}`;
    for (const link of LINKS) {
      const [from, to] = LINK_ENDS[link].map((n) => nodes[n]);
      const share = data.drivers > 0 ? flows[link] / data.drivers : 0;
      thickness[link] = 2 + (maxWidth - 2) * share;
      const exists = link !== 'shortcut' || open;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      if (!exists) {
        ctx.setLineDash([2, 6]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = palette.line;
      } else if (flows[link] === 0) {
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = palette.line;
      } else {
        ctx.setLineDash([]);
        ctx.lineWidth = thickness[link];
        const delay = times[link] - data.net[link].free;
        ctx.strokeStyle = ramp(palette.delay, delay / scale.delay);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    this.drawCars(ctx, nodes, thickness, day, dt, palette);

    // Labels: drivers and minutes beside each road.
    const label = (link: LinkName, top: string, bottom: string) => {
      const [from, to] = LINK_ENDS[link].map((n) => nodes[n]);
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      const upper = mid.y < height / 2;
      const left = mid.x < width / 2 - 1;
      let x = mid.x + (left ? -1 : 1) * (maxWidth / 2 + 7);
      let y = mid.y + (upper ? -1 : 1) * 15;
      ctx.textAlign = left ? 'right' : 'left';
      if (link === 'shortcut') {
        x = mid.x + maxWidth / 2 + 8;
        y = mid.y;
        ctx.textAlign = 'left';
      }
      ctx.textBaseline = 'middle';
      ctx.font = `650 12px ${palette.fontSans}`;
      ctx.fillStyle = palette.ink;
      ctx.fillText(top, x, y - 7);
      ctx.font = `500 11px ${palette.fontSans}`;
      ctx.fillStyle = palette.muted;
      ctx.fillText(bottom, x, y + 7);
    };
    for (const link of LINKS) {
      if (link === 'shortcut' && !data.net.hasShortcut) {
        label(link, '', 'not built');
      } else if (link === 'shortcut' && !open) {
        label(link, '', `opens day ${data.openDay}`);
      } else {
        label(link, int(flows[link]), `${mins(times[link])} min`);
      }
    }

    // Junctions on top of the roads.
    const names: Array<[keyof Nodes, string, number]> = [
      ['start', 'Start', -1],
      ['a', 'A', -1],
      ['b', 'B', 1],
      ['end', 'End', -1],
    ];
    for (const [key, name, side] of names) {
      const p = nodes[key];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.ink;
      ctx.stroke();
      ctx.font = `650 12px ${palette.fontSans}`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelY = p.y + side * (key === 'a' || key === 'b' ? 19 : 24);
      // A halo keeps the name legible where a busy road runs behind it.
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = palette.surface;
      ctx.strokeText(name, p.x, labelY);
      ctx.fillText(name, p.x, labelY);
    }
  }

  private drawCars(
    ctx: CanvasRenderingContext2D,
    nodes: Nodes,
    thickness: Record<LinkName, number>,
    day: number,
    dt: number,
    palette: Palette,
  ): void {
    const data = this.data!;
    const routesToday = data.sample[day];
    const minutes = [0, 1, 2].map((route) => this.visibleMinutes(route, day));
    const totals = minutes.map((m) => m.reduce((s, v) => s + v, 0));

    ctx.fillStyle = palette.car;
    ctx.strokeStyle = palette.surface;
    ctx.lineWidth = 1;
    this.cars.forEach((car, i) => {
      car.progress += dt * CAR_SPEED;
      if (car.progress >= totals[car.route]) {
        // Back at the start: today's choice takes effect on this trip.
        car.progress -= totals[car.route];
        car.route = routesToday[i];
        if (car.progress >= totals[car.route]) car.progress = 0;
      }
      let left = car.progress;
      let leg = 0;
      const legs = minutes[car.route];
      while (leg < legs.length - 1 && left >= legs[leg]) {
        left -= legs[leg];
        leg += 1;
      }
      const link = ROUTES[car.route][leg];
      const [from, to] = LINK_ENDS[link].map((n) => nodes[n]);
      const t = Math.min(1, left / legs[leg]);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      const across = car.side * Math.max(0, thickness[link] / 2 - 2.5);
      const x = from.x + dx * t - (dy / length) * across;
      const y = from.y + dy * t + (dx / length) * across;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.beginPath();
      ctx.roundRect(-3.5, -2, 7, 4, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
  }

  drawChart(day: number, palette: Palette, scale: SharedScale): void {
    const data = this.data;
    const width = this.chartCanvas.clientWidth;
    if (!data || width === 0) return;
    const height = CHART_HEIGHT;
    const ctx = fitCanvas(this.chartCanvas, width, height);
    ctx.clearRect(0, 0, width, height);

    const left = 38;
    const right = width - 10;
    const top = 12;
    const bandHeight = 12;
    const bottom = height - 22 - bandHeight - 6;
    const x = (d: number) => left + ((right - left) * d) / data.days;
    const y = (m: number) => bottom - ((bottom - top) * (m - scale.low)) / (scale.high - scale.low);

    // Grid and axis labels.
    ctx.font = `500 11px ${palette.fontSans}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.lineWidth = 1;
    const span = scale.high - scale.low;
    const step = [1, 2, 5, 10, 20, 50].find((s) => span / s <= 5) ?? 100;
    for (let m = Math.ceil(scale.low / step) * step; m <= scale.high; m += step) {
      ctx.strokeStyle = withAlpha(palette.line, 0.7);
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y(m)) + 0.5);
      ctx.lineTo(right, Math.round(y(m)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.fillText(String(m), left - 6, y(m));
    }
    ctx.save();
    ctx.translate(9, (top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.muted;
    ctx.fillText('minutes', 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const dayStep = [10, 20, 25, 50, 100].find((s) => data.days / s <= 6) ?? 100;
    for (let d = 0; d <= data.days; d += dayStep) {
      ctx.fillStyle = palette.muted;
      ctx.fillText(d === 0 ? 'day 0' : String(d), Math.max(x(d), left + 12), height - 14);
    }

    // The day the shortcut opens.
    if (data.net.hasShortcut && data.openDay > 0) {
      ctx.strokeStyle = palette.muted;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x(data.openDay), top);
      ctx.lineTo(x(data.openDay), bottom + bandHeight + 6);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = palette.muted;
      ctx.fillText('opens', x(data.openDay) + 4, top - 2);
    }

    // Theory: equilibrium dashed, optimum dotted.
    const eq = data.equilibrium.mean;
    const opt = data.optimum.mean;
    const same = Math.abs(eq - opt) < 0.05;
    const rule = (value: number, dash: number[], text: string, above: boolean) => {
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'right';
      ctx.textBaseline = above ? 'bottom' : 'top';
      ctx.fillStyle = palette.ink;
      ctx.fillText(text, right, y(value) + (above ? -3 : 4));
    };
    if (same) {
      rule(eq, [6, 4], `equilibrium = optimum ${mins(eq)}`, eq >= (scale.low + scale.high) / 2);
    } else {
      rule(eq, [6, 4], `equilibrium ${mins(eq)}`, eq > opt);
      rule(opt, [1.5, 3], `optimum ${mins(opt)}`, opt > eq);
    }

    // Each route's own time, then the mean over all drivers.
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top - 4, right - left, bottom - top + 8);
    ctx.clip();
    ctx.lineJoin = 'round';
    for (let route = 0; route < 3; route++) {
      if (route === 2 && !data.net.hasShortcut) continue;
      const from = route === 2 ? data.openDay : 0;
      if (from > day) continue;
      ctx.strokeStyle = palette.routes[route];
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let d = from; d <= day; d++) {
        const px = x(d);
        const py = y(data.history[d].times[route]);
        if (d === from) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let d = 0; d <= day; d++) {
      const py = y(data.history[d].mean);
      if (d === 0) ctx.moveTo(x(d), py);
      else ctx.lineTo(x(d), py);
    }
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x(day), y(data.history[day].mean), 4, 0, Math.PI * 2);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.surface;
    ctx.stroke();

    // Who is on which route, day by day.
    const bandTop = bottom + 6;
    const columnWidth = (right - left) / data.days;
    for (let d = 0; d <= day; d++) {
      const flows = data.history[d].flows;
      let offset = 0;
      const x0 = Math.max(left, x(d) - columnWidth / 2);
      const x1 = Math.min(right, x(d) + columnWidth / 2);
      for (const route of [0, 2, 1]) {
        const h = (bandHeight * flows[route]) / data.drivers;
        if (h <= 0) continue;
        ctx.fillStyle = palette.routes[route];
        ctx.fillRect(x0, bandTop + offset, x1 - x0 + 0.5, h);
        offset += h;
      }
    }
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(left + 0.5, bandTop - 0.5, right - left - 1, bandHeight + 1);
  }
}
