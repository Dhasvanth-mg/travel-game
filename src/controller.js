import { wheelSetup } from "./wheel.js";
const axis = (value) => {
  const magnitude = Math.abs(value || 0);
  return magnitude <= 0.14
    ? 0
    : Math.sign(value) * Math.min(1, (magnitude - 0.14) / 0.86);
};
export function controls(pad, walking) {
  if (!pad || pad.mapping !== "standard") return {};
  const trigger = (i) => pad.buttons[i]?.value ?? 0;
  return {
    gas: walking ? -axis(pad.axes[1]) : trigger(7) - trigger(6),
    turn: -axis(pad.axes[0]),
    lookX: axis(pad.axes[2]),
    lookY: axis(pad.axes[3]),
    brake: !walking && trigger(0) > 0.5,
    handbrake: !walking && trigger(1) > 0.5,
    sprint: walking && trigger(10) > 0.5,
    crouch: walking && trigger(1) > 0.5,
  };
}
export function controller() {
  const wheels = wheelSetup();
  const press = (key) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  };
  let previous = [];
  return function poll(walking, available) {
    const pads = Array.from(navigator.getGamepads?.() ?? []);
    const wheel = wheels(pads, available && !walking, press);
    const pad = pads.find(
      (p) =>
        p?.mapping === "standard" &&
        (wheel.device == null || p.index !== wheel.device),
    );
    const buttons = pad?.buttons.map((b) => b.pressed) ?? [];
    if (
      !available &&
      buttons[9] &&
      !previous[9] &&
      document.getElementById("menu").open
    ) {
      const garage = document.getElementById("garage");
      if (garage.open) garage.close();
      document.getElementById("menu").close();
    } else if (available) {
      for (const [i, key] of [
        [0, walking ? " " : null],
        [2, "e"],
        [3, "c"],
        [4, ","],
        [5, "."],
        [8, "m"],
        [9, "Escape"],
      ]) {
        if (key && buttons[i] && !previous[i]) {
          window.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true }),
          );
          window.dispatchEvent(
            new KeyboardEvent("keyup", { key, bubbles: true }),
          );
        }
      }
    }
    previous = buttons;
    return wheel.inputs ?? controls(pad, walking);
  };
}
