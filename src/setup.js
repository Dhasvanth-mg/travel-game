export const presets = {
  engine: { Stock: 1, Touring: 0.83, Sport: 1.21 },
  tires: {
    Road: [1, 1, 1],
    Summer: [1.19, 0.85, 0.67],
    Winter: [0.91, 1.05, 1.45],
  },
  suspension: {
    Standard: [35, 4, 5],
    Comfort: [28, 3.2, 4.4],
    Firm: [46, 5.4, 6.1],
  },
  gearbox: { Automatic: true, Sequential: false },
};
export const tank = 46;
export const setup = {};
export function configure(data = {}) {
  for (const [field, options] of Object.entries(presets)) {
    setup[field] = Object.hasOwn(options, data[field])
      ? data[field]
      : Object.keys(options)[0];
  }
  for (const [field, base] of [
    ["paint", "#e23a0a"],
    ["rims", "#bec6cc"],
  ])
    setup[field] = /^#[0-9a-f]{6}$/i.test(data[field]) ? data[field] : base;
  setup.fuel = Number.isFinite(data.fuel)
    ? Math.max(0, Math.min(data.fuel, tank))
    : tank;
  setup.metres = Number.isFinite(data.metres) ? Math.max(data.metres, 0) : 0;
  setup.payload = 0;
}
configure();

export function tireGrip(surface) {
  const grip = typeof surface === "number" ? surface : surface ? 0.5 : 1;
  const compound = presets.tires[setup.tires];
  return 2 * grip * compound[grip < 0.5 ? 2 : grip < 1 ? 1 : 0];
}

// Estimate consumption from work at the wheels plus idle. Fuel is in litres.
export function consume(force, pace, dt, parked) {
  setup.metres += pace * dt;
  if (parked || setup.fuel <= 0) return;
  setup.fuel = Math.max(
    0,
    setup.fuel - dt * (0.72 / 3600 + (Math.abs(force) * pace) / 8_000_000),
  );
}
