/* Shared boot UI: real SDK loaded under a repository subpath, readiness gates,
 * failure/dismissal, cancellation, opt-out, and the SW offline document. */
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
(async () => {
  const { createExampleServer } = await import(
    "../../tools/serve-examples.mjs"
  );
  const server = createExampleServer();
  await new Promise((resolve) => server.listen(0, "0.0.0.0", resolve));
  let browser;
  try {
    const executablePath =
      process.env.BEOWNIR_CHROMIUM ||
      (await (
        require("@sparticuz/chromium").default || require("@sparticuz/chromium")
      ).executablePath());
    browser = await chromium.launch({
      executablePath,
      args: ["--no-sandbox", "--disable-gpu"],
    });
    const page = await browser.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      "http://127.0.0.1:" + server.address().port + "/beownir-final/examples/",
    );
    assert.equal(
      await page.evaluate(() => typeof BeownirKernel?.create),
      "function",
    );
    await page.evaluate(() => {
      window.readyEvents = [];
      addEventListener("beyoneer:ready", (event) =>
        readyEvents.push(event.detail.phase),
      );
      window.k = BeownirKernel.create({ autostart: false });
      window.receive = k._receive.bind(k);
      k._receive = (msg) => {
        if (msg.type === "ready") window.held = msg;
        else receive(msg);
      };
      k.start();
    });
    const boot = page.locator("[data-beownir-boot]");
    await boot.getByText("Powered by Beyoneer.xyz").waitFor();
    assert.equal(await boot.locator("canvas").getAttribute("width"), "40");
    await page.waitForFunction(() => Boolean(window.held));
    assert.equal(await page.evaluate(() => readyEvents.length), 0);
    const before = await boot.locator(".pct").textContent();
    assert.notEqual(before, "100%");
    // No simulated timer may declare readiness while the real message is held.
    await page.waitForTimeout(1200);
    assert.equal(await boot.locator(".pct").textContent(), before);
    await page.evaluate(async () => {
      receive(held);
      await k.whenReady();
    });
    assert.equal(
      await boot.count(),
      0,
      "ready removes the overlay and its interaction interception",
    );
    assert.deepEqual(await page.evaluate(() => readyEvents), ["container"]);
    const result = await page.evaluate(() =>
      k.run('node -e "console.log(6*7)"'),
    );
    assert.equal(result.code, 0);
    assert.ok(result.stdout.includes("42"));
    console.log(
      "PASS: prefixed example loads relative SDK; supplied logo/footer, real readiness gate, stable stage progress, and terminal execution",
    );

    await page.evaluate(() => {
      k.destroy();
      window.bad = BeownirKernel.create({ autostart: false });
      bad.start();
      bad._fail(new Error("Blocked worker <unsafe>"));
    });
    await boot
      .getByRole("alert")
      .filter({ hasText: "Blocked worker <unsafe>" })
      .waitFor();
    assert.equal(await page.evaluate(() => readyEvents.length), 1);
    await boot.getByRole("button", { name: "Dismiss" }).click();
    assert.equal(await boot.count(), 0);
    await page.evaluate(() => {
      bad.destroy();
      window.cancelled = BeownirKernel.create();
      cancelled.stop();
    });
    assert.equal(
      await boot.count(),
      0,
      "stopping during boot removes the screen",
    );
    await page.evaluate(async () => {
      cancelled.destroy();
      window.headless = BeownirKernel.create({ loading: false });
      await headless.whenReady();
    });
    assert.equal(await boot.count(), 0, "host applications can opt out");
    await page.evaluate(() => headless.destroy());
    console.log(
      "PASS: errors remain visible without false ready events; dismiss, stop, destroy, and host opt-out clean up",
    );

    const offlineHtml = await page.evaluate(() =>
      BeownirBootScreen.offlineDocument(),
    );
    const offline = await browser.newPage();
    await offline.setContent(offlineHtml);
    await offline
      .locator("[data-beownir-boot]")
      .getByRole("alert")
      .filter({ hasText: "Offline and no cached workspace" })
      .waitFor();
    await offline
      .locator("[data-beownir-boot]")
      .getByText("Powered by Beyoneer.xyz")
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS: service-worker offline fallback renders the same component with an honest reconnect error",
    );
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
