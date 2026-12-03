import type { SimulatedPoint, SweepPoint, TollPoint, TollResult } from '../sim';
import { int, mins, plain } from './format';
import { fitCanvas, withAlpha, type Palette } from './theme';

export interface SweepData {
  curve: SweepPoint[];
  range: { from: number; to: number } | null;
  tolls: TollPoint[];
  best: TollResult;
  simulated: SimulatedPoint[];
  maxDemand: number;
  demand: number;
  toll: number;
}

const HEIGHT = 300;

function niceStep(span: number, target: number): number {
  const raw = span / target;
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const lead = raw / power;
  return (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10) * power;
}

export class SweepView {
  private data: SweepData | null = null;
  private hover: number | null = null;

  constructor(
    private readonly demandCanvas: HTMLCanvasElement,
    private readonly tollCanvas: HTMLCanvasElement,
    private readonly readout: HTMLElement,
    private readonly onRedraw: () => void,
  ) {
    const move = (event: PointerEvent) => {
      if (!this.data) return;
      const box = this.demandCanvas.getBoundingClientRect();
      const share = (event.clientX - box.left - 44) / (box.width - 44 - 12);
      this.hover = share >= 0 && share <= 1 ? share * this.data.maxDemand : null;
      this.describe();
      this.onRedraw();
    };
    this.demandCanvas.addEventListener('pointermove', move);
    this.demandCanvas.addEventListener('pointerdown', move);
    this.demandCanvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.describe();
      this.onRedraw();
    });
  }

  setData(data: SweepData | null): void {
    this.data = data;
    this.describe();
  }

  private nearest(demand: number): SweepPoint {
    const curve = this.data!.curve;
    const index = Math.round((demand / this.data!.maxDemand) * curve.length) - 1;
    return curve[Math.max(0, Math.min(curve.length - 1, index))];
  }

  private describe(): void {
    if (!this.data) {
      this.readout.textContent = '';
      return;
    }
    const p = this.nearest(this.hover ?? this.data.demand);
    this.readout.textContent =
      `${int(p.demand)} drivers: ${mins(p.without)} min without the shortcut, ${mins(p.free)} with it, ` +
      `${mins(p.tolled)} with the toll, ${mins(p.optimum)} at the optimum. Price of anarchy ${p.anarchy.toFixed(3)}.`;
  }

  draw(palette: Palette): void {
    this.drawDemand(palette);
    this.drawTolls(palette);
  }

  private drawDemand(palette: Palette): void {
    const canvas = this.demandCanvas;
    const width = canvas.clientWidth;
    if (width === 0) return;
    const ctx = fitCanvas(canvas, width, HEIGHT);
    ctx.clearRect(0, 0, width, HEIGHT);
    const data = this.data;
    if (!data) return;

    const left = 44;
    const right = width - 12;
    const top = 26;
    const bottom = HEIGHT - 34;
    let low = Infinity;
    let high = -Infinity;
    for (const p of data.curve) {
      low = Math.min(low, p.optimum, p.free, p.without);
      high = Math.max(high, p.free, p.without, p.tolled);
    }
    const pad = (high - low) * 0.06 || 1;
    low -= pad;
    high += pad;
    const x = (demand: number) => left + ((right - left) * demand) / data.maxDemand;
    const y = (m: number) => bottom - ((bottom - top) * (m - low)) / (high - low);

    // Where the shortcut hurts.
    if (data.range) {
      ctx.fillStyle = withAlpha(palette.routes[2], 0.13);
      ctx.fillRect(x(data.range.from), top, x(data.range.to) - x(data.range.from), bottom - top);
      ctx.font = `600 11px ${palette.fontSans}`;
      ctx.fillStyle = palette.routes[2];
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'center';
      const middle = (x(data.range.from) + x(data.range.to)) / 2;
      ctx.fillText(
        width > 520
          ? `the shortcut hurts: ${int(data.range.from)} to ${int(data.range.to)} drivers`
          : 'the shortcut hurts',
        Math.min(Math.max(middle, left + 110), right - 110),
        top - 6,
      );
    }

    ctx.font = `500 11px ${palette.fontSans}`;
    ctx.lineWidth = 1;
    const yStep = niceStep(high - low, 5);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let m = Math.ceil(low / yStep) * yStep; m <= high; m += yStep) {
      ctx.strokeStyle = withAlpha(palette.line, 0.7);
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y(m)) + 0.5);
      ctx.lineTo(right, Math.round(y(m)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.fillText(String(m), left - 6, y(m));
    }
    const xStep = niceStep(data.maxDemand, width > 520 ? 6 : 3);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let d = 0; d <= data.maxDemand; d += xStep) {
      ctx.fillStyle = palette.muted;
      ctx.fillText(int(d), Math.min(x(d), right - 14), bottom + 7);
    }
    ctx.fillText('drivers', (left + right) / 2, bottom + 20);
    ctx.save();
    ctx.translate(10, (top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle';
    ctx.fillText('minutes per trip, at equilibrium', 0, 0);
    ctx.restore();

    const line = (
      pick: (p: SweepPoint) => number,
      colour: string,
      lineWidth: number,
      dash: number[],
    ) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash(dash);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      data.curve.forEach((p, i) => {
        if (i === 0) ctx.moveTo(x(p.demand), y(pick(p)));
        else ctx.lineTo(x(p.demand), y(pick(p)));
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };
    line((p) => p.optimum, palette.muted, 1.5, [1.5, 3]);
    line((p) => p.tolled, palette.accent, 2, [6, 4]);
    line((p) => p.without, palette.ink, 2, []);
    line((p) => p.free, palette.routes[2], 2.5, []);

    // What the day-to-day dynamic settled at.
    for (const p of data.simulated) {
      const dot = (value: number, colour: string, radius: number) => {
        ctx.beginPath();
        ctx.arc(x(p.demand), y(value), radius, 0, Math.PI * 2);
        ctx.fillStyle = colour;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = palette.surface;
        ctx.stroke();
      };
      dot(p.tolled, palette.accent, 3);
      dot(p.without, palette.ink, 3.5);
      dot(p.free, palette.routes[2], 3.5);
    }

    const marker = (demand: number, text: string, strong: boolean) => {
      ctx.strokeStyle = strong ? palette.ink : palette.muted;
      ctx.lineWidth = strong ? 1.5 : 1;
      ctx.setLineDash(strong ? [] : [2, 3]);
      ctx.beginPath();
      ctx.moveTo(x(demand), top);
      ctx.lineTo(x(demand), bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!text) return;
      ctx.font = `650 11px ${palette.fontSans}`;
      ctx.fillStyle = palette.ink;
      ctx.textBaseline = 'bottom';
      const onRight = x(demand) < right - 90;
      ctx.textAlign = onRight ? 'left' : 'right';
      ctx.fillText(text, x(demand) + (onRight ? 5 : -5), bottom - 5);
    };
    marker(data.demand, `now: ${int(data.demand)}`, true);
    if (this.hover !== null) marker(this.hover, '', false);
  }

  private drawTolls(palette: Palette): void {
    const canvas = this.tollCanvas;
    const width = canvas.clientWidth;
    if (width === 0) return;
    const ctx = fitCanvas(canvas, width, HEIGHT);
    ctx.clearRect(0, 0, width, HEIGHT);
    const data = this.data;
    if (!data) return;

    const left = 44;
    const right = width - 12;
    const top = 26;
    const bottom = HEIGHT - 34;
    const maxToll = data.tolls[data.tolls.length - 1].toll;
    const without = this.nearest(data.demand).without;
    let low = Math.min(data.best.optimum, without);
    let high = without;
    for (const p of data.tolls) {
      low = Math.min(low, p.mean);
      high = Math.max(high, p.mean);
    }
    const pad = Math.max(0.5, (high - low) * 0.12);
    low -= pad;
    high += pad;
    const x = (toll: number) => left + ((right - left) * toll) / maxToll;
    const y = (m: number) => bottom - ((bottom - top) * (m - low)) / (high - low);

    ctx.font = `500 11px ${palette.fontSans}`;
    ctx.lineWidth = 1;
    const yStep = niceStep(high - low, 5);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let m = Math.ceil(low / yStep) * yStep; m <= high; m += yStep) {
      ctx.strokeStyle = withAlpha(palette.line, 0.7);
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y(m)) + 0.5);
      ctx.lineTo(right, Math.round(y(m)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.fillText(plain(m, 1), left - 6, y(m));
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let t = 0; t <= maxToll; t += 10) {
      ctx.fillStyle = palette.muted;
      ctx.fillText(String(t), x(t), bottom + 7);
    }
    ctx.fillText('toll on the shortcut, in minutes', (left + right) / 2, bottom + 20);

    const rule = (value: number, dash: number[], text: string, above: boolean) => {
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'right';
      ctx.textBaseline = above ? 'bottom' : 'top';
      ctx.fillText(text, right, y(value) + (above ? -3 : 4));
    };
    const gap = Math.abs(without - data.best.optimum) < 0.05;
    if (gap) {
      rule(without, [6, 4], `no shortcut = optimum ${mins(without)}`, false);
    } else {
      rule(without, [6, 4], `no shortcut ${mins(without)}`, true);
      rule(data.best.optimum, [1.5, 3], `optimum ${mins(data.best.optimum)}`, false);
    }

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    data.tolls.forEach((p, i) => {
      if (i === 0) ctx.moveTo(x(p.toll), y(p.mean));
      else ctx.lineTo(x(p.toll), y(p.mean));
    });
    ctx.stroke();

    const at = (toll: number) => {
      const i = Math.min(
        data.tolls.length - 1,
        Math.round((toll / maxToll) * (data.tolls.length - 1)),
      );
      return data.tolls[i].mean;
    };
    ctx.font = `650 11px ${palette.fontSans}`;
    // The best toll as a ring, the current one as a dot inside or beside it.
    if (data.best.toll <= maxToll) {
      ctx.beginPath();
      ctx.arc(x(data.best.toll), y(data.best.mean), 7, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = palette.ink;
      ctx.textAlign = x(data.best.toll) > right - 120 ? 'right' : 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `lowest at ${plain(data.best.toll, 1)}`,
        x(data.best.toll) + (ctx.textAlign === 'right' ? 6 : -6),
        y(data.best.mean) + 12,
      );
    }
    ctx.beginPath();
    ctx.arc(x(data.toll), y(at(data.toll)), 4, 0, Math.PI * 2);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.strokeStyle = palette.surface;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (Math.abs(data.toll - data.best.toll) > 0.75) {
      ctx.fillStyle = palette.ink;
      ctx.textAlign = x(data.toll) > right - 80 ? 'right' : 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(
        `now: ${plain(data.toll, 1)}`,
        x(data.toll) + (ctx.textAlign === 'right' ? -7 : 7),
        y(at(data.toll)) - 7,
      );
    }
  }
}
