import test from "node:test";
import assert from "node:assert/strict";
import { loadRuntime } from "./helpers/runtime.mjs";

test("npm scripts resolve nearest manifest, run hooks from package root, and restore shell environment", async () => {
  const rt = loadRuntime({ keep: true });
  const setup = await rt.run("mkdir -p /project/packages/app/src");
  assert.equal(setup.code, 0);
  rt.FS["/project/packages/app/package.json"] = {
    c: JSON.stringify({
      name: "@test/app",
      version: "2.3.4",
      scripts: {
        predev: "node hook.cjs",
        dev: "node main.cjs",
        postdev: "node hook.cjs",
      },
    }),
  };
  rt.FS["/project/packages/app/hook.cjs"] = {
    c: "console.log('HOOK', process.env.npm_lifecycle_event, process.cwd()); process.env.LEAK='bad';",
  };
  rt.FS["/project/packages/app/main.cjs"] = {
    c: "console.log(JSON.stringify({cwd:process.cwd(),init:process.env.INIT_CWD,name:process.env.npm_package_name,version:process.env.npm_package_version,event:process.env.npm_lifecycle_event,script:process.env.npm_lifecycle_script,pkg:process.env.npm_package_json,path:process.env.PATH,leak:process.env.LEAK||null,args:process.argv.slice(2)}));",
  };
  await rt.run("cd /project/packages/app/src");
  const result = await rt.run('npm run dev -- "argument with spaces"');
  assert.equal(result.code, 0, result.output);
  assert.match(result.stdout, /HOOK predev \/project\/packages\/app/);
  assert.match(result.stdout, /HOOK postdev \/project\/packages\/app/);
  const data = JSON.parse(
    result.stdout.split("\n").find((line) => line.startsWith("{")),
  );
  assert.equal(data.cwd, "/project/packages/app");
  assert.equal(data.init, "/project/packages/app/src");
  assert.equal(data.name, "@test/app");
  assert.equal(data.event, "dev");
  assert.equal(data.script, "node main.cjs");
  assert.equal(data.version, "2.3.4");
  assert.equal(data.pkg, "/project/packages/app/package.json");
  assert.ok(data.path.startsWith("/project/packages/app/node_modules/.bin:"));
  assert.equal(data.leak, null);
  assert.deepEqual(data.args, ["argument with spaces"]);
  assert.equal(
    (await rt.run("pwd")).stdout.trim(),
    "/project/packages/app/src",
  );
  assert.equal(rt.processObj.env.npm_lifecycle_event, undefined);
  assert.equal(rt.processObj.env.LEAK, undefined);
});

test("failed pre-script stops lifecycle and restores cwd/environment", async () => {
  const rt = loadRuntime({ keep: true });
  rt.FS["/project/package.json"] = {
    c: JSON.stringify({
      scripts: {
        pretest: "false",
        test: "echo SHOULD_NOT_RUN",
        posttest: "echo SHOULD_NOT_RUN",
      },
    }),
  };
  const result = await rt.run("npm test");
  assert.equal(result.code, 1);
  assert.doesNotMatch(result.stdout, /SHOULD_NOT_RUN/);
  assert.equal(rt.processObj.env.npm_lifecycle_event, undefined);
  assert.equal((await rt.run("pwd")).stdout.trim(), "/project");
});

test("optional npm scripts and shell discovery return honest statuses", async () => {
  const rt = loadRuntime({ keep: true });
  assert.equal((await rt.run("npm run --if-present missing")).code, 0);
  assert.match((await rt.run("which runtime")).stdout, /runtime/);
  assert.match((await rt.run("which ls")).stdout, /ls/);
  assert.equal((await rt.run("which definitely_missing")).code, 1);
  const doctor = await rt.run("runtime doctor --json");
  const report = JSON.parse(doctor.stdout);
  assert.equal(report.nativeNode, false);
  assert.equal(report.nativeAddons, false);
  assert.equal(report.externalRawSockets, false);
});
