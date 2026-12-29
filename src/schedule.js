const guide = require("./guides/honda-crv-hybrid-2026");

const SOON_DAYS = 30;
const SOON_KM = 1500;
const STATUS_ORDER = ["due", "overdue", "soon", "unlogged", "upcoming", "dashboard"];

function isCrv2026(vehicle) {
  return vehicle.model_year === 2026
    && vehicle.manufacturer.trim().toLowerCase() === "honda"
    && /^cr[\s-]?v\b/i.test(vehicle.model.trim());
}

function hasGuide(vehicle, plan) {
  return isCrv2026(vehicle) && (/hybrid/i.test(`${vehicle.model} ${vehicle.trim}`) || Boolean(plan.guide_enabled));
}

// Canadian codes: main item A or 0, followed by sub-items 1-7 and 9.
function parseMinderCode(input) {
  const code = String(input ?? "").replace(/[\s-]/g, "").toUpperCase().replace(/^O/, "0");
  if (!code) return { code: "", keys: [] };
  if (!/^[A0]?[1-79]*$/.test(code)) return null;
  const keys = guide.ITEMS
    .filter((item) => item.codes?.some((itemCode) => code.includes(itemCode)))
    .map((item) => item.key);
  return { code, keys };
}

function addMonths(isoDate, months) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function evaluateItem(item, { vehicle, plan, last, today }) {
  const conditional = Boolean(item.condition);
  const conditionActive = conditional && plan.conditions.split(",").includes(item.condition);
  const useMonths = item.months && (!conditional || conditionActive);
  const useKm = item.km && (!conditional || conditionActive);
  const results = [];
  const notes = [];

  if (plan.minder_due.split(",").includes(item.key)) {
    results.push("due");
    const scope = item.key === "engine_oil" ? (plan.minder_code.startsWith("A") ? ": oil only" : ": oil and filter") : "";
    notes.push(`On your dashboard (code ${plan.minder_code})${scope}`);
  }

  if (useMonths) {
    const baseline = last?.performed_on || plan.in_service_on;
    if (baseline) {
      const dueOn = addMonths(baseline, item.months);
      const soonFrom = new Date(Date.parse(today) + (item.months === 1 ? 7 : SOON_DAYS) * 86400000)
        .toISOString().slice(0, 10);
      results.push(dueOn < today ? "overdue" : dueOn <= soonFrom ? "soon" : "upcoming");
      notes.push(`Due by ${dueOn}`);
    } else {
      results.push("unlogged");
      notes.push("Log it once, or set the in-service date, to start the countdown");
    }
  }

  if (useKm) {
    // With no record, the original part has been in service since 0 km.
    const baseline = last ? last.odometer_km : 0;
    if (baseline === null || vehicle.odometer_km === null) {
      results.push("unlogged");
      notes.push(`Every ${item.km.toLocaleString()} km: log an odometer reading to track`);
    } else {
      const dueKm = baseline + item.km;
      const remaining = dueKm - vehicle.odometer_km;
      results.push(remaining < 0 ? "overdue" : remaining <= SOON_KM ? "soon" : "upcoming");
      notes.push(`Due at ${dueKm.toLocaleString()} km`);
    }
  }

  if (!results.length) {
    results.push("dashboard");
    notes.push(`Waits for dashboard code ${item.codes.join(" or ")}`);
  }

  const status = STATUS_ORDER.find((candidate) => results.includes(candidate));
  return { ...item, status, notes, last };
}

function loadPlan(db, vehicleId) {
  return db.prepare("SELECT * FROM vehicle_plans WHERE vehicle_id = ?").get(vehicleId)
    || { in_service_on: "", minder_code: "", minder_due: "", minder_set_on: "", conditions: "", guide_enabled: 0 };
}

function savePlan(db, vehicleId, changes) {
  const plan = { ...loadPlan(db, vehicleId), ...changes };
  db.prepare(`
    INSERT OR REPLACE INTO vehicle_plans
      (vehicle_id, in_service_on, minder_code, minder_due, minder_set_on, conditions, guide_enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(vehicleId, plan.in_service_on, plan.minder_code, plan.minder_due, plan.minder_set_on, plan.conditions, plan.guide_enabled);
}

function scheduleFor(db, vehicle, today) {
  const plan = loadPlan(db, vehicle.id);
  const history = db.prepare(`
    SELECT i.item_key, m.performed_on, m.odometer_km
    FROM maintenance_items i
    JOIN maintenance m ON m.id = i.maintenance_id
    WHERE m.vehicle_id = ?
    ORDER BY m.performed_on DESC, m.id DESC
  `).all(vehicle.id);
  return guide.ITEMS
    .map((item) => evaluateItem(item, {
      vehicle,
      plan,
      today,
      last: history.find((row) => row.item_key === item.key),
    }))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
}

function clearCompletedMinderItems(db, vehicleId, performedOn, completedKeys) {
  const plan = loadPlan(db, vehicleId);
  if (!plan.minder_due || performedOn < plan.minder_set_on) return;
  const remaining = plan.minder_due.split(",").filter((key) => !completedKeys.includes(key));
  savePlan(db, vehicleId, {
    minder_due: remaining.join(","),
    minder_code: remaining.length ? plan.minder_code : "",
  });
}

module.exports = {
  guide,
  isCrv2026,
  hasGuide,
  parseMinderCode,
  loadPlan,
  savePlan,
  scheduleFor,
  clearCompletedMinderItems,
};
