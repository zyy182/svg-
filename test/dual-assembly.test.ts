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

test("Method A (code assembly) and Method B (config assembly) produce byte-identical outputs across all transcripts", () => {
  const fixedWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dual-assembly-cwd-"));
  try {
    // 准备内容固定的工作目录供 dir 验证，测试过程中绝不往此目录写入日志
    fs.mkdirSync(path.join(fixedWorkDir, "docs"));
    fs.mkdirSync(path.join(fixedWorkDir, "plugins"));
    fs.mkdirSync(path.join(fixedWorkDir, ".hidden"));
    fs.writeFileSync(path.join(fixedWorkDir, "demo.svg"), "<svg/>");
    fs.writeFileSync(path.join(fixedWorkDir, "package.json"), "{}");

    const transcripts = [
      path.join(repoRoot, "doc", "transcript", "cli-1.txt"),
      path.join(repoRoot, "doc", "transcript", "cli-box.txt"),
      path.join(repoRoot, "doc", "transcript", "cli-commands.txt"),
    ];

    for (const transcriptPath of transcripts) {
      const inputText = fs.readFileSync(transcriptPath, "utf8");
      const resA = runCliProcess([], inputText, fixedWorkDir);
      const resB = runCliProcess(["--config", rootConfig], inputText, fixedWorkDir);

      assert.equal(resA.status, resB.status, `${path.basename(transcriptPath)} exit code mismatch`);
      assert.equal(resA.stdout, resB.stdout, `${path.basename(transcriptPath)} stdout mismatch`);
      assert.equal(resA.stderr, resB.stderr, `${path.basename(transcriptPath)} stderr mismatch`);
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

test("Disabling optional plugins reproduces Phase 1 final tag output byte-for-byte", () => {
  const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), "svg-phase1-final-compat-"));
  try {
    const finalDir = path.join(tempBase, "final-repo");
    fs.mkdirSync(finalDir);

    // 从只读 Git tag final 导出干净的 Phase 1 源码并编译（不修改任何 tag）
    const archive = spawnSync("git", ["archive", "final"], { cwd: repoRoot });
    assert.equal(archive.status, 0, "git archive final failed");
    const extract = spawnSync("tar", ["-x", "-C", finalDir], { input: archive.stdout });
    assert.equal(extract.status, 0, "tar extract failed");

    // 复用当前仓库已安装的 node_modules 离线编译 final 源码
    fs.symlinkSync(path.join(repoRoot, "node_modules"), path.join(finalDir, "node_modules"), "dir");
    const tscBin = path.join(repoRoot, "node_modules", "typescript", "bin", "tsc");
    const build = spawnSync(process.execPath, [tscBin, "-p", path.join(finalDir, "tsconfig.json")], {
      cwd: finalDir,
      encoding: "utf8",
    });
    assert.equal(build.status, 0, `final build failed: ${build.stderr}`);

    const cli1Input = fs.readFileSync(path.join(repoRoot, "doc", "transcript", "cli-1.txt"), "utf8");
    const finalRes = spawnSync(process.execPath, [path.join(finalDir, "dist", "src", "main.js")], {
      input: cli1Input,
      encoding: "utf8",
      cwd: repoRoot,
    });
    const phase2BaselineRes = runCliProcess(["--config", emptyConfig], cli1Input, repoRoot);

    assert.equal(phase2BaselineRes.status, finalRes.status, "exit status differs from final");
    assert.equal(phase2BaselineRes.stdout, finalRes.stdout, "stdout differs from final");
    assert.equal(phase2BaselineRes.stderr, finalRes.stderr, "stderr differs from final");
  } finally {
    fs.rmSync(tempBase, { recursive: true, force: true });
  }
});
