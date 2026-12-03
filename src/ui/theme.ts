export interface Palette {
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  /** Route colours: over A, over B, over the shortcut. */
  routes: [string, string, string];
  /** Stops of the delay ramp, from a free road to a jammed one. */
  delay: [string, string, string, string];
  car: string;
  fontSans: string;
}

export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    paper: read('--paper'),
    surface: read('--surface'),
    ink: read('--ink'),
    muted: read('--muted'),
    line: read('--line'),
    accent: read('--accent'),
    routes: [read('--route-a'), read('--route-b'), read('--route-s')],
    delay: [read('--delay-0'), read('--delay-1'), read('--delay-2'), read('--delay-3')],
    car: read('--car'),
    fontSans: read('--font-sans'),
  };
}

const STORAGE_KEY = 'theme';

export function initTheme(onChange: () => void): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the system preference still applies.
  }

  const apply = (theme: string) => {
    document.documentElement.dataset.theme = theme;
    onChange();
  };
  apply(stored ?? (media.matches ? 'dark' : 'light'));

  media.addEventListener('change', (event) => {
    if (!stored) apply(event.matches ? 'dark' : 'light');
  });

  return () => {
    stored = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(STORAGE_KEY, stored);
    } catch {
      // The choice still holds until the page is closed.
    }
    apply(stored);
  };
}

/** Sizes a canvas for the device pixel ratio and returns a context scaled to CSS pixels. */
export function fitCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D {
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.height = `${height}px`;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

export function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const value = parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Colour on a ramp of evenly spaced hex stops, t from 0 to 1. */
export function ramp(stops: readonly string[], t: number): string {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const a = rgb(stops[i]);
  const b = rgb(stops[i + 1]);
  const c = a.map((v, k) => Math.round(v + (b[k] - v) * (x - i)));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}
