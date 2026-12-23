import { setup } from "./setup.js";
export const spec = {
  ratios: [3.6, 2.15, 1.48, 1.12, 0.88],
  reverse: 3.25,
  finalDrive: 3.85,
  radius: 0.34,
  torque: [
    [850, 200],
    [2400, 275],
    [4000, 305],
    [5500, 262],
    [6500, 0],
  ],
};
export const drive = { gear: 1, rpm: 850, angle: 0 };
function torqueAt(rpm) {
  for (let i = 1; i < spec.torque.length; i++) {
    const [a, low] = spec.torque[i - 1],
      [b, high] = spec.torque[i];
    if (rpm <= b) return low + ((high - low) * (rpm - a)) / (b - a);
  }
  return 0;
}
export function transmission(speed, gas, turn, brake, dt) {
  const opposing = speed * gas < -0.5;
  if (!opposing && gas < 0) drive.gear = -1;
  if (!opposing && gas > 0 && drive.gear < 0) drive.gear = 1;
  const ratio = () =>
    spec.finalDrive *
    (drive.gear < 0 ? spec.reverse : spec.ratios[drive.gear - 1]);
  const rpm = () =>
    Math.max(850, (Math.abs(speed) * ratio() * 30) / (Math.PI * spec.radius));
  if (setup.gearbox === "Automatic") {
    if (drive.gear > 0 && drive.gear < spec.ratios.length && rpm() > 5500)
      drive.gear++;
    else if (drive.gear > 1 && rpm() < 2100) drive.gear--;
  }
  drive.rpm = setup.fuel > 0 ? rpm() : 0;
  const target = (turn * 0.51) / (1 + 0.009 * speed * speed);
  const limit = dt * (turn ? 1.4 : 2);
  drive.angle += Math.max(-limit, Math.min(limit, target - drive.angle));
  return {
    braking: brake || opposing,
    force:
      brake || opposing
        ? 0
        : (gas * torqueAt(drive.rpm) * ratio() * 0.88) / spec.radius,
  };
}
export function shift(delta, speed) {
  if (setup.gearbox !== "Sequential" || drive.gear < 1) return false;
  const next = drive.gear + delta;
  if (next < 1 || next > spec.ratios.length) return false;
  const rpm =
    (Math.abs(speed) * spec.finalDrive * spec.ratios[next - 1] * 30) /
    (Math.PI * spec.radius);
  if (rpm > 6500) return false;
  drive.gear = next;
  return true;
}
