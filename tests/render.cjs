// Run only against the temporary Render image described in DEPLOY.md.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const url = "http://localhost:3141";
  try {
    const first = await browser.newPage();
    const second = await browser.newPage();
    const button = (p, name) => p.getByRole("button", { name, exact: true }).first();
    const signin = async p => {
      await p.goto(url);
      await p.getByText("Temporary demo.", { exact: false }).waitFor();
      await button(p, "Sign in").click();
      await p.getByText("Recent specimens").waitFor();
    };
    assert.equal((await first.request.get(url + "/health")).status(), 200);
    await first.clock.install();
    await signin(first);
    await signin(second);
    const stats = async page => (await page.request.get(url + "/api/v1/reports/summary")).json();
    const before = await stats(first);
    await first.request.post(url + "/api/v1/patients", {
      headers: { "x-specimensafe": "1" },
      data: { name: "Fictional Judge", dob: "1990-01-01", mrn: "T-" + Date.now() }
    });
    assert.equal((await stats(first)).patients, before.patients + 1);
    assert.equal((await stats(second)).patients, before.patients);
    console.log("PASS browser isolation and hosted health");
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
    await first.getByText("Recent specimens").waitFor();
    assert.equal((await stats(first)).patients, before.patients + 1);
    console.log("PASS workspace retained across role changes");
  } finally {
    await browser.close();
  }
})();
