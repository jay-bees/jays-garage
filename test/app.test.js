const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { createApp } = require("../src/server");

let server;
let baseUrl;
let cookie;
let csrf;

before(async () => {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "jays-garage-"));
  server = createApp({ dataDir });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(baseUrl);
  cookie = response.headers.get("set-cookie").split(";")[0];
  csrf = (await response.text()).match(/name="_csrf" value="([^"]+)"/)[1];
  server.once("close", () => rmSync(dataDir, { recursive: true, force: true }));
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function post(pathname, fields) {
  return fetch(`${baseUrl}${pathname}`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ _csrf: csrf, ...fields }),
    redirect: "manual",
  });
}

test("adds a vehicle and persists its maintenance history", async () => {
  const vehicleResponse = await post("/vehicles", {
    model_year: "2021",
    manufacturer: "Toyota",
    model: "4Runner",
    odometer_km: "68500",
  });
  assert.equal(vehicleResponse.status, 303);
  const vehiclePath = vehicleResponse.headers.get("location");

  const maintenanceResponse = await post(`${vehiclePath}/maintenance`, {
    performed_on: "2026-03-05",
    category: "Oil change",
    odometer_km: "70000",
    oil_type: "0W-20 synthetic",
    oil_brand: "Example Oil",
    details: "Replaced filter",
    notes: "Next service at 80,000 km",
  });
  assert.equal(maintenanceResponse.status, 303);

  const page = await fetch(`${baseUrl}${vehiclePath}`);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /2021 Toyota 4Runner/);
  assert.match(html, /0W-20 synthetic/);
  assert.match(html, /Next service at 80,000 km/);
  assert.match(html, /70,000 km/);

  const dashboard = await fetch(baseUrl);
  assert.match(await dashboard.text(), /<strong>1<\/strong><span>SERVICE ENTRIES<\/span>/);
});

test("shows a Honda emblem on its dashboard card and vehicle page", async () => {
  const honda = await post("/vehicles", {
    model_year: "2020",
    manufacturer: " hOnDa ",
    model: "Civic",
  });
  assert.equal(honda.status, 303);
  const hondaPath = honda.headers.get("location");
  const toyota = await post("/vehicles", {
    model_year: "2020",
    manufacturer: "Toyota",
    model: "Corolla",
  });
  assert.equal(toyota.status, 303);
  const toyotaPath = toyota.headers.get("location");

  const dashboard = await (await fetch(baseUrl)).text();
  assert.match(dashboard, new RegExp(`<a class="vehicle-card" href="${hondaPath}">\\s*<div class="vehicle-icon vehicle-icon-honda"[^>]*>\\s*<svg`));
  assert.match(dashboard, new RegExp(`<a class="vehicle-card" href="${toyotaPath}">\\s*<div class="vehicle-icon" aria-hidden="true">↗`));
  const hondaPage = await (await fetch(`${baseUrl}${hondaPath}`)).text();
  assert.match(hondaPage, /<div class="vehicle-heading-icon vehicle-icon-honda"[^>]*>\s*<svg/);
  const toyotaPage = await (await fetch(`${baseUrl}${toyotaPath}`)).text();
  assert.match(toyotaPage, /<div class="vehicle-heading-icon" aria-hidden="true">✳/);
});

test("rejects a maintenance submission with an invalid date", async () => {
  const vehicleResponse = await post("/vehicles", {
    model_year: "2020",
    manufacturer: "Honda",
    model: "Civic",
    odometer_km: "",
  });
  const vehiclePath = vehicleResponse.headers.get("location");
  const response = await post(`${vehiclePath}/maintenance`, {
    performed_on: "not-a-date",
    category: "Oil change",
    odometer_km: "",
  });
  assert.equal(response.status, 400);
});

test("rejects an impossible calendar date", async () => {
  const vehicleResponse = await post("/vehicles", {
    model_year: "2020",
    manufacturer: "Honda",
    model: "Civic",
    odometer_km: "",
  });
  const vehiclePath = vehicleResponse.headers.get("location");
  const response = await post(`${vehiclePath}/maintenance`, {
    performed_on: "2026-02-30",
    category: "Oil change",
    odometer_km: "",
  });
  assert.equal(response.status, 400);
});

test("flags dashboard code items as due until they are logged", async () => {
  const vehicleResponse = await post("/vehicles", {
    model_year: "2026",
    manufacturer: "Honda",
    model: "CR-V",
    trim: "Touring Hybrid",
    odometer_km: "9000",
  });
  const vehiclePath = vehicleResponse.headers.get("location");
  const itemHtml = async (title) => {
    const html = await (await fetch(`${baseUrl}${vehiclePath}`)).text();
    return html.split('<article class="plan-item">').find((part) => part.includes(`<h3>${title}</h3>`));
  };

  assert.equal((await post(`${vehiclePath}/minder`, { minder_code: "B1" })).status, 400);
  assert.equal((await post(`${vehiclePath}/minder`, { minder_code: "a12" })).status, 303);
  assert.match(await itemHtml("Rotate tires"), /status-due/);
  assert.match(await itemHtml("Engine air cleaner element"), /status-due/);
  assert.match(await itemHtml("Spark plugs"), /status-dashboard/);
  assert.match(await itemHtml("Engine oil and filter"), /Maintenance mode[\s\S]*accelerator fully to the floor twice/);
  assert.doesNotMatch(await itemHtml("Rotate tires"), /Maintenance mode/);

  const today = new Date().toISOString().slice(0, 10);
  await post(`${vehiclePath}/maintenance`, {
    performed_on: today,
    category: "Tire rotation",
    odometer_km: "9100",
    items: "tire_rotation",
  });
  assert.doesNotMatch(await itemHtml("Rotate tires"), /status-due/);
  assert.match(await itemHtml("Rotate tires"), new RegExp(`Last done ${today}`));
  assert.match(await itemHtml("Engine oil and filter"), /status-due/);
});

test("applies conditional intervals only when the condition is selected", async () => {
  const vehicleResponse = await post("/vehicles", {
    model_year: "2026",
    manufacturer: "Honda",
    model: "CR-V Hybrid",
    odometer_km: "25000",
  });
  const vehiclePath = vehicleResponse.headers.get("location");
  const airFilter = async () => {
    const html = await (await fetch(`${baseUrl}${vehiclePath}`)).text();
    return html.split('<article class="plan-item">').find((part) => part.includes("<h3>Engine air cleaner element</h3>"));
  };

  assert.match(await airFilter(), /status-dashboard/);
  await post(`${vehiclePath}/plan`, { in_service_on: "2026-01-31", conditions: "dusty" });
  assert.match(await airFilter(), /status-overdue[\s\S]*Due at 24,000 km/);
});

test("rejects a form without the CSRF token", async () => {
  const response = await fetch(`${baseUrl}/vehicles`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      model_year: "2021",
      manufacturer: "Toyota",
      model: "4Runner",
    }),
  });
  assert.equal(response.status, 403);
});
