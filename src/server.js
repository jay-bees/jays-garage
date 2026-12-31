const { randomBytes } = require("node:crypto");
const { createServer } = require("node:http");
const { mkdirSync } = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { csrfField, escapeHtml } = require("./html");
const schedule = require("./schedule");
const { renderPlanSection, renderItemCheckboxes, renderComingUp } = require("./schedule-views");

const PORT = Number.parseInt(process.env.PORT || "2026", 10);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const MAX_BODY_BYTES = 16 * 1024;
const MAINTENANCE_TYPES = [
  "Oil change",
  "Tire rotation",
  "Inspection",
  "Repair",
  "Other",
];

function createDatabase(filePath) {
  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY,
      model_year INTEGER NOT NULL,
      manufacturer TEXT NOT NULL,
      model TEXT NOT NULL,
      trim TEXT NOT NULL DEFAULT '',
      vin TEXT NOT NULL DEFAULT '',
      odometer_km INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS maintenance (
      id INTEGER PRIMARY KEY,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      performed_on TEXT NOT NULL,
      category TEXT NOT NULL,
      odometer_km INTEGER,
      oil_type TEXT NOT NULL DEFAULT '',
      oil_brand TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS maintenance_items (
      maintenance_id INTEGER NOT NULL REFERENCES maintenance(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,
      PRIMARY KEY (maintenance_id, item_key)
    );

    CREATE TABLE IF NOT EXISTS vehicle_plans (
      vehicle_id INTEGER PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
      in_service_on TEXT NOT NULL DEFAULT '',
      minder_code TEXT NOT NULL DEFAULT '',
      minder_due TEXT NOT NULL DEFAULT '',
      minder_set_on TEXT NOT NULL DEFAULT '',
      conditions TEXT NOT NULL DEFAULT '',
      guide_enabled INTEGER NOT NULL DEFAULT 0
    );
  `);
  return db;
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim().split("="))
      .filter(([name, value]) => name && value !== undefined)
      .map(([name, ...value]) => {
        try {
          return [name, decodeURIComponent(value.join("="))];
        } catch {
          return [name, ""];
        }
      }),
  );
}

function getCsrfToken(req, res) {
  const existingToken = parseCookies(req.headers.cookie).garage_csrf;
  const token = existingToken || randomBytes(32).toString("hex");
  if (!existingToken) {
    res.setHeader(
      "Set-Cookie",
      `garage_csrf=${token}; Path=/; SameSite=Strict; HttpOnly; Max-Age=86400`,
    );
  }
  return token;
}

function page(title, content, csrfToken = "") {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#f5f4f0">
    <title>${escapeHtml(title)} · Jay's Garage</title>
    <link rel="stylesheet" href="/styles.css">
  </head>
  <body>
    <header class="topbar">
      <a class="brand" href="/" aria-label="Jay's Garage home">
        <span class="brand-mark" aria-hidden="true">JG</span>
        <span>Jay's <strong>Garage</strong></span>
      </a>
      <span class="topbar-note">YOUR VEHICLES, WELL KEPT</span>
    </header>
    <main>${content}</main>
    <footer>Built for the miles ahead.</footer>
  </body>
</html>`;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function vehicleLabel(vehicle) {
  return `${vehicle.model_year} ${vehicle.manufacturer} ${vehicle.model}`;
}

function renderVehicleIcon(manufacturer, className, fallback) {
  const isHonda = manufacturer.trim().toLowerCase() === "honda";
  const icon = isHonda
    ? `<svg viewBox="0 0 100 75" aria-hidden="true" focusable="false">
        <path d="M14 13 Q50 8 86 13 Q92 14 90 23 L85 59 Q84 64 79 65 Q50 69 21 65 Q16 64 15 59 L10 23 Q8 15 14 13 Z" fill="none" stroke="#000" stroke-width="4"/>
        <path d="M19 21 L29 20 L34 38 Q50 40 66 38 L71 20 L81 21 L74 57 L64 59 L65 46 Q50 48 35 46 L36 59 L26 57 Z" fill="#000"/>
      </svg>`
    : fallback;
  return `<div class="${className}${isHonda ? " vehicle-icon-honda" : ""}" aria-hidden="true">${icon}</div>`;
}

function renderVehicleCard(vehicle) {
  const info = [vehicle.trim, vehicle.odometer_km === null ? "" : `${vehicle.odometer_km.toLocaleString()} km`]
    .filter(Boolean)
    .map(escapeHtml)
    .join(" <span aria-hidden=\"true\">·</span> ");
  return `<a class="vehicle-card" href="/vehicles/${vehicle.id}">
    ${renderVehicleIcon(vehicle.manufacturer, "vehicle-icon", "↗")}
    <div class="vehicle-card-copy">
      <span class="eyebrow">${escapeHtml(vehicle.manufacturer)}</span>
      <h3>${escapeHtml(vehicle.model_year)} ${escapeHtml(vehicle.model)}</h3>
      <p>${info || "View vehicle details"}</p>
    </div>
    <span class="card-arrow" aria-hidden="true">→</span>
  </a>`;
}

function renderDashboard(db, token) {
  const vehicles = db.prepare(`
    SELECT v.*, COUNT(m.id) AS service_count
    FROM vehicles v
    LEFT JOIN maintenance m ON m.vehicle_id = v.id
    GROUP BY v.id
    ORDER BY v.created_at DESC, v.id DESC
  `).all();
  const totalServices = vehicles.reduce((total, vehicle) => total + vehicle.service_count, 0);
  const latest = db.prepare(`
    SELECT m.performed_on, m.category, v.id AS vehicle_id, v.manufacturer, v.model, v.model_year
    FROM maintenance m
    JOIN vehicles v ON v.id = m.vehicle_id
    ORDER BY m.performed_on DESC, m.id DESC
    LIMIT 1
  `).get();
  const recent = latest
    ? `<section class="recent-service">
        <div class="section-heading"><div><span class="eyebrow">MOST RECENT</span><h2>Last in the log</h2></div></div>
        <a class="recent-row" href="/vehicles/${latest.vehicle_id}">
          <span class="recent-date">${escapeHtml(latest.performed_on)}</span>
          <span class="recent-title">${escapeHtml(latest.category)} <small>· ${escapeHtml(vehicleLabel(latest))}</small></span>
          <span class="card-arrow" aria-hidden="true">→</span>
        </a>
      </section>`
    : "";
  const vehicleList = vehicles.length
    ? `<div class="vehicle-grid">${vehicles.map(renderVehicleCard).join("")}</div>`
    : `<div class="empty-state">
        <span class="empty-icon" aria-hidden="true">✳</span>
        <h3>Your garage starts here</h3>
        <p>Add your first vehicle to start keeping its maintenance history in one place.</p>
      </div>`;

  return page(
    "Your garage",
    `<section class="hero">
      <div class="hero-copy">
        <span class="eyebrow">PERSONAL VEHICLE CARE</span>
        <h1>Every mile<br>has a <em>story.</em></h1>
        <p>A home for your vehicles and the work that keeps them on the road.</p>
      </div>
      <div class="hero-stats">
        <div><strong>${vehicles.length}</strong><span>${vehicles.length === 1 ? "VEHICLE" : "VEHICLES"}</span></div>
        <div><strong>${totalServices}</strong><span>SERVICE ENTRIES</span></div>
      </div>
    </section>
    ${renderComingUp(db, vehicles, todayIso())}
    <section class="garage-section">
      <div class="section-heading">
        <div><span class="eyebrow">YOUR COLLECTION</span><h2>The garage</h2></div>
        <a class="button button-dark" href="#add-vehicle"><span aria-hidden="true">+</span> Add a vehicle</a>
      </div>
      ${vehicleList}
    </section>
    ${recent}
    <section class="add-section" id="add-vehicle">
      <div class="add-intro">
        <span class="eyebrow">MAKE IT YOURS</span>
        <h2>Add a vehicle</h2>
        <p>Enter the model year, manufacturer, and model to create its maintenance log.</p>
      </div>
      <form class="form-card" method="post" action="/vehicles">
        ${csrfField(token)}
        <div class="form-grid">
          <label>Model year <input name="model_year" type="number" min="1886" max="${new Date().getFullYear() + 1}" placeholder="2022" required></label>
          <label>Manufacturer <input name="manufacturer" maxlength="80" placeholder="Toyota" required></label>
          <label>Model <input name="model" maxlength="80" placeholder="4Runner" required></label>
          <label>Trim <span class="optional">OPTIONAL</span><input name="trim" maxlength="80" placeholder="TRD Off-Road"></label>
          <label>Current odometer <span class="optional">KM · OPTIONAL</span><input name="odometer_km" type="number" min="0" step="1" placeholder="68,500"></label>
          <label>VIN <span class="optional">OPTIONAL</span><input name="vin" maxlength="32" placeholder="Vehicle identification number"></label>
        </div>
        <button class="button button-accent" type="submit">Add to my garage <span aria-hidden="true">→</span></button>
      </form>
    </section>`,
    token,
  );
}

function renderMaintenanceRow(entry) {
  const odometer = entry.odometer_km === null ? "" : `${entry.odometer_km.toLocaleString()} km`;
  const oil = [entry.oil_type, entry.oil_brand].filter(Boolean).map(escapeHtml).join(" · ");
  return `<article class="log-row">
    <div class="log-date"><strong>${escapeHtml(entry.performed_on)}</strong><span>${odometer ? escapeHtml(odometer) : "ODOMETER NOT ENTERED"}</span></div>
    <div class="log-description">
      <span class="tag">${escapeHtml(entry.category)}</span>
      ${oil ? `<p class="log-oil">${oil}</p>` : ""}
      ${entry.details ? `<p>${escapeHtml(entry.details)}</p>` : ""}
      ${entry.notes ? `<p class="log-notes">${escapeHtml(entry.notes)}</p>` : ""}
    </div>
  </article>`;
}

function renderVehicle(db, vehicle, token, completedItem) {
  const entries = db.prepare(`
    SELECT * FROM maintenance
    WHERE vehicle_id = ?
    ORDER BY performed_on DESC, id DESC
  `).all(vehicle.id);
  const meta = [
    vehicle.trim,
    vehicle.odometer_km === null ? "" : `${vehicle.odometer_km.toLocaleString()} km`,
  ].filter(Boolean);
  const history = entries.length
    ? `<div class="log-list">${entries.map(renderMaintenanceRow).join("")}</div>`
    : `<div class="empty-state log-empty"><span class="empty-icon" aria-hidden="true">✳</span><h3>No entries yet</h3><p>Log a service below to begin this vehicle's maintenance history.</p></div>`;

  return page(
    vehicleLabel(vehicle),
    `<nav class="breadcrumbs"><a href="/">← All vehicles</a></nav>
    <section class="vehicle-heading">
      ${renderVehicleIcon(vehicle.manufacturer, "vehicle-heading-icon", "✳")}
      <div><span class="eyebrow">${escapeHtml(vehicle.manufacturer)}</span><h1>${escapeHtml(vehicle.model_year)} ${escapeHtml(vehicle.model)}</h1>
      <p>${meta.map(escapeHtml).join(" <span aria-hidden=\"true\">·</span> ") || "Maintenance record"}</p>
      ${vehicle.vin ? `<p class="vin">VIN ${escapeHtml(vehicle.vin)}</p>` : ""}
      </div>
    </section>
    ${renderPlanSection(db, vehicle, token, todayIso())}
    <section class="log-section">
      <div class="section-heading"><div><span class="eyebrow">SERVICE HISTORY</span><h2>Maintenance log <span class="count">${entries.length}</span></h2></div></div>
      ${history}
    </section>
    <section class="add-section service-add" id="log">
      <div class="add-intro"><span class="eyebrow">KEEP IT RUNNING</span><h2>Log maintenance</h2><p>Record the service, odometer reading, and details for next time.</p></div>
      <form class="form-card" method="post" action="/vehicles/${vehicle.id}/maintenance">
        ${csrfField(token)}
        <div class="form-grid">
          <label>Service date <input name="performed_on" type="date" value="${todayIso()}" required></label>
          <label>Maintenance type
            <select name="category" required>${MAINTENANCE_TYPES.map((type) => `<option>${escapeHtml(type)}</option>`).join("")}</select>
          </label>
          <label>Odometer <span class="optional">KM · OPTIONAL</span><input name="odometer_km" type="number" min="0" step="1" placeholder="68,500"></label>
          <label>Oil type <span class="optional">IF APPLICABLE</span><input name="oil_type" maxlength="80" placeholder="e.g. 0W-20 synthetic"></label>
          <label>Oil brand <span class="optional">IF APPLICABLE</span><input name="oil_brand" maxlength="80" placeholder="e.g. Mobil 1"></label>
          ${renderItemCheckboxes(db, vehicle, completedItem)}
          <label class="full-width">Work performed <span class="optional">OPTIONAL</span><input name="details" maxlength="240" placeholder="e.g. Replaced oil filter, used 5.5 L"></label>
          <label class="full-width">Notes <span class="optional">OPTIONAL</span><textarea name="notes" rows="3" maxlength="2000" placeholder="Parts, observations, or a reminder for next time"></textarea></label>
        </div>
        <button class="button button-accent" type="submit">Save maintenance entry <span aria-hidden="true">→</span></button>
      </form>
    </section>`,
    token,
  );
}

function sendHtml(res, status, html) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'self'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  res.end(html);
}

function redirect(res, location) {
  res.writeHead(303, { Location: location, "Cache-Control": "no-store" });
  res.end();
}

async function readForm(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
      const error = new Error("Form is too large");
      error.statusCode = 413;
      throw error;
    }
  }
  return new URLSearchParams(body);
}

function validText(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maxLength;
}

function parseOdometer(value) {
  if (value === "") return null;
  if (!/^\d+$/.test(value)) return undefined;
  const odometer = Number(value);
  return Number.isSafeInteger(odometer) ? odometer : undefined;
}

function createApp(options = {}) {
  const dataDir = options.dataDir || DATA_DIR;
  mkdirSync(dataDir, { recursive: true });
  const db = createDatabase(path.join(dataDir, "garage.sqlite"));

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const token = getCsrfToken(req, res);
    try {
      if (req.method === "GET" && url.pathname === "/styles.css") {
        const { readFileSync } = require("node:fs");
        const css = readFileSync(path.join(PUBLIC_DIR, "styles.css"));
        res.writeHead(200, {
          "Content-Type": "text/css; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(css);
        return;
      }

      if (req.method === "GET" && url.pathname === "/") {
        sendHtml(res, 200, renderDashboard(db, token));
        return;
      }

      const vehicleMatch = url.pathname.match(/^\/vehicles\/(\d+)$/);
      if (req.method === "GET" && vehicleMatch) {
        const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(Number(vehicleMatch[1]));
        if (!vehicle) {
          sendHtml(res, 404, page("Not found", `<section class="not-found"><h1>Vehicle not found</h1><a href="/">Return to your garage</a></section>`, token));
          return;
        }
        sendHtml(res, 200, renderVehicle(db, vehicle, token, url.searchParams.get("done")));
        return;
      }

      if (req.method === "POST") {
        const form = await readForm(req);
        if (form.get("_csrf") !== token) {
          sendHtml(res, 403, page("Request rejected", `<section class="not-found"><h1>Request rejected</h1><p>Please go back and try again.</p></section>`, token));
          return;
        }

        if (url.pathname === "/vehicles") {
          const modelYear = Number(form.get("model_year"));
          const manufacturer = form.get("manufacturer")?.trim() || "";
          const model = form.get("model")?.trim() || "";
          const trim = form.get("trim")?.trim() || "";
          const vin = form.get("vin")?.trim() || "";
          const odometer = parseOdometer(form.get("odometer_km") || "");
          if (
            !Number.isInteger(modelYear) ||
            modelYear < 1886 ||
            modelYear > new Date().getFullYear() + 1 ||
            !validText(manufacturer, 80) ||
            !validText(model, 80) ||
            trim.length > 80 ||
            vin.length > 32 ||
            odometer === undefined
          ) {
            sendHtml(res, 400, page("Invalid vehicle", `<section class="not-found"><h1>Check the vehicle details</h1><p>Enter a valid model year, manufacturer, model, and odometer reading.</p><a href="/#add-vehicle">Return to the form</a></section>`, token));
            return;
          }
          const result = db.prepare(`
            INSERT INTO vehicles (model_year, manufacturer, model, trim, vin, odometer_km)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(modelYear, manufacturer, model, trim, vin, odometer);
          redirect(res, `/vehicles/${result.lastInsertRowid}`);
          return;
        }

        const planMatch = url.pathname.match(/^\/vehicles\/(\d+)\/(guide|minder|plan)$/);
        if (planMatch) {
          const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(Number(planMatch[1]));
          if (!vehicle || !schedule.isCrv2026(vehicle)) {
            sendHtml(res, 404, page("Not found", `<section class="not-found"><h1>No maintenance guide for this vehicle</h1><a href="/">Return to your garage</a></section>`, token));
            return;
          }
          const invalid = (message) => sendHtml(res, 400, page("Invalid schedule details", `<section class="not-found"><h1>Check the schedule details</h1><p>${message}</p><a href="/vehicles/${vehicle.id}#schedule">Return to the vehicle</a></section>`, token));
          if (planMatch[2] === "guide") {
            schedule.savePlan(db, vehicle.id, { guide_enabled: 1 });
          } else if (planMatch[2] === "minder") {
            const parsed = schedule.parseMinderCode(form.get("minder_code"));
            if (!parsed) {
              invalid("Canadian Maintenance Minder codes are A or 0, followed by digits 1–7 or 9.");
              return;
            }
            schedule.savePlan(db, vehicle.id, {
              minder_code: parsed.code,
              minder_due: parsed.keys.join(","),
              minder_set_on: todayIso(),
            });
          } else {
            const inServiceOn = form.get("in_service_on") || "";
            if (inServiceOn && !validDate(inServiceOn)) {
              invalid("Enter a valid in-service date.");
              return;
            }
            const conditions = form.getAll("conditions")
              .filter((key) => Object.hasOwn(schedule.guide.CONDITIONS, key));
            schedule.savePlan(db, vehicle.id, { in_service_on: inServiceOn, conditions: conditions.join(",") });
          }
          redirect(res, `/vehicles/${vehicle.id}#schedule`);
          return;
        }

        const maintenanceMatch = url.pathname.match(/^\/vehicles\/(\d+)\/maintenance$/);
        if (maintenanceMatch) {
          const vehicleId = Number(maintenanceMatch[1]);
          const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(vehicleId);
          if (!vehicle) {
            sendHtml(res, 404, page("Not found", `<section class="not-found"><h1>Vehicle not found</h1><a href="/">Return to your garage</a></section>`, token));
            return;
          }
          const performedOn = form.get("performed_on") || "";
          const category = form.get("category") || "";
          const odometer = parseOdometer(form.get("odometer_km") || "");
          const oilType = form.get("oil_type")?.trim() || "";
          const oilBrand = form.get("oil_brand")?.trim() || "";
          const details = form.get("details")?.trim() || "";
          const notes = form.get("notes")?.trim() || "";
          const itemKeys = schedule.hasGuide(vehicle, schedule.loadPlan(db, vehicleId))
            ? schedule.guide.ITEMS.map((item) => item.key).filter((key) => form.getAll("items").includes(key))
            : [];
          if (
            !validDate(performedOn) ||
            !MAINTENANCE_TYPES.includes(category) ||
            odometer === undefined ||
            oilType.length > 80 ||
            oilBrand.length > 80 ||
            details.length > 240 ||
            notes.length > 2000
          ) {
            sendHtml(res, 400, page("Invalid maintenance entry", `<section class="not-found"><h1>Check the service details</h1><p>Enter a valid date, maintenance type, and odometer reading.</p><a href="/vehicles/${vehicleId}">Return to the vehicle</a></section>`, token));
            return;
          }
          const entry = db.prepare(`
            INSERT INTO maintenance
              (vehicle_id, performed_on, category, odometer_km, oil_type, oil_brand, details, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(vehicleId, performedOn, category, odometer, oilType, oilBrand, details, notes);
          const addItem = db.prepare("INSERT INTO maintenance_items (maintenance_id, item_key) VALUES (?, ?)");
          for (const key of itemKeys) addItem.run(entry.lastInsertRowid, key);
          schedule.clearCompletedMinderItems(db, vehicleId, performedOn, itemKeys);
          if (odometer !== null) {
            db.prepare("UPDATE vehicles SET odometer_km = MAX(COALESCE(odometer_km, 0), ?) WHERE id = ?")
              .run(odometer, vehicleId);
          }
          redirect(res, `/vehicles/${vehicleId}`);
          return;
        }
      }

      sendHtml(res, 404, page("Not found", `<section class="not-found"><h1>Page not found</h1><a href="/">Return to your garage</a></section>`, token));
    } catch (error) {
      if (res.headersSent) {
        res.destroy(error);
        return;
      }
      const status = error.statusCode || 500;
      if (status === 500) console.error(error);
      sendHtml(res, status, page(status === 413 ? "Form too large" : "Something went wrong", `<section class="not-found"><h1>${status === 413 ? "Form too large" : "Something went wrong"}</h1><p>${status === 413 ? "The submitted form exceeded the size limit." : "The request could not be completed. Please try again."}</p><a href="/">Return to your garage</a></section>`, token));
    }
  });

  server.on("close", () => db.close());
  return server;
}

if (require.main === module) {
  const server = createApp();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Jay's Garage listening on port ${PORT}`);
  });
}

module.exports = { createApp };
