import { alongStrip, drawStrips, onField } from "./airfield.js";
import { atlas } from "./atlas.js";
import { closest, network } from "./routes.js";

export function roadMap(stream) {
  const panel = document.getElementById("map");
  const canvas = document.getElementById("plan");
  const ctx = canvas.getContext("2d");
  const street = document.getElementById("street");
  const readout = document.getElementById("remaining");
  const extent = 320;
  const width = canvas.width,
    height = canvas.height,
    scale = width / extent;
  let revision = -1,
    roads = [],
    outlines = [],
    airways = [],
    path,
    transform,
    onFoot = false;
  const state = { waypoint: null };
  const full = atlas(([x, z]) => {
    const near = closest([x, z], roads);
    state.waypoint = near && near.gap < 10 ? near.position : [x, z];
  }, clear);
  function cycle() {
    panel.hidden = !panel.hidden;
  }
  function clear() {
    state.waypoint = null;
    readout.hidden = true;
  }
  readout.onclick = clear;
  canvas.oncontextmenu = (e) => {
    e.preventDefault();
    clear();
  };
  function dot([x, z], color, symbol) {
    const p = transform.transformPoint(new DOMPoint(x, z));
    const dx = p.x - width / 2,
      dy = p.y - height / 2;
    const edge = Math.min(
      (width / 2 - 28) / Math.max(0.01, Math.abs(dx)),
      (height / 2 - 28) / Math.max(0.01, Math.abs(dy)),
    );
    const offset = symbol
      ? Math.max(1, 52 / Math.max(0.01, Math.hypot(dx, dy)))
      : 1;
    const u = width / 2 + dx * Math.min(offset, edge),
      v = height / 2 + dy * Math.min(offset, edge);
    ctx.fillStyle = "#102027";
    ctx.beginPath();
    ctx.arc(u, v, 24, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(u, v, 18, 0, 2 * Math.PI);
    ctx.fill();
    if (symbol) {
      ctx.fillStyle = "#14222a";
      ctx.font = "bold 26px sans-serif";
      ctx.fillText(symbol, u, v + 1);
    }
  }
  function draw(focus, yaw, parked, bearing) {
    if (onFoot !== !!parked) {
      onFoot = !!parked;
      path = null;
    }
    if (revision !== stream.revision()) {
      revision = stream.revision();
      const tiles = stream.maps();
      roads = tiles.flatMap((t) => t.roads);
      outlines = tiles.flatMap((t) => t.outlines);
      airways = [
        ...new Map(
          tiles
            .flatMap((t) => t.airways ?? [])
            .map((r) => [r.kind + r.a + "/" + r.b, r]),
        ).values(),
      ];
      canvas.dataset.strips = airways.length;
      path = null;
    }
    const here = [focus.x, focus.z];
    const nearest = closest(here, roads);
    const strip = alongStrip(...here, airways);
    street.textContent = strip
      ? { runway: "Runway", taxiway: "Taxiway", apron: "Apron" }[strip.kind] +
        (strip.ref ? " " + strip.ref : "")
      : onField(...here)
        ? "State College Regional"
        : nearest && nearest.gap <= 9
          ? nearest.segment[2] || "Local road"
          : "Off road";
    const target = state.waypoint;
    const route = target
      ? (path ??= network(roads, onFoot))(here, target)
      : null;
    readout.hidden = !target;
    if (target) {
      const direct = Math.hypot(target[0] - focus.x, target[1] - focus.z);
      readout.textContent =
        (direct < 6
          ? "Arrived"
          : (route ? "Road " : "Direct ") +
            Math.round(route?.length ?? direct) +
            " m") + "   ×";
      readout.dataset.type = route ? "road" : "direct";
    }
    if (full.active)
      return full.draw({
        revision,
        here,
        yaw,
        bearing,
        parked,
        unit: state.unit,
        offender: state.offender,
        roads,
        outlines,
        airways,
        target,
        route,
        readout: readout.textContent,
      });
    if (panel.hidden) return;
    ctx.resetTransform();
    ctx.fillStyle = "#203630";
    ctx.fillRect(0, 0, width, height);
    transform = new DOMMatrix()
      .translate(width / 2, height / 2)
      .scale(scale)
      .rotate((yaw * 180) / Math.PI)
      .translate(-focus.x, -focus.z);
    // Keep geometry small even at large world coordinates.
    ctx.setTransform(
      transform.a,
      transform.b,
      transform.c,
      transform.d,
      width / 2,
      height / 2,
    );
    function point(p) {
      return [p[0] - focus.x, p[1] - focus.z];
    }
    function line(points) {
      ctx.moveTo(...point(points[0]));
      for (let i = 1; i < points.length; i++) ctx.lineTo(...point(points[i]));
    }
    ctx.fillStyle = "#55625d";
    for (const polygon of outlines) {
      ctx.beginPath();
      line(polygon);
      ctx.closePath();
      ctx.fill();
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (const [a, b] of roads) {
      ctx.moveTo(...point(a));
      ctx.lineTo(...point(b));
    }
    ctx.strokeStyle = "#182629";
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = "#b1bfb5";
    ctx.lineWidth = 8;
    ctx.stroke();
    drawStrips(ctx, airways, line);
    if (target) {
      ctx.beginPath();
      if (route) line(route.points);
      else {
        ctx.setLineDash([6, 5]);
        line([here, target]);
      }
      ctx.lineWidth = route ? 6 : 3;
      ctx.strokeStyle = "#ffae48";
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.resetTransform();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (target) dot(target, "#ffbc5f", "");
    if (state.offender)
      dot([state.offender.x, state.offender.z], "#ff604b", "!");
    if (state.unit) dot([state.unit.x, state.unit.z], "#69c8ff", "★");
    if (parked) dot([parked.x, parked.z], "#bbe7fb", "P");
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.fillStyle = "#ffad43";
    ctx.strokeStyle = "#122230";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(19, 20);
    ctx.lineTo(0, 12);
    ctx.lineTo(-19, 20);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(48, 48);
    ctx.fillStyle = "#142325";
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate((-bearing * Math.PI) / 180);
    ctx.fillStyle = "#ffb362";
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(-7, -21);
    ctx.lineTo(7, -21);
    ctx.fill();
    ctx.restore();
    ctx.font = "bold 27px sans-serif";
    ctx.fillStyle = "#fff";
    ctx.fillText("N", 48, 49);
    ctx.fillStyle = "#142325";
    ctx.fillRect(width - 148, height - 47, 148, 47);
    ctx.font = "23px sans-serif";
    ctx.fillStyle = "#fff";
    ctx.fillText("50 m", width - 74, height - 29);
    ctx.fillRect(width - 74 - scale * 25, height - 13, scale * 50, 4);
    canvas.dataset.parking = !!parked;
  }
  return { draw, state, cycle, clear, full };
}
