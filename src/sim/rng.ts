export interface Rng {
  /** Uniform on [0, 1). */
  next(): number;
}

function splitmix(state: number): () => number {
  return () => {
    state = (state + 0x9e3779b9) | 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
}

/**
 * xoshiro128**, seeded through splitmix32. A (seed, stream) pair gives its own sequence, so
 * the drivers' characters and their daily decisions can be drawn independently of each other.
 */
export function createRng(seed: number, stream = 0): Rng {
  const init = splitmix((seed >>> 0) ^ Math.imul((stream >>> 0) + 1, 0x632be5ab));
  let a = init();
  let b = init();
  let c = init();
  let d = init() | 1;
  const rotl = (x: number, k: number) => (x << k) | (x >>> (32 - k));
  return {
    next() {
      const result = Math.imul(rotl(Math.imul(b, 5), 7), 9) >>> 0;
      const t = b << 9;
      c ^= a;
      d ^= b;
      b ^= c;
      a ^= d;
      c ^= t;
      d = rotl(d, 11);
      return result / 4294967296;
    },
  };
}
