// Run only against the temporary Render image described in DEPLOY.md.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const url = process.env.QA_URL || "http://localhost:3141";
  try {
    const first = await browser.newPage();
    const second = await browser.newPage();
    const button = (p, name) => p.getByRole("button", { name, exact: true }).first();
    const signin = async p => {
      await p.goto(url);
      await p.getByText("Shared demo.", { exact: false }).waitFor();
      await button(p, "Sign in").click();
      await button(p, "Dashboard").click();
      await p.getByText("Recent specimens").waitFor();
    };
    assert.equal((await first.request.get(url + "/health")).status(), 200);
    await first.clock.install();
    await signin(first);
    await signin(second);
    const stats = async page => (await page.request.get(url + "/api/v1/reports/summary")).json();
    const before = await stats(first);
    const patient = await (await first.request.post(url + "/api/v1/patients", {
      headers: { "x-specimensafe": "1" },
      data: { name: "Fictional Judge " + Date.now(), dob: "1990-01-01", mrn: "T-" + Date.now() }
    })).json();
    assert.equal((await stats(first)).patients, before.patients + 1);
    assert.equal((await stats(second)).patients, before.patients + 1);
    console.log("PASS shared records and hosted health");
    const png = await first.request.get(url + "/api/v1/codes/" + patient.code + "/png");
    const file = {name:"demo.png",mimeType:"image/png",buffer:await png.body()};
    const scan = async () => {
      await button(second, "Scan QR").click();
      await button(second, "Upload").click();
      await second.locator("input[type=file]").setInputFiles(file);
    };
    await scan();
    await second.getByText(patient.name).first().waitFor();
    await button(second, "Sign out").click();
    await button(second, "Sign in").waitFor();
    assert.equal((await second.request.get(url + "/api/v1/me")).status(), 401);
    assert.equal((await first.request.get(url + "/api/v1/me")).status(), 200);
    console.log("PASS cross-browser QR lookup without pairing and separate sessions");
    const update = first.waitForResponse(r =>
      r.url().endsWith("/reports/summary") && r.request().headers()["x-dashboard-refresh"] === "1");
    await first.clock.fastForward(300010);
    assert.equal((await update).status(), 200);
    await first.getByText(String(before.patients + 1), { exact:true }).first().waitFor();
    await first.clock.fastForward(610000);
    await button(first, "Sign in").waitFor();
    console.log("PASS five-minute dashboard refresh and idle sign-out");
    await button(first,"Collection").click();
    await button(first,"Sign in").click();
    await first.getByText("1. Identify patient").waitFor();
    assert.equal((await stats(first)).patients, before.patients + 1);
    console.log("PASS workspace retained across role changes");
  } finally {
    await browser.close();
  }
})();
