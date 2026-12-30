import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { main, validateMetadata } from "./check_core_first.mjs";

const REGISTRY_SOURCE = "registry+https://github.com/rust-lang/crates.io-index";

/** CLI 直接执行带 Node shebang 的 Cargo 测试替身，需要 POSIX 主机。 */
const posixOnly = { skip: process.platform === "win32" };

function dependency(name, { kind = null, optional = false, target = null, rename = null, dependencyPath = null, source = REGISTRY_SOURCE } = {}) {
  return { name, kind, optional, target, rename, path: dependencyPath, source };
}

function workspaceDependency(name, options = {}) {
  return dependency(name, { ...options, dependencyPath: `/fixture/${name}`, source: null });
}

function packageFixture(name, { packageDependencies = [], library = false } = {}) {
  return {
    id: `path+file:///fixture/${name}#0.1.0`,
    name,
    manifest_path: `/fixture/${name}/Cargo.toml`,
    dependencies: packageDependencies,
    targets: [{ kind: [library ? "lib" : "bin"] }],
  };
}

function metadata(...packages) {
  return { packages, workspace_members: packages.map((item) => String(item.id)) };
}

function captureOutput(callback) {
  let stdout = "";
  let stderr = "";
  const stdoutWrite = process.stdout.write;
  const stderrWrite = process.stderr.write;
  process.stdout.write = (chunk) => { stdout += String(chunk); return true; };
  process.stderr.write = (chunk) => { stderr += String(chunk); return true; };
  try { return { code: callback(), stdout, stderr }; }
  finally { process.stdout.write = stdoutWrite; process.stderr.write = stderrWrite; }
}

function runMainJson(...argumentsList) {
  const result = captureOutput(() => main([...argumentsList, "--json"]));
  return { ...result, payload: JSON.parse(result.stdout) };
}

function withTemporaryRoot(callback) {
  const root = mkdtempSync(path.join(tmpdir(), "bifang-core-first-"));
  try { callback(root); } finally { rmSync(root, { recursive: true, force: true }); }
}

function fakeCargo(root, source) {
  const file = path.join(root, "fake-cargo.cjs");
  writeFileSync(file, "#!/usr/bin/env node\n" + source + "\n", { mode: 0o755 });
  return file;
}

function cargoWithMetadata(root, fixture, argumentsFile) {
  return fakeCargo(root, [
    'require("node:fs").writeFileSync(' + JSON.stringify(argumentsFile) + ', process.argv.slice(2).join("\\n") + "\\n");',
    "process.stdout.write(" + JSON.stringify(JSON.stringify(fixture)) + ");",
  ].join("\n"));
}

test("accepts core, adapters, and extra infrastructure", () => {
  const fixture = metadata(
    packageFixture("sample_core", { packageDependencies: [workspaceDependency("sample_infra")], library: true }),
    packageFixture("sample_infra", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
    packageFixture("sample_gui", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  assert.deepEqual(validateMetadata(fixture), []);
});

test("accepts renamed normal core dependency", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core", { rename: "business" })] }),
  );
  assert.deepEqual(validateMetadata(fixture), []);
});

test("recognizes NSH Mixed as a distinct adapter and checks its core boundary", () => {
  const core = packageFixture("sample_core", { library: true });
  const valid = packageFixture("sample_nsh", {
    library: true,
    packageDependencies: [workspaceDependency("sample_core"), dependency("nsh-core")],
  });
  assert.deepEqual(validateMetadata(metadata(core, valid)), []);
  const missingCore = packageFixture("sample_nsh", { library: true, packageDependencies: [dependency("nsh-core")] });
  assert.ok(validateMetadata(metadata(core, missingCore)).some(error => error.includes("必须以非可选")));
});

test("retired TUI adapter fails even alongside a supported adapter", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
    packageFixture("sample_tui", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  assert.ok(validateMetadata(fixture).some((error) => error.includes("TUI adapter 已退役")));
});

/** GPUI 和包装 crate 都是适配器依赖，改名或间接经过基础设施也不能进入 core。 */
test("rejects_gpui_framework_dependencies_reachable_from_core", () => {
  for (const framework of ["gpui", "gpui-pre", "gpui-kit", "gpui-component", "gpui-component-assets"]) {
    const fixture = metadata(
      packageFixture("sample_core", { library: true, packageDependencies: [workspaceDependency("sample_infra")] }),
      packageFixture("sample_infra", { library: true, packageDependencies: [dependency(framework, { rename: "native_ui", kind: "dev", target: "cfg(unix)" })] }),
      packageFixture("sample_gui", { packageDependencies: [workspaceDependency("sample_core"), dependency(framework)] }),
    );
    const errors = validateMetadata(fixture);
    assert.ok(errors.some((error) => error.includes(framework)), `${framework}: ${errors.join("; ")}`);
  }
});

test("rejects missing unconditional core dependency", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [
      workspaceDependency("sample_core", { kind: "dev" }),
      workspaceDependency("sample_core", { target: 'cfg(target_os = "windows")' }),
    ] }),
  );
  assert.ok(validateMetadata(fixture).some((error) => error.includes("必须以非可选")));
});

test("rejects core reverse dependency in any scope", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true, packageDependencies: [
      workspaceDependency("sample_cli", { kind: "dev", target: "cfg(unix)", rename: "test_cli" }),
    ] }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  assert.ok(validateMetadata(fixture).some((error) => error.includes("不得依赖 adapter sample_cli")));
});

test("rejects adapter-to-adapter dependency", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core"), workspaceDependency("sample_mcp", { kind: "dev" })] }),
    packageFixture("sample_mcp", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  assert.ok(validateMetadata(fixture).some((error) => error.includes("不得依赖 adapter sample_mcp")));
});

test("rejects interface framework in core production, build, or dev", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true, packageDependencies: [
      dependency("clap"), dependency("tauri-plugin-shell", { kind: "build" }), dependency("tuirealm", { kind: "dev" }),
    ] }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  const errors = validateMetadata(fixture);
  for (const name of ["clap", "tauri-plugin-shell", "tuirealm"]) {
    assert.ok(errors.some((error) => error.includes(`接口框架 ${name}`)), JSON.stringify(errors));
  }
});

test("rejects interface framework in core dev tests", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true, packageDependencies: [dependency("clap", { kind: "dev" })] }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  assert.ok(validateMetadata(fixture).some((error) => error.includes("接口框架 clap")));
});

test("rejects multiple cores and foreign adapter prefix", () => {
  const multiple = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("other_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  assert.ok(validateMetadata(multiple).some((error) => error.includes("只能包含一个")));
  const foreign = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("other_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  assert.ok(validateMetadata(foreign).some((error) => error.includes("项目标识 sample 不一致")));
});

test("rejects registry crate with same name as workspace core", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [dependency("sample_core")] }),
  );
  assert.ok(validateMetadata(fixture).some((error) => error.includes("workspace 内的 sample_core")));
});

test("rejects transitive interface framework from core", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true, packageDependencies: [workspaceDependency("sample_infra")] }),
    packageFixture("sample_infra", { library: true, packageDependencies: [dependency("tauri")] }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  const errors = validateMetadata(fixture);
  assert.ok(errors.some((error) => error.includes("sample_core -> sample_infra") && error.includes("接口框架 tauri")));
});

test("rejects transitive adapter-to-adapter dependency", () => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_bridge", { library: true, packageDependencies: [workspaceDependency("sample_mcp")] }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core"), workspaceDependency("sample_bridge")] }),
    packageFixture("sample_mcp", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  const errors = validateMetadata(fixture);
  assert.ok(errors.some((error) => error.includes("sample_cli -> sample_bridge -> sample_mcp") && error.includes("不得依赖 adapter sample_mcp")));
});

test("CLI returns zero for isolated Cargo metadata", posixOnly, () => withTemporaryRoot((root) => {
  writeFileSync(path.join(root, "Cargo.toml"), "[workspace]\n");
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  const argumentsFile = path.join(root, "args.txt");
  const cargo = cargoWithMetadata(root, fixture, argumentsFile);
  const result = runMainJson("--workspace-root", root, "--cargo", cargo, "--timeout-seconds", "7");
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.payload, { errors: [], ok: true, toolError: null });
  assert.equal(result.stdout, `${JSON.stringify({ errors: [], ok: true, toolError: null })}\n`);
  const cargoArgs = readFileSync(argumentsFile, "utf8");
  assert.doesNotMatch(cargoArgs, /--locked/);
  assert.match(cargoArgs, /metadata/);
}));

test("CLI passes --locked to Cargo only when the workspace opts in", posixOnly, () => withTemporaryRoot((root) => {
  writeFileSync(path.join(root, "Cargo.toml"), "[workspace]\n[workspace.metadata.bifang-harness]\ndependency-lock-policy = \"tracked\"\n");
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [workspaceDependency("sample_core")] }),
  );
  const argumentsFile = path.join(root, "args.txt");
  const cargo = cargoWithMetadata(root, fixture, argumentsFile);
  const result = runMainJson("--workspace-root", root, "--cargo", cargo);
  assert.equal(result.code, 0, result.stderr);
  assert.match(readFileSync(argumentsFile, "utf8"), /^--locked$/mu);
}));

test("CLI scopes a unified workspace member and follows dependencies into shared crates", posixOnly, () => withTemporaryRoot((temp) => {
  const root = realpathSync(temp);
  const member = path.join(root, "sample");
  mkdirSync(member);
  writeFileSync(path.join(root, "workspace.json"), "{}");
  writeFileSync(path.join(root, "Cargo.toml"), "[workspace]\n");
  const pkg = (directory, name) => ({
    ...packageFixture(name, { library: true }), manifest_path: path.join(root, directory, name, "Cargo.toml"),
  });
  const core = pkg("sample", "sample_core");
  const cli = pkg("sample", "sample_cli");
  const shared = pkg("framework", "toolkit");
  const other = pkg("other", "other_core");
  const edge = target => dependency(target.name, { source: null, dependencyPath: path.dirname(target.manifest_path) });
  cli.dependencies.push(edge(core));
  core.dependencies.push(edge(shared));
  const fixture = { ...metadata(core, cli, shared, other), workspace_root: root,
    metadata: { "bifang-harness": { projects: { sample: {}, other: {} } } } };
  const argsFile = path.join(root, "args.txt");
  const run = selected => runMainJson("--workspace-root", selected, "--cargo", cargoWithMetadata(root, fixture, argsFile));
  assert.deepEqual(run(member).payload, { errors: [], ok: true, toolError: null });
  assert.ok(readFileSync(argsFile, "utf8").split("\n").includes(path.join(root, "Cargo.toml")));
  assert.ok(run(root).payload.errors.some(error => error.includes("other") && error.includes("adapter")));
  shared.dependencies.push(dependency("tauri"));
  assert.ok(run(member).payload.errors.some(error => error.includes("sample_core -> toolkit") && error.includes("tauri")));
}));

test("CLI rejects an invalid lock policy before Cargo runs", posixOnly, () => withTemporaryRoot((root) => {
  writeFileSync(path.join(root, "Cargo.toml"), "[workspace.metadata.bifang-harness]\ndependency-lock-policy = true\n");
  const marker = path.join(root, "cargo-ran");
  const cargo = fakeCargo(root, 'require("node:fs").writeFileSync(' + JSON.stringify(marker) + ', "");');
  const result = runMainJson("--workspace-root", root, "--cargo", cargo);
  assert.equal(result.code, 2);
  assert.match(result.payload.toolError, /dependency-lock-policy/u);
  assert.equal(existsSync(marker), false);
}));

test("CLI returns one for architecture violation", () => withTemporaryRoot((root) => {
  const fixture = metadata(
    packageFixture("sample_core", { library: true }),
    packageFixture("sample_cli", { packageDependencies: [dependency("sample_core")] }),
  );
  const metadataPath = path.join(root, "metadata.json");
  writeFileSync(metadataPath, JSON.stringify(fixture));
  const result = runMainJson("--metadata-file", metadataPath);
  assert.equal(result.code, 1);
  assert.equal(result.payload.ok, false);
  assert.equal(result.payload.toolError, null);
  assert.ok(result.payload.errors.some((item) => item.includes("workspace 内的 sample_core")));
  assert.equal(result.stderr, "");
}));

test("CLI returns two for JSON and Cargo tool failures", () => withTemporaryRoot((root) => {
  const malformed = path.join(root, "metadata.json");
  writeFileSync(malformed, "{");
  let result = runMainJson("--metadata-file", malformed);
  assert.equal(result.code, 2);
  assert.equal(result.payload.ok, false);
  assert.deepEqual(result.payload.errors, []);
  assert.ok(result.payload.toolError);

  result = runMainJson("--timeout-seconds", "0");
  assert.equal(result.code, 2);
  assert.deepEqual(result.payload, { errors: [], ok: false, toolError: "--timeout-seconds 必须为正整数" });

  for (const timeout of ["0x10", "1e2"]) {
    result = runMainJson("--timeout-seconds", timeout);
    assert.equal(result.code, 2);
    assert.deepEqual(result.payload, { errors: [], ok: false, toolError: "--timeout-seconds 必须为正整数" });
  }
}));

test("CLI reports a Cargo timeout as a tool failure", posixOnly, () => withTemporaryRoot((root) => {
  writeFileSync(path.join(root, "Cargo.toml"), "[workspace]\n");
  const cargo = fakeCargo(root, "setTimeout(() => {}, 2000);");
  const result = runMainJson("--workspace-root", root, "--cargo", cargo, "--timeout-seconds", "1");
  assert.equal(result.code, 2);
  assert.deepEqual(result.payload, { errors: [], ok: false, toolError: "cargo metadata 在 1 秒后超时" });
  assert.equal(result.stderr, "");
}));

test("CLI rejects metadata files that are not strict UTF-8", () => withTemporaryRoot((root) => {
  const metadataPath = path.join(root, "metadata.json");
  const prefix = Buffer.from('{"note":"');
  const suffix = Buffer.from('","packages":[],"workspace_members":[]}');
  writeFileSync(metadataPath, Buffer.concat([prefix, Buffer.from([0xff]), suffix]));
  const result = runMainJson("--metadata-file", metadataPath);
  assert.equal(result.code, 2);
  assert.equal(result.payload.ok, false);
  assert.deepEqual(result.payload.errors, []);
  assert.match(result.payload.toolError, /UTF-8|utf-8/i);
  assert.equal(result.stderr, "");
}));
