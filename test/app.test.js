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
