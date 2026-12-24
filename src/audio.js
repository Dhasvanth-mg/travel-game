// The siren is bundled with the game so patrols work offline.
export function sound() {
  let ctx,
    nodes,
    muted = localStorage.sound === "off";

  function noise(type, frequency, q, out) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    Object.assign(source, { buffer, loop: true });
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(out);
    source.start();
    return { filter, gain, buffer };
  }

  // Browsers only allow audio after a key or click.
  function start() {
    if (ctx) return void ctx.resume();
    ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter).connect(ctx.destination);
    const muffler = ctx.createBiquadFilter(),
      engine = ctx.createGain();
    muffler.type = "lowpass";
    engine.gain.value = 0;
    muffler.connect(engine).connect(master);
    // Firing tone, its half-order rumble and a slightly detuned harmonic.
    const voices = [
      ["sawtooth", 1, 0.5],
      ["square", 0.5, 0.35],
      ["triangle", 2.01, 0.2],
    ].map(([type, order, level]) => {
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain();
      oscillator.type = type;
      gain.gain.value = level;
      oscillator.connect(gain).connect(muffler);
      oscillator.start();
      return { oscillator, order };
    });
    const siren = ctx.createGain();
    siren.gain.value = 0;
    siren.connect(master);
    ctx
      .decodeAudioData(
        Uint8Array.from(atob(SIREN_AUDIO), (c) => c.charCodeAt(0)).buffer,
      )
      .then((buffer) => {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(siren);
        source.start();
      })
      .catch(() => {});
    nodes = {
      siren,
      master,
      muffler,
      engine,
      voices,
      shower: noise("highpass", 1600, 0.3, master),
      road: noise("lowpass", 420, 0.7, master),
      wind: noise("bandpass", 900, 0.4, master),
      skid: noise("bandpass", 1500, 5, master),
    };
  }

  function update({
    rpm,
    speed,
    throttle,
    slip,
    walking,
    siren,
    rain = false,
  }) {
    if (!nodes) return;
    const now = ctx.currentTime;
    const set = (param, value, lag = 0.06) =>
      param.setTargetAtTime(value, now, lag);
    set(nodes.siren.gain, siren == null ? 0 : 0.44 / (1 + siren / 24), 0.18);
    const fire = rpm / 30;
    for (const { oscillator, order } of nodes.voices)
      set(oscillator.frequency, fire * order);
    const away = walking ? 0.12 : 1;
    set(nodes.muffler.frequency, 240 + rpm * 0.16 + throttle * 900);
    set(nodes.engine.gain, (0.1 + throttle * 0.1 + rpm / 90000) * away);
    const pace = Math.min(1, speed / 40);
    set(nodes.shower.gain.gain, rain ? (walking ? 0.11 : 0.048) : 0, 0.25);
    set(nodes.road.gain.gain, pace * 0.5 * away);
    set(nodes.wind.gain.gain, pace * pace * 0.35 * away);
    set(nodes.skid.gain.gain, walking ? 0 : Math.min(0.3, slip * 0.07), 0.03);
  }

  function impact(strength) {
    if (!nodes || strength < 1.2) return;
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = nodes.road.buffer;
    filter.type = "lowpass";
    filter.frequency.value = 300 + strength * 90;
    gain.gain.setValueAtTime(Math.min(1, strength / 9), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    source.connect(filter).connect(gain).connect(nodes.master);
    source.start(0, Math.random());
    source.stop(ctx.currentTime + 0.4);
  }

  // Two notes when a trip is completed.
  function chime() {
    if (!nodes) return;
    [660, 990].forEach((frequency, i) => {
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain(),
        at = ctx.currentTime + i * 0.14;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      oscillator.connect(gain).connect(nodes.master);
      oscillator.start(at);
      oscillator.stop(at + 0.55);
    });
  }

  // Another driver losing patience, quieter with distance.
  function horn(distance = 10) {
    if (!nodes) return;
    const level = 0.12 / Math.max(1, distance / 10),
      at = ctx.currentTime;
    for (const frequency of [392, 494]) {
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain();
      oscillator.type = "square";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(level, at);
      gain.gain.setTargetAtTime(0, at + 0.4, 0.03);
      oscillator.connect(gain).connect(nodes.master);
      oscillator.start(at);
      oscillator.stop(at + 0.6);
    }
  }

  function quiet(paused) {
    if (ctx) void ctx[paused ? "suspend" : "resume"]();
  }

  function toggle() {
    muted = !muted;
    localStorage.sound = muted ? "off" : "on";
    if (nodes) nodes.master.gain.value = muted ? 0 : 0.7;
    return !muted;
  }

  return { start, update, impact, chime, horn, quiet, toggle };
}
