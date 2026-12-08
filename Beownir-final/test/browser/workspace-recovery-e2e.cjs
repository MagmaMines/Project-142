/* Real Chromium IndexedDB/CAS/recovery + canonical VFS backup, write acks,
 * command bounds/cancellation. Does not claim power-loss durability. */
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
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    const url = "http://127.0.0.1:" + server.address().port + "/examples/";
    await page.goto(url);
    const initial = await page.evaluate(async () => {
      const store = (window.store = new BeownirKernel.WorkspaceStore({
        name: "recovery-e2e",
      }));
      const kernel = (window.k = BeownirKernel.create({ loading: false }));
      await kernel.whenReady();
      await kernel.writeFile("note.txt", "first नमस्ते");
      await kernel.writeFileBytes("data.bin", new Uint8Array([0, 128, 255]));
      await kernel.run(
        "node -e \"require('fs').writeFileSync('/project/worker.txt','WORKER_COMMITTED')\"",
      );
      const backup = await kernel.createWorkspaceBackup();
      const saved = await store.save("demo", backup, { expectedRevision: 0 });
      const detached = kernel.files;
      detached["/project/note.txt"].c = "must not mutate kernel mirror";
      if (kernel.readFile("note.txt") !== "first नमस्ते")
        throw new Error("Mirror alias");
      try {
        await kernel.restoreWorkspace(backup);
        throw new Error("restore allowed while live");
      } catch (e) {
        if (e.code !== "ERR_WORKSPACE_BUSY") throw e;
      }
      return {
        saved,
        worker: backup.files["/project/worker.txt"].c,
        binary: backup.files["/project/data.bin"].c,
      };
    });
    assert.equal(initial.saved.revision, 1);
    assert.equal(initial.worker, "WORKER_COMMITTED");
    assert.equal(initial.binary, "__BEOWNIR_WASM64__:AID/");
    await page.reload();
    const restored = await page.evaluate(async () => {
      const store = (window.store = new BeownirKernel.WorkspaceStore({
        name: "recovery-e2e",
      }));
      const record = await store.load("demo");
      const kernel = (window.k = BeownirKernel.create({
        loading: false,
        autostart: false,
      }));
      await kernel.restoreWorkspace(record.backup);
      await kernel.start();
      const output = await kernel.run("cat worker.txt");
      return {
        revision: record.revision,
        note: kernel.readFile("note.txt"),
        bytes: Array.from(kernel.readFileBytes("data.bin")),
        output: output.stdout,
      };
    });
    assert.equal(restored.revision, 1);
    assert.equal(restored.note, "first नमस्ते");
    assert.deepEqual(restored.bytes, [0, 128, 255]);
    assert.ok(restored.output.includes("WORKER_COMMITTED"));
    console.log(
      "PASS: canonical worker VFS checkpoint + binary/Unicode integrity, actual host reload, restore and command execution",
    );

    const other = await context.newPage();
    await other.goto(url);
    await other.evaluate(async () => {
      window.store = new BeownirKernel.WorkspaceStore({ name: "recovery-e2e" });
      window.old = await store.load("demo");
    });
    await page.evaluate(async () => {
      await k.writeFile("note.txt", "second");
      const backup = await k.createWorkspaceBackup();
      await store.save("demo", backup, { expectedRevision: 1 });
    });
    const conflict = await other.evaluate(async () => {
      try {
        await store.save("demo", old.backup, {
          expectedRevision: old.revision,
        });
        return "bad";
      } catch (e) {
        return e.code;
      }
    });
    assert.equal(conflict, "ERR_WORKSPACE_CONFLICT");
    const status = await page.evaluate(async () => {
      const previous = await store.load("demo", { generation: "previous" });
      // Force an aborted IDB transaction after a put, then prove old data won.
      try {
        await store._transaction("readwrite", (s, done, abort) => {
          s.put({ invalid: true }, "demo");
          abort(new Error("injected abort"));
        });
      } catch {}
      const current = await store.load("demo");
      return {
        previous: previous.backup.files["/project/note.txt"].c,
        current: current.backup.files["/project/note.txt"].c,
        revision: current.revision,
      };
    });
    assert.deepEqual(status, {
      previous: "first नमस्ते",
      current: "second",
      revision: 2,
    });
    const recovery = await page.evaluate(async () => {
      await store._transaction("readwrite", (s, done) => {
        const r = s.get("demo");
        r.onsuccess = () => {
          const row = r.result;
          row.current.files["/project/note.txt"].c = "CORRUPTED";
          s.put(row, "demo");
          done(true);
        };
      });
      let code;
      try {
        await store.load("demo");
      } catch (e) {
        code = e.code;
      }
      const previous = await store.load("demo", { generation: "previous" });
      await store.save("demo", previous.backup, {
        expectedRevision: previous.revision,
      });
      return {
        code,
        restored: (await store.load("demo")).backup.files["/project/note.txt"]
          .c,
      };
    });
    assert.deepEqual(recovery, {
      code: "ERR_WORKSPACE_INTEGRITY",
      restored: "first नमस्ते",
    });
    await page.evaluate(() => store.remove("demo", { expectedRevision: 3 }));
    const tombstone = await page.evaluate(() => store.load("demo"));
    assert.equal(tombstone.deleted, true);
    assert.equal(tombstone.revision, 4);
    const stale = await other.evaluate(async () => {
      try {
        await store.save("demo", old.backup, { expectedRevision: 1 });
        return "bad";
      } catch (e) {
        return e.code;
      }
    });
    assert.equal(stale, "ERR_WORKSPACE_CONFLICT");
    console.log(
      "PASS: independent-tab stale writer rejected, previous generation, transaction abort rollback, corrupt-current detection and explicit recovery; delete tombstone prevents stale resurrection",
    );

    const httpAudit = await page.evaluate(async () => {
      k.destroy();
      window.k = BeownirKernel.create({ loading: false });
      await k.whenReady();
      const timers = await k.run(`node -e "(async()=>{const t=require('timers/promises');for await(const value of t.setInterval(60,'tick')){console.log(value);break;}const c=new AbortController();const p=t.setTimeout(60000,null,{signal:c.signal});c.abort();try{await p;}catch(e){console.log(e.code);}})()"`);
      if (timers.code !== 0 || !timers.stdout.includes('tick') || !timers.stdout.includes('ABORT_ERR')) throw new Error('Child promise timer tracking/cancellation failed: ' + JSON.stringify(timers));
      await k.writeFile('http-audit.cjs', "require('http').createServer((req,res)=>{if(req.url==='/ok')res.end('healthy');}).listen(3987);");
      await k.run('node http-audit.cjs &');
      await k.waitForServer(3987, { path: '/ok', timeoutMs: 10000 });
      const start = Date.now();
      let timedOut = 0;
      // More requests than the frame's pending-route cap: expired requests
      // must release both host and frame entries, not just reject a Promise.
      for (let i = 0; i < 270; i++) {
        try { await k.http('http://localhost:3987/hang', { timeoutMs: 5 }); }
        catch (error) { if (error.code !== 'ETIMEDOUT') throw error; timedOut++; }
      }
      const controller = new AbortController();
      const pending = k.http('http://localhost:3987/hang', { signal: controller.signal });
      setTimeout(() => controller.abort(), 10);
      let abort;
      try { await pending; } catch (error) { abort = error.code; }
      let waitTimeout;
      try { await k.waitForServer(3987, { path: '/hang', timeoutMs: 30 }); }
      catch (error) { waitTimeout = error.code; }
      return { timedOut, abort, waitTimeout, pending: k._pendingHttp.size, elapsed: Date.now() - start, body: (await k.http('http://localhost:3987/ok')).body };
    });
    assert.equal(httpAudit.timedOut, 270);
    assert.equal(httpAudit.abort, 'ABORT_ERR');
    assert.equal(httpAudit.waitTimeout, 'ETIMEDOUT');
    assert.equal(httpAudit.pending, 0);
    assert.equal(httpAudit.body, 'healthy');
    assert.ok(httpAudit.elapsed < 15000);
    console.log('PASS: HTTP deadlines/abort release more than 256 frame routes, total waitForServer deadline, kernel remains healthy');

    const hardening = await page.evaluate(async () => {
      k.destroy();
      window.k = BeownirKernel.create({
        loading: false,
        limits: { bytes: 2048, perFile: 128, entries: 20 },
      });
      await k.whenReady();
      await k.writeFile("safe.txt", "old");
      let quota;
      try {
        await k.writeFile("safe.txt", "x".repeat(129));
      } catch (e) {
        quota = e.code;
      }
      const captured = await k.run("node -e \"console.log('x'.repeat(100))\"", {
        maxOutputChars: 8,
      });
      const doctor = await k.run("runtime doctor --json");
      const report = k.diagnostics();
      let timeout;
      try {
        await k.run('node -e "while(true){}"', { timeoutMs: 100 });
      } catch (e) {
        timeout = e.code;
      }
      return {
        quota,
        safe: k.readFile("safe.txt"),
        captured,
        doctor: JSON.parse(doctor.stdout),
        report,
        timeout,
        state: k.state,
      };
    });
    assert.equal(hardening.quota, "EFBIG");
    assert.equal(hardening.safe, "old");
    assert.equal(hardening.captured.stdout.length, 8);
    assert.equal(hardening.captured.outputTruncated, true);
    assert.equal(hardening.doctor.nativeAddons, false);
    assert.equal(hardening.report.support.nativeAddons, false);
    assert.equal(hardening.timeout, "ETIMEDOUT");
    assert.equal(hardening.state, "stopped");
    await page.evaluate(async () => {
      await k.start();
      const controller = new AbortController();
      const running = k.run('node -e "while(true){}"', {
        signal: controller.signal,
      });
      setTimeout(() => controller.abort("user cancelled"), 100);
      try {
        await running;
        throw new Error("not cancelled");
      } catch (e) {
        if (e.code !== "ABORT_ERR" || k.state !== "stopped") throw e;
      }
      k.destroy();
    });
    console.log(
      "PASS: rejected oversized write leaves mirror unchanged; bounded captured output, structured doctor/API diagnostics, timeout and AbortSignal stop execution",
    );
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
