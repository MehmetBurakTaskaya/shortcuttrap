import {
  bestToll,
  buildNetwork,
  paradoxRange,
  simulatePoint,
  sweepPoint,
  tollCurve,
  type Behaviour,
  type SimulatedPoint,
  type SweepPoint,
  type SymmetricRoads,
  type TollPoint,
  type TollResult,
} from '../sim';

export interface SweepJob {
  id: number;
  roads: SymmetricRoads;
  toll: number;
  behaviour: Behaviour;
  /** The demand set on the page, for the toll curve. */
  demand: number;
  maxDemand: number;
  maxToll: number;
  /** Demands at which the day-to-day dynamic is run. */
  simulate: number[];
  days: number;
  seed: number;
}

export type SweepMessage =
  | {
      id: number;
      kind: 'theory';
      curve: SweepPoint[];
      range: { from: number; to: number } | null;
      tolls: TollPoint[];
      best: TollResult;
    }
  | { id: number; kind: 'simulated'; point: SimulatedPoint; done: number; total: number };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SweepJob>) => void) | null;
  postMessage(message: SweepMessage): void;
};

const CURVE_STEPS = 480;

scope.onmessage = (event) => {
  const job = event.data;
  const curve: SweepPoint[] = [];
  for (let i = 1; i <= CURVE_STEPS; i++) {
    curve.push(sweepPoint(job.roads, job.toll, (job.maxDemand * i) / CURVE_STEPS));
  }
  scope.postMessage({
    id: job.id,
    kind: 'theory',
    curve,
    range: paradoxRange(job.roads, job.maxDemand),
    tolls: tollCurve(job.roads, job.demand, job.maxToll, 160),
    best: bestToll(buildNetwork(job.roads, true), job.demand),
  });

  job.simulate.forEach((demand, i) => {
    const point = simulatePoint(job.roads, job.toll, job.behaviour, demand, job.days, job.seed);
    scope.postMessage({
      id: job.id,
      kind: 'simulated',
      point,
      done: i + 1,
      total: job.simulate.length,
    });
  });
};
