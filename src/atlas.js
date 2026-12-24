import { drawStrips } from "./airfield.js";
import { drawImagery, renderCredits, unsubscribe } from "./imagery.js";
import { navigation } from "./projection.js";

const el = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const radians = Math.PI / 180;

export function atlas(place, clear) {
  const panel = el("atlas"),
    canvas = el("sheet"),
    ctx = canvas.getContext("2d");
  let data,
    center,
    scale,
    transform,
    drag,
    dirty = true;
  let layer = "naip";
  const source = el("mapSource");
  const credit = source.textContent.trim();
  const invalidate = () => {
    dirty = true;
  };
  function choose(next) {
    const regional = layer === "weld";
    layer = next;
    for (const button of panel.querySelectorAll("[data-layer]"))
      button.setAttribute("aria-pressed", button.dataset.layer === layer);
    if (data && regional !== (layer === "weld")) scale = initialScale();
    dirty = true;
  }
  function initialScale() {
    return Math.max(innerWidth, innerHeight) / (layer === "weld" ? 12000 : 490);
  }
  for (const button of panel.querySelectorAll("[data-layer]"))
    button.onclick = () => choose(button.dataset.layer);
  choose(layer);
  function reset() {
    if (!data) return;
    center = data.here.slice();
    scale = initialScale();
    dirty = true;
  }
  function point(x, y) {
    const p = transform.inverse().transformPoint(new DOMPoint(x, y));
    return [p.x, p.y];
  }
  function zoom(factor, x = innerWidth / 2, y = innerHeight / 2) {
    if (!transform) return;
    const anchor = point(x, y);
    const next = clamp(
      scale * factor,
      Math.max(innerWidth, innerHeight) / (layer === "weld" ? 120000 : 4000),
      layer === "weld" ? Math.max(innerWidth, innerHeight) / 1400 : 24,
    );
    center = center.map((v, i) => anchor[i] + ((v - anchor[i]) * scale) / next);
    scale = next;
    dirty = true;
    paint();
  }
  function open() {
    if (!panel.open) {
      center = null;
      dirty = true;
      panel.showModal();
    }
  }
  function close() {
    unsubscribe(invalidate);
    panel.close();
    drag = null;
    transform = null;
  }
  el("openMap").onclick = open;
  el("plan").onclick = open;
  el("back").onclick = close;
  el("locate").onclick = reset;
  el("closer").onclick = () => zoom(1.5);
  el("farther").onclick = () => zoom(1 / 1.5);
  el("destination").onclick = clear;
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(clamp(-e.deltaY * 0.002, -1, 1)), e.clientX, e.clientY);
  };
  canvas.onpointerdown = (e) => {
    if (!transform || e.button !== 0 || drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      y: e.clientY,
      from: center.slice(),
      inverse: transform.inverse(),
      id: e.pointerId,
    };
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    const m = drag.inverse;
    center = [
      drag.from[0] - m.a * dx - m.c * dy,
      drag.from[1] - m.b * dx - m.d * dy,
    ];
    dirty = true;
  };
  canvas.onlostpointercapture = () => (drag = null);
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved) place(point(e.clientX, e.clientY));
    drag = null;
  };
  canvas.oncontextmenu = (e) => {
    e.preventDefault();
    clear();
  };
  function paint() {
    const w = innerWidth,
      h = innerHeight;
    if (!data || !center || !panel.open) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    } else if (!dirty) return;
    dirty = false;
    const {
      yaw,
      bearing,
      here,
      parked,
      unit,
      offender,
      roads,
      outlines,
      airways,
      target,
      route,
      readout,
    } = data;
    const { lat, lon } = navigation(...center, 0);
    el("mapCoords").textContent = lat.toFixed(5) + ", " + lon.toFixed(5);
    const turn = yaw / radians + bearing;
    transform = new DOMMatrix()
      .translate(w / 2, h / 2)
      .scale(scale)
      .rotate(turn)
      .translate(-center[0], -center[1]);
    const screen = ([x, z]) => transform.transformPoint(new DOMPoint(x, z));
    ctx.resetTransform();
    ctx.fillStyle = "#273d38";
    ctx.fillRect(0, 0, w, h);
    unsubscribe(invalidate);
    let photo = false;
    if (layer !== "streets") {
      const { loaded, pending, total, kinds, detail } = drawImagery(
        ctx,
        layer,
        center,
        transform,
        invalidate,
      );
      photo = loaded > 0;
      source.dataset.loaded = loaded;
      source.dataset.state = pending
        ? "loading"
        : photo && loaded === total
          ? "ready"
          : photo
            ? "partial"
            : "unavailable";
      const status = pending
        ? " · Loading"
        : !photo
          ? " · Unavailable here"
          : loaded < total
            ? " · Partial coverage"
            : "";
      source.dataset.providers = kinds.join(",");
      renderCredits(source, kinds);
      if (!kinds.length)
        source.append(layer === "weld" ? "Satellite" : "Aerial");
      if (layer !== "weld" && loaded > 0 && !detail)
        source.append(" · Satellite fallback");
      source.append(status + " · © OpenStreetMap contributors");
    } else {
      source.dataset.providers = "";
      source.textContent = credit;
      source.dataset.state = "streets";
      source.dataset.loaded = 0;
    }
    ctx.setTransform(
      transform.a,
      transform.b,
      transform.c,
      transform.d,
      w / 2,
      h / 2,
    );
    function line(points) {
      for (let i = 0; i < points.length; i++) {
        const [x, z] = points[i];
        if (!i) ctx.moveTo(x - center[0], z - center[1]);
        else ctx.lineTo(x - center[0], z - center[1]);
      }
    }
    ctx.lineJoin = ctx.lineCap = "round";
    if (
      !photo ||
      (layer !== "weld" && /sentinel|weld/.test(source.dataset.providers))
    ) {
      ctx.save();
      if (photo) ctx.globalAlpha = 0.55;
      ctx.fillStyle = "#526560";
      ctx.strokeStyle = "#172d28";
      ctx.lineWidth = 0.55;
      for (const lot of outlines) {
        ctx.beginPath();
        line(lot);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      for (const [a, b] of roads) line([a, b]);
      ctx.lineWidth = 11;
      ctx.strokeStyle = "#172c2b";
      ctx.stroke();
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#96aca6";
      ctx.stroke();
      drawStrips(ctx, airways, line);
      ctx.restore();
    }
    if (target) {
      ctx.beginPath();
      line(route?.points ?? [here, target]);
      if (!route) ctx.setLineDash([9 / scale, 7 / scale]);
      ctx.lineWidth = 8 / scale;
      ctx.strokeStyle = "#453927";
      ctx.stroke();
      ctx.lineWidth = 5 / scale;
      ctx.strokeStyle = "#ffb252";
      ctx.stroke();
      ctx.setLineDash([]);
    }
    el("destination").hidden = el("jump").hidden = !target;
    if (target) el("destination").textContent = readout + " Clear";
    ctx.resetTransform();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
    if (layer !== "weld") {
      const labels = new Map(),
        placed = [screen(here)];
      if (target) placed.push(screen(target));
      const labelsOnAirfield = airways
        .filter((r) => r.ref)
        .map(({ a, b, kind, ref }) => [
          a,
          b,
          (kind === "runway"
            ? "Runway "
            : kind === "taxiway"
              ? "Taxiway "
              : "") + ref,
        ]);
      for (const [a, b, name] of [...labelsOnAirfield, ...roads]) {
        if (!name) continue;
        const p = screen(a),
          q = screen(b),
          x = (p.x + q.x) / 2,
          y = (p.y + q.y) / 2;
        if (x < 80 || x > w - 80 || y < 75 || y > h - 60) continue;
        const dx = q.x - p.x,
          dy = q.y - p.y,
          len = Math.hypot(dx, dy);
        if (len > Math.max(38, labels.get(name)?.len ?? 0))
          labels.set(name, { x, y, len, angle: Math.atan(dy / dx) });
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#172629";
      ctx.fillStyle = "white";
      for (const [name, p] of labels) {
        if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 115))
          continue;
        placed.push(p);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.strokeText(name, 0, 0);
        ctx.fillText(name, 0, 0);
        ctx.restore();
      }
    }
    function marker(at, fill, shape) {
      const p = screen(at);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.beginPath();
      if (shape === "arrow") {
        ctx.rotate(bearing * radians);
        ctx.moveTo(0, -16);
        ctx.lineTo(11, 12);
        ctx.lineTo(0, 7);
        ctx.lineTo(-11, 12);
        ctx.closePath();
      } else ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.strokeStyle = "#14232c";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fill();
      if (shape === "P") {
        ctx.fillStyle = "#14232c";
        ctx.fillText("P", 0, 0);
      }
      ctx.restore();
    }
    if (target) marker(target, "#ffb252");
    if (offender) marker([offender.x, offender.z], "#ff604b");
    if (unit) marker([unit.x, unit.z], "#56bbff");
    if (parked) marker([parked.x, parked.z], "#a5effb", "P");
    marker(here, "#ffb252", "arrow");
    const metres =
      [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]
        .filter((m) => m * scale <= 115)
        .pop() ?? 1;
    el("measure").textContent =
      metres >= 1000 ? metres / 1000 + " km" : metres + " m";
    el("measure").style.width = metres * scale + "px";
    canvas.dataset.scale = scale;
  }
  function draw(next) {
    dirty ||=
      !data || next.revision !== data.revision || next.target !== data.target;
    data = next;
    if (!center) reset();
    paint();
  }
  window.addEventListener("keydown", (e) => {
    if (panel.open && !e.repeat && e.target.tagName !== "INPUT") {
      if (e.key === "+" || e.key === "=") zoom(1.5);
      if (e.key === "-") zoom(1 / 1.5);
    }
  });
  return {
    open,
    close,
    draw,
    get active() {
      return panel.open;
    },
  };
}
