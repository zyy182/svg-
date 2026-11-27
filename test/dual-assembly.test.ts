import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const repoRoot = path.resolve(".");
const mainEntry = path.join(repoRoot, "dist", "src", "main.js");
const rootConfig = path.join(repoRoot, "plugins.config.json");
const emptyConfig = path.join(repoRoot, "doc", "transcript", "plugins.empty.json");

function runCliProcess(args: readonly string[], inputText: string, cwd: string) {
  return spawnSync(process.execPath, [mainEntry, ...args], {
    input: inputText,
    encoding: "utf8",
    cwd,
  });
}

test("Method A (code assembly) and Method B (config assembly) produce byte-identical outputs matching expected baselines", () => {
  const fixedWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dual-assembly-cwd-"));
  try {
    // 准备内容固定的工作目录供 dir 验证，测试过程中绝不往此目录写入日志
    fs.mkdirSync(path.join(fixedWorkDir, "docs"));
    fs.mkdirSync(path.join(fixedWorkDir, "plugins"));
    fs.mkdirSync(path.join(fixedWorkDir, ".hidden"));
    fs.writeFileSync(path.join(fixedWorkDir, "demo.svg"), "<svg/>");
    fs.writeFileSync(path.join(fixedWorkDir, "package.json"), "{}");

    const cases: readonly { readonly name: string; readonly cwd: string; readonly checkExpected: boolean }[] = [
      { name: "cli-1", cwd: repoRoot, checkExpected: false },
      { name: "cli-box", cwd: repoRoot, checkExpected: true },
      { name: "cli-commands", cwd: fixedWorkDir, checkExpected: true },
    ];

    for (const item of cases) {
      const inputPath = path.join(repoRoot, "doc", "transcript", `${item.name}.txt`);
      const inputText = fs.readFileSync(inputPath, "utf8");
      const resA = runCliProcess([], inputText, item.cwd);
      const resB = runCliProcess(["--config", rootConfig], inputText, item.cwd);

      assert.equal(resA.status, resB.status, `${item.name} exit code mismatch`);
      assert.equal(resA.stdout, resB.stdout, `${item.name} stdout mismatch`);
      assert.equal(resA.stderr, resB.stderr, `${item.name} stderr mismatch`);

      if (item.checkExpected) {
        const expectedOut = fs.readFileSync(path.join(repoRoot, "doc", "transcript", `${item.name}.expected.stdout.txt`), "utf8");
        const expectedErr = fs.readFileSync(path.join(repoRoot, "doc", "transcript", `${item.name}.expected.stderr.txt`), "utf8");
        assert.equal(resA.stdout, expectedOut, `${item.name} stdout differs from expected baseline`);
        assert.equal(resA.stderr, expectedErr, `${item.name} stderr differs from expected baseline`);
      }
    }

    // 确认固定工作目录内容在测试前后未发生任何变化
    assert.deepEqual(
      fs.readdirSync(fixedWorkDir).sort(),
      [".hidden", "demo.svg", "docs", "package.json", "plugins"],
    );
  } finally {
    fs.rmSync(fixedWorkDir, { recursive: true, force: true });
  }
});

test("Disabling optional plugins reproduces Phase 1 final tag output and expected baseline byte-for-byte", () => {
  const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), "svg-phase1-final-compat-"));
  try {
    const finalDir = path.join(tempBase, "final-repo");
    fs.mkdirSync(finalDir);

    // 从只读 Git tag final 导出干净的 Phase 1 源码并编译（不修改任何 tag）
    const archive = spawnSync("git", ["archive", "final"], { cwd: repoRoot });
    assert.equal(archive.status, 0, "git archive final failed");
    const extract = spawnSync("tar", ["-x", "-C", finalDir], { input: archive.stdout });
    assert.equal(extract.status, 0, "tar extract failed");

    fs.symlinkSync(path.join(repoRoot, "node_modules"), path.join(finalDir, "node_modules"), "dir");
    const tscBin = path.join(repoRoot, "node_modules", "typescript", "bin", "tsc");
    const build = spawnSync(process.execPath, [tscBin, "-p", path.join(finalDir, "tsconfig.json")], {
      cwd: finalDir,
      encoding: "utf8",
    });
    assert.equal(build.status, 0, `final build failed: ${build.stderr}`);

    const cli1Input = fs.readFileSync(path.join(repoRoot, "doc", "transcript", "cli-1.txt"), "utf8");
    const expectedOut = fs.readFileSync(path.join(repoRoot, "doc", "transcript", "cli-1.expected.stdout.txt"), "utf8");
    const expectedErr = fs.readFileSync(path.join(repoRoot, "doc", "transcript", "cli-1.expected.stderr.txt"), "utf8");

    const finalRes = spawnSync(process.execPath, [path.join(finalDir, "dist", "src", "main.js")], {
      input: cli1Input,
      encoding: "utf8",
      cwd: repoRoot,
    });
    const phase2EmptyConfigRes = runCliProcess(["--config", emptyConfig], cli1Input, repoRoot);
    const phase2NoPluginsRes = runCliProcess(["--no-plugins"], cli1Input, repoRoot);

    assert.equal(phase2EmptyConfigRes.status, finalRes.status, "exit status differs from final");
    assert.equal(phase2EmptyConfigRes.stdout, finalRes.stdout, "stdout differs from final");
    assert.equal(phase2EmptyConfigRes.stderr, finalRes.stderr, "stderr differs from final");
    assert.equal(phase2NoPluginsRes.stdout, finalRes.stdout, "--no-plugins stdout differs from final");
    assert.equal(phase2EmptyConfigRes.stdout, expectedOut, "cli-1 stdout differs from saved baseline");
    assert.equal(phase2EmptyConfigRes.stderr, expectedErr, "cli-1 stderr differs from saved baseline");
  } finally {
    fs.rmSync(tempBase, { recursive: true, force: true });
  }
});

test("CLI refuses mutually exclusive --config and --no-plugins flags, isolates Method A/B modules, and matches with options", () => {
  const conflict = runCliProcess(["--config", rootConfig, "--no-plugins"], "help\n", repoRoot);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /^error: usage:/);

  // 验证方式 B 启动时未加载 CodeAssembly 及任何未启用可选插件
  const checkB = spawnSync(
    process.execPath,
    [
      "-e",
      `const { AppHost } = require("./dist/src/host/AppHost");
       new AppHost().create({ configPath: "./doc/transcript/plugins.empty.json" });
       const loaded = Object.keys(require.cache);
       const leaked = loaded.filter(k => /CodeAssembly|shape-box|tree-star|command-stats|command-dir/.test(k));
       if (leaked.length) { console.error(leaked); process.exit(2); }`,
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(checkB.status, 0, `Method B leaked optional modules: ${checkB.stderr}`);

  // 验证方式 A 与方式 B 在传入相同 options（box fill）时输出逐字节一致
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dual-opts-"));
  try {
    const optsConfig = path.join(tmpDir, "opts.json");
    fs.writeFileSync(optsConfig, JSON.stringify({
      plugins: [
        { module: path.join(repoRoot, "plugins/command-stats") },
        { module: path.join(repoRoot, "plugins/command-dir") },
        { module: path.join(repoRoot, "plugins/shape-box"), options: { fill: "#4a90d9" } },
        { module: path.join(repoRoot, "plugins/tree-star") },
      ],
    }));
    const { AppHost } = require(path.join(repoRoot, "dist/src/host/AppHost")) as typeof import("../src/host/AppHost");
    const appA = new AppHost().create({
      workingDirectory: tmpDir,
      pluginOptions: { "@svgframe/plugin-shape-box": { fill: "#4a90d9" } },
    });
    const appB = new AppHost().create({ workingDirectory: tmpDir, configPath: optsConfig });
    const cmds = ['init 800 600', 'create box b1 10 20 100 50 "带选项"', 'tree', 'stats'];
    const outA = cmds.map(c => appA.cli.execute(c)).join("\n");
    const outB = cmds.map(c => appB.cli.execute(c)).join("\n");
    assert.equal(outA, outB);
    assert.match(outA, /fill=#4a90d9/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
