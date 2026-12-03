/** 4000 -> "4,000". */
export function int(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** Minutes with one decimal: 79.64 -> "79.6". */
export function mins(value: number): string {
  if (!Number.isFinite(value)) return '–';
  const rounded = Math.round(value * 10) / 10;
  return (Object.is(rounded, -0) ? 0 : rounded).toFixed(1);
}

/** A slider value without trailing zeros: 22.5 -> "22.5", 45 -> "45". */
export function plain(value: number, digits = 2): string {
  return String(Number(value.toFixed(digits)));
}

/** A difference in minutes with its sign: "+14.6", "−0.3". */
export function signedMins(value: number): string {
  const text = mins(Math.abs(value));
  if (text === '0.0') return '0.0';
  return (value < 0 ? '−' : '+') + text;
}

export function ratio(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : '–';
}
