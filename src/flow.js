// Average traffic: how busy a road is by hour and type, and how drivers follow
// one another. These are typical urban figures, not a live feed.
export const LIMITS = {
  motorway: 29,
  trunk: 23,
  primary: 17,
  secondary: 15,
  tertiary: 13,
  minor: 11,
  residential: 10.5,
  unclassified: 11,
  living_street: 5,
  service: 5,
};
// Share of peak traffic for each hour of the day.
const weekday = [
  0.08, 0.05, 0.04, 0.05, 0.1, 0.22, 0.5, 0.84, 0.96, 0.72, 0.58, 0.6, 0.67,
  0.63, 0.66, 0.8, 0.94, 1, 0.86, 0.62, 0.46, 0.36, 0.24, 0.14,
];
const weekend = [
  0.16, 0.11, 0.07, 0.05, 0.06, 0.09, 0.15, 0.23, 0.36, 0.5, 0.64, 0.74, 0.79,
  0.78, 0.75, 0.73, 0.71, 0.68, 0.62, 0.52, 0.43, 0.36, 0.28, 0.2,
];
export function demand(hour, day) {
  const table = day === 0 || day === 6 ? weekend : weekday;
  const i = Math.floor(hour) % 24,
    f = hour - Math.floor(hour);
  return table[i] * (1 - f) + table[(i + 1) % 24] * f;
}
// The clock at a longitude, which is close enough to the local time zone.
export function localTime(lon, now = new Date()) {
  const there = new Date(now.getTime() + Math.round(lon / 15) * 3600000);
  return {
    hour: there.getUTCHours() + there.getUTCMinutes() / 60,
    day: there.getUTCDay(),
  };
}
export const busyness = (d) =>
  d < 0.3 ? "Light" : d < 0.7 ? "Moderate" : "Heavy";

// Main roads clog at the peaks; side streets barely notice.
const clog = {
  motorway: 0.45,
  trunk: 0.5,
  primary: 0.55,
  secondary: 0.5,
  tertiary: 0.35,
};
export const speedFor = (kind, d) =>
  (LIMITS[kind] ?? 11) * (1 - (clog[kind] ?? 0.2) * d * d);
export const carsFor = (d, roadMetres) =>
  Math.round(Math.min(30, 3 + 32 * d * Math.min(1.2, roadMetres / 3000)));

// Countries that keep left.
export function keepsLeft(lat, lon) {
  return [
    [49.8, 61, -11, 1.8],
    [24, 46, 123, 146],
    [6, 35.5, 68, 92],
    [-48, -9, 112, 179],
    [-35, -22, 16, 33],
    [5.5, 20.5, 97, 106],
    [-11, 6, 95, 141],
  ].some(([a, b, c, e]) => lat >= a && lat <= b && lon >= c && lon <= e);
}

// The Intelligent Driver Model: accelerate toward the wanted speed, and brake
// according to the gap ahead and how quickly it is closing.
export function accelerate(speed, wanted, gap = Infinity, closing = 0) {
  const push = 2.4,
    ease = 3.4,
    headway = 1.2,
    standstill = 2;
  let a = push * (1 - (speed / Math.max(0.1, wanted)) ** 4);
  if (gap < Infinity) {
    const room =
      standstill +
      Math.max(
        0,
        speed * headway + (speed * closing) / (2 * Math.sqrt(push * ease)),
      );
    a -= push * (room / Math.max(0.25, gap)) ** 2;
  }
  return Math.max(-9, a);
}
