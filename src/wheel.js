// Browser joystick layouts differ across drivers. Learn each travel range
// from the resting and fully pressed readings, including shared pedal axes.
const bounded = (v) => Math.max(0, Math.min(1, v));
const read = (pad, channel) =>
  channel < pad.axes.length
    ? pad.axes[channel]
    : pad.buttons[channel - pad.axes.length]?.value;
const values = (pad) => [...pad.axes, ...pad.buttons.map((b) => b.value)];
const wheelName =
  /logitech.*(?:g29\b|g920|g923|g27|g25|driving force|wheel|momo)|racing wheel|driving force|046d.*(?:c24f|c260|c262|c266|c267|c26e|c29b|c299|c294|c298)/i;
const device = (p) => p.id + "|" + p.axes.length + "|" + p.buttons.length;
export function measure(rest, pad, axesOnly = false) {
  let best = null,
    peak = 0.18;
  const sample = values(pad);
  for (let i = 0; i < (axesOnly ? pad.axes.length : sample.length); i++) {
    const delta = sample[i] - rest[i];
    if (Number.isFinite(delta) && Math.abs(delta) > peak) {
      best = { index: i, base: rest[i], range: delta };
      peak = Math.abs(delta);
    }
  }
  return best;
}
export function wheelInput(profile, pad) {
  const amount = (key, dead) => {
    const axis = profile[key];
    const value = read(pad, axis.index);
    return Number.isFinite(value)
      ? bounded(((value - axis.base) / axis.range - dead) / (1 - dead))
      : 0;
  };
  const held = (action) => !!pad.buttons[profile.buttons[action]]?.pressed;
  return {
    wheel: true,
    turn: amount("left", profile.dead) - amount("right", profile.dead),
    gas: amount("gas", 0.035) * (held("reverse") ? -1 : 1),
    pedal: amount("brake", 0.035),
    handbrake: held("handbrake"),
  };
}
const steps = [
  "Centre the wheel and release both pedals",
  "Turn fully left",
  "Turn fully right",
  "Centre the wheel and press only the accelerator fully",
  "Release the accelerator and press only the brake fully",
];
const actions = {
  handbrake: "Handbrake",
  reverse: "Hold for reverse",
  up: "Shift up",
  down: "Shift down",
  camera: "Camera",
  beacon: "Siren",
  rear: "Look back",
};
export function wheelSetup() {
  const el = (id) => document.getElementById(id);
  const select = el("wheelSource"),
    hint = el("wheelPrompt"),
    button = el("wheelNext"),
    buttons = el("wheelButtons"),
    dead = el("deadZone");
  let profiles = {};
  try {
    profiles = JSON.parse(localStorage.wheelProfiles ?? "{}") ?? {};
  } catch {}
  let pad,
    key = "",
    list = "",
    rest,
    step = 0,
    draft = null,
    learn = "",
    previous = [],
    armed = false;
  const save = () => {
    try {
      localStorage.wheelProfiles = JSON.stringify(profiles);
    } catch {
      hint.textContent = "Profile active until the game closes";
    }
  };
  const fields = {};
  for (const [action, label] of Object.entries(actions)) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.bind = action;
    b.onclick = () => {
      learn = learn === action ? "" : action;
      refresh();
    };
    fields[action] = b;
    buttons.appendChild(b);
  }
  function refresh() {
    const profile = profiles[key];
    button.disabled = !pad;
    button.textContent = step
      ? "Record " + step + " / 5"
      : profile
        ? "Recalibrate"
        : "Calibrate";
    el("wheelClear").disabled = !profile && !draft;
    buttons.hidden = dead.disabled = !profile || !!draft;
    hint.textContent = !pad
      ? "Press a button on the wheel, then choose it here."
      : draft
        ? steps[step - 1]
        : profile
          ? learn
            ? "Press the wheel button for " + actions[learn].toLowerCase()
            : "Calibrated · use the meters to check travel"
          : "Centre the wheel, then start calibration.";
    for (const [name, b] of Object.entries(fields))
      b.textContent =
        actions[name] +
        " · " +
        (name === learn
          ? "Listening"
          : profile?.buttons[name] != null
            ? profile.buttons[name] + 1
            : "Bind");
  }
  function choose(next) {
    key = next ? device(next) : "";
    pad = next;
    step = 0;
    draft = null;
    learn = "";
    previous = [];
    armed = false;
    select.value = next ? String(next.index) : "";
    dead.value = Math.round(100 * (profiles[key]?.dead ?? 0.025));
    refresh();
  }
  const all = () =>
    Array.from(navigator.getGamepads?.() ?? []).filter(
      (p) => p && p.connected !== false,
    );
  select.onchange = () => {
    const next = all().find((p) => String(p.index) === select.value);
    choose(next);
    localStorage.wheelChoice = key || "none";
  };
  button.onclick = () => {
    if (!pad) return;
    if (!draft) {
      draft = {
        buttons: { ...profiles[key]?.buttons },
        dead: Number(dead.value) / 100,
      };
      step = 1;
      refresh();
      return;
    }
    if (step === 1) rest = values(pad);
    else {
      const binding = measure(rest, pad, step <= 3);
      if (!binding) {
        hint.textContent =
          "No movement detected. Hold the control and record again.";
        return;
      }
      if (
        step === 3 &&
        (binding.index !== draft.left.index ||
          binding.range * draft.left.range >= 0)
      ) {
        hint.textContent = "Use the other end of the same steering axis.";
        return;
      }
      if (
        step >= 4 &&
        (binding.index === draft.left.index ||
          (step === 5 &&
            binding.index === draft.gas.index &&
            binding.range * draft.gas.range > 0))
      ) {
        hint.textContent =
          "Release the other controls, then press only this pedal.";
        return;
      }
      draft[["", "", "left", "right", "gas", "brake"][step]] = binding;
    }
    if (step === 5) {
      profiles[key] = draft;
      localStorage.wheelChoice = key;
      draft = null;
      step = 0;
      armed = false;
      save();
    } else step++;
    refresh();
  };
  el("wheelClear").onclick = () => {
    if (!draft) delete profiles[key];
    choose(pad);
    save();
  };
  dead.oninput = () => {
    if (profiles[key]) {
      profiles[key].dead = Number(dead.value) / 100;
      save();
    }
  };
  refresh();
  return (pads, active, keyPress) => {
    const available = pads.filter((p) => p && p.connected !== false && p.id);
    const id = available.map((p) => p.index + device(p)).join("/");
    if (id !== list) {
      list = id;
      select.replaceChildren(
        new Option("Keyboard / gamepad", ""),
        ...available.map((p) => new Option(p.id, String(p.index))),
      );
      const preference = localStorage.wheelChoice;
      choose(
        available.find((p) => device(p) === preference) ||
          (!preference && available.find((p) => wheelName.test(p.id))),
      );
    }
    if (!pad) {
      if (el("menu").open) {
        el("wheelRaw").textContent = "";
        for (const id of ["wheelTurn", "wheelGas", "wheelBrake"])
          el(id).value = 0;
      }
      return {};
    }
    pad = available.find((p) => p.index === pad.index);
    if (!pad) {
      choose(null);
      return {};
    }
    const profile = profiles[key],
      pressed = pad.buttons.map((b) => b.pressed);
    const started = pressed.findIndex((v, i) => v && !previous[i]);
    if (!el("menu").open && (learn || draft)) {
      choose(pad);
    }
    if (profile && learn && started !== -1) {
      for (const [what, index] of Object.entries(profile.buttons))
        if (index === started) delete profile.buttons[what];
      profile.buttons[learn] = started;
      learn = "";
      refresh();
      save();
    }
    const inputs = profile ? wheelInput(profile, pad) : {};
    if (el("menu").open) {
      for (const [id, value] of [
        ["wheelTurn", inputs.turn],
        ["wheelGas", inputs.gas],
        ["wheelBrake", inputs.pedal],
      ])
        el(id).value = value ?? 0;
      el("wheelRaw").textContent = pad.axes
        .map((a, i) => "A" + (i + 1) + " " + a.toFixed(2))
        .join("   ");
    }
    if (active && profile) {
      if (!armed && Math.abs(inputs.gas) < 0.05 && inputs.pedal < 0.05) {
        armed = true;
        refresh();
      }
      for (const [name, k] of Object.entries({
        up: ".",
        down: ",",
        camera: "c",
        beacon: "7",
      })) {
        const i = profile.buttons[name];
        if (pressed[i] && !previous[i]) keyPress(k);
      }
      inputs.rear = !!pressed[profile.buttons.rear];
      if (!armed) {
        inputs.gas = 0;
        hint.textContent = "Release both pedals before driving.";
      }
    }
    previous = pressed;
    return { device: pad.index, inputs: active && profile ? inputs : null };
  };
}
