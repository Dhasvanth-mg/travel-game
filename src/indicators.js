// Left and right refer to the driver's point of view. Pick up the
// steering wheel returning to centre after the driver has made the turn.
export function indicators() {
  let side = 0,
    armed = false,
    elapsed = 0,
    start = null;
  function select(direction) {
    side = side === direction ? 0 : direction;
    armed = false;
    elapsed = 0;
    start = null;
  }
  function update(dt, heading, steering) {
    if (!side) return 0;
    if (side !== 2) {
      start ??= heading;
      const delta = Math.atan2(
        Math.sin(heading - start),
        Math.cos(heading - start),
      );
      if (-delta * side > 0.48) armed = true;
      if (armed && Math.abs(steering) < 0.045) select(0);
    }
    elapsed += dt;
    return elapsed % 0.76 < 0.38 ? side : 0;
  }
  return { select, update, side: () => side };
}
