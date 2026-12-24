export function rulePanel() {
  const get = (id) => document.getElementById(id);
  const panel = get("regulation"),
    info = get("ruleInfo"),
    sign = get("limitSign");
  let previous = "";
  return (state) => {
    const key = JSON.stringify(state);
    if (key === previous) return;
    previous = key;
    panel.hidden = !state || (!state.limit && !state.state && !state.warning);
    if (!state) return;
    const { limit, warning, total, metres, held, clear, mapped } = state;
    panel.dataset.violations = total;
    panel.dataset.distance = metres ?? "";
    panel.dataset.state = state.state;
    panel.dataset.limit = limit?.kph.toFixed(1) ?? "";
    sign.hidden = !limit;
    if (limit) {
      sign.classList.toggle("metric", limit.unit === "km/h");
      get("roadLimit").textContent = limit.value;
      get("limitUnit").textContent = limit.unit;
    }
    const action = {
      red: "Red · Stop",
      amber: "Amber · Prepare to stop",
      green: "Green",
      stop: held
        ? clear
          ? "Stopped · Proceed when clear"
          : "Wait for traffic"
        : "Stop sign",
      yield: clear ? "Yield" : "Yield · Wait for traffic",
    }[state.state];
    info.textContent = action ? action + " · " + metres + " m" : "";
    info.dataset.state = held && clear ? "green" : state.state;
    get("infraction").textContent = warning;
    const source = [];
    if (limit?.unit === "mph") source.push(Math.round(limit.kph) + " km/h");
    if (state.state && !mapped) source.push("Estimated control");
    if (limit && !limit.mapped) source.push("Estimated limit");
    get("signSource").textContent = source.join(" · ");
  };
}
