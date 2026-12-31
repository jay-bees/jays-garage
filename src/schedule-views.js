const { csrfField, escapeHtml } = require("./html");
const { guide, hasGuide, isCrv2026, loadPlan, scheduleFor } = require("./schedule");

const STATUS_LABELS = {
  due: "Due now",
  overdue: "Overdue",
  soon: "Due soon",
  unlogged: "Not logged",
  upcoming: "Upcoming",
  dashboard: "On dashboard alert",
};

function statusBadge(status) {
  return `<span class="status status-${status}">${STATUS_LABELS[status]}</span>`;
}

function renderMode(mode) {
  return `<div class="mode-box">
    <h4>${escapeHtml(mode.title)}</h4>
    <p>${escapeHtml(mode.intro)}</p>
    <p><strong>Safety:</strong> ${escapeHtml(mode.warning)}</p>
    <ol>${mode.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
    <p class="hint">${escapeHtml(mode.note)}</p>
  </div>
  <h4>Oil and filter change</h4>`;
}

function renderItem(vehicle, item) {
  const last = item.last ? `Last done ${item.last.performed_on}` : "No record yet";
  return `<article class="plan-item">
    <div class="plan-item-head">
      ${statusBadge(item.status)}
      <h3>${escapeHtml(item.title)}</h3>
      <a href="/vehicles/${vehicle.id}?done=${item.key}#log" aria-label="Log ${escapeHtml(item.title)}">Log it →</a>
    </div>
    <p class="plan-when">${escapeHtml([...item.notes, last].join(" · "))}</p>
    <details>
      <summary>Procedure and specs</summary>
      <p>${escapeHtml(item.summary)}</p>
      ${item.specs ? `<p><strong>Spec:</strong> ${escapeHtml(item.specs)}</p>` : ""}
      ${item.mode ? renderMode(item.mode) : ""}
      <ol>${item.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
      <p><a href="${guide.MANUAL_URL}#page=${item.page + 1}" target="_blank" rel="noopener">Owner's manual, page ${item.page}</a></p>
    </details>
  </article>`;
}

function renderPlanSection(db, vehicle, token, today) {
  if (!isCrv2026(vehicle)) return "";
  const plan = loadPlan(db, vehicle.id);
  if (!hasGuide(vehicle, plan)) {
    return `<section class="log-section">
      <form class="form-card" method="post" action="/vehicles/${vehicle.id}/guide">
        ${csrfField(token)}
        <p>Is this CR-V the hybrid model? Add Honda's recommended maintenance for it.</p>
        <button class="button button-dark" type="submit">Add CR-V Hybrid guide</button>
      </form>
    </section>`;
  }
  const conditions = plan.conditions.split(",");
  return `<section class="log-section" id="schedule">
    <div class="section-heading"><div><span class="eyebrow">HONDA RECOMMENDED</span><h2>Upcoming maintenance</h2></div></div>
    <form class="form-card minder-form" method="post" action="/vehicles/${vehicle.id}/minder">
      ${csrfField(token)}
      <label>Maintenance Minder code on your dashboard
        <input name="minder_code" maxlength="16" placeholder="e.g. A1 or 012" value="${escapeHtml(plan.minder_code)}">
      </label>
      <button class="button button-accent" type="submit">Update code</button>
      <p class="hint">Honda schedules most services from this code, not from fixed distances. Check the Maintenance Minder screen (it appears when oil life is 15% or lower) and enter the code here. Leave blank to clear.</p>
    </form>
    <details class="plan-settings"${plan.in_service_on ? "" : " open"}>
      <summary>In-service date and driving conditions</summary>
      <form class="form-card" method="post" action="/vehicles/${vehicle.id}/plan">
        ${csrfField(token)}
        <label>In-service date <input name="in_service_on" type="date" value="${escapeHtml(plan.in_service_on)}"></label>
        ${Object.entries(guide.CONDITIONS).map(([key, label]) => `<label class="check"><input type="checkbox" name="conditions" value="${key}"${conditions.includes(key) ? " checked" : ""}> ${escapeHtml(label)}</label>`).join("")}
        <button class="button button-dark" type="submit">Save settings</button>
      </form>
    </details>
    <div class="plan-list">${scheduleFor(db, vehicle, today).map((item) => renderItem(vehicle, item)).join("")}</div>
    <p class="hint">Also check engine oil and coolant levels at each fill-up. Sources: <a href="${guide.MANUAL_URL}" target="_blank" rel="noopener">Owner's manual</a> and <a href="${guide.WARRANTY_GUIDE_URL}" target="_blank" rel="noopener">warranty and maintenance guide</a>. Summaries are for reference; follow the manual's safety warnings.</p>
  </section>`;
}

function renderItemCheckboxes(db, vehicle, selected) {
  if (!hasGuide(vehicle, loadPlan(db, vehicle.id))) return "";
  return `<fieldset class="full-width check-grid">
    <legend>Scheduled items completed <span class="optional">OPTIONAL</span></legend>
    ${guide.ITEMS.map((item) => `<label class="check"><input type="checkbox" name="items" value="${item.key}"${item.key === selected ? " checked" : ""}> ${escapeHtml(item.title)}</label>`).join("")}
  </fieldset>`;
}

function renderComingUp(db, vehicles, today) {
  const rows = vehicles
    .filter((vehicle) => hasGuide(vehicle, loadPlan(db, vehicle.id)))
    .map((vehicle) => {
      const items = scheduleFor(db, vehicle, today);
      let shown = items.filter((item) => ["due", "overdue", "soon"].includes(item.status));
      if (!shown.length) shown = items.filter((item) => item.status === "upcoming").slice(0, 3);
      const unlogged = items.filter((item) => item.status === "unlogged").length;
      const label = `${vehicle.model_year} ${vehicle.manufacturer} ${vehicle.model}`;
      const entries = shown.map((item) => `<li>${statusBadge(item.status)} ${escapeHtml(item.title)} <small>${escapeHtml(item.notes.join(" · "))}</small></li>`);
      if (unlogged) entries.push(`<li>${statusBadge("unlogged")} ${unlogged} recurring ${unlogged === 1 ? "item needs" : "items need"} a first entry</li>`);
      return `<div class="coming-vehicle">
        <a href="/vehicles/${vehicle.id}#schedule"><strong>${escapeHtml(label)}</strong> →</a>
        <ul>${entries.join("") || "<li>Nothing due. Watch for your Maintenance Minder code.</li>"}</ul>
      </div>`;
    });
  if (!rows.length) return "";
  return `<section class="recent-service">
    <div class="section-heading"><div><span class="eyebrow">AT A GLANCE</span><h2>Coming up</h2></div></div>
    ${rows.join("")}
  </section>`;
}

module.exports = { renderPlanSection, renderItemCheckboxes, renderComingUp };
