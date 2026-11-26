import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { AppHost } from "../../../src/host/AppHost";
import { DocumentSession } from "../../../src/kernel/application/DocumentSession";
import { DocumentStore } from "../../../src/kernel/application/DocumentStore";
import { Cli } from "../../../src/kernel/cli/Cli";
import { CommandRegistry } from "../../../src/kernel/cli/CommandRegistry";
import { EditorError } from "../../../src/kernel/domain/EditorError";
import { DirCommandProvider } from "../src/DirCommandProvider";
import type { DirectoryEntry, DirectoryReader } from "../src/DirectoryReader";
import { NodeFsDirectoryAdapter } from "../src/NodeFsDirectoryAdapter";

class UnusedStore extends DocumentStore {
  override read(): never { throw new EditorError("unused"); }
  override write(): void { /* unused */ }
}

class StubDirectoryReader implements DirectoryReader {
  private entries: readonly DirectoryEntry[] = [];
  private shouldFail = false;

  setEntries(entries: readonly DirectoryEntry[]): void {
    this.entries = entries;
    this.shouldFail = false;
  }

  setFail(fail: boolean): void {
    this.shouldFail = fail;
  }

  readEntries(): readonly DirectoryEntry[] {
    if (this.shouldFail) throw new Error("EACCES: permission denied");
    return this.entries;
  }
}

test("dir command logic works independently with a DirectoryReader test double", () => {
  const reader = new StubDirectoryReader();
  const session = new DocumentSession(new UnusedStore());
  const registry = new CommandRegistry(session, undefined, undefined, undefined, "/virtual/work");
  registry.register(new DirCommandProvider(reader));
  const cli = new Cli(session, registry);

  // 未初始化 SVG 文档时可用
  reader.setEntries([]);
  assert.equal(cli.execute("dir"), "(empty directory)");

  // 混合文件、目录、隐藏项、. / .. 及符号链接，验证分组与稳定排序
  reader.setEntries([
    { name: "z.svg", kind: "file" },
    { name: ".", kind: "dir" },
    { name: "..", kind: "dir" },
    { name: "plugins", kind: "dir" },
    { name: ".hidden-file", kind: "file" },
    { name: "docs", kind: "dir" },
    { name: ".git", kind: "dir" },
    { name: "demo.svg", kind: "file" },
    { name: "latest.svg", kind: "link" },
  ]);

  const expected = [
    "[DIR]  .git",
    "[DIR]  docs",
    "[DIR]  plugins",
    "[FILE]  .hidden-file",
    "[FILE]  demo.svg",
    "[FILE]  z.svg",
    "[LINK]  latest.svg",
  ].join("\n");
  assert.equal(cli.execute("dir"), expected);

  // 颠倒输入顺序，输出必须完全稳定
  reader.setEntries([
    { name: "latest.svg", kind: "link" },
    { name: "demo.svg", kind: "file" },
    { name: ".git", kind: "dir" },
    { name: "docs", kind: "dir" },
    { name: ".hidden-file", kind: "file" },
    { name: "plugins", kind: "dir" },
    { name: "z.svg", kind: "file" },
  ]);
  assert.equal(cli.execute("dir"), expected);

  // 读取失败输出指定错误，且随后仍可执行其他命令
  reader.setFail(true);
  assert.throws(() => cli.execute("dir"), { message: "cannot read directory: /virtual/work" });
  reader.setEntries([{ name: "recovered.svg", kind: "file" }]);
  assert.equal(cli.execute("dir"), "[FILE]  recovered.svg");

  // 拒绝额外参数
  assert.throws(() => cli.execute("dir subdir"), /invalid arguments/);
});

test("dir works with real NodeFsDirectoryAdapter on temporary directories and preserves document/history", () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dir-real-"));
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dir-empty-"));
  const otherDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dir-other-"));
  try {
    fs.mkdirSync(path.join(workDir, "docs"));
    fs.mkdirSync(path.join(workDir, ".hidden-dir"));
    fs.writeFileSync(path.join(workDir, "package.json"), "{}");
    fs.writeFileSync(path.join(workDir, ".env"), "A=1");
    fs.writeFileSync(path.join(workDir, "demo.svg"), "<svg/>");

    // 验证真实适配器直接读取
    const adapter = new NodeFsDirectoryAdapter();
    const entries = adapter.readEntries(workDir);
    assert.equal(entries.length, 5);

    // 验证空目录与不存在目录
    const emptyApp = new AppHost().create({ workingDirectory: emptyDir });
    assert.equal(emptyApp.cli.execute("dir"), "(empty directory)");
    const missingApp = new AppHost().create({ workingDirectory: path.join(workDir, "nonexistent") });
    assert.throws(() => missingApp.cli.execute("dir"), { message: `cannot read directory: ${path.join(workDir, "nonexistent")}` });

    // 验证代码装配与配置装配对同一固定目录输出逐字节一致
    const configPath = path.resolve("plugins.config.json");
    const codeApp = new AppHost().create({ workingDirectory: workDir });
    const configApp = new AppHost().create({ workingDirectory: workDir, configPath });
    const outA = codeApp.cli.execute("dir");
    const outB = configApp.cli.execute("dir");
    assert.equal(outA, outB);
    assert.equal(outA, [
      "[DIR]  .hidden-dir",
      "[DIR]  docs",
      "[FILE]  .env",
      "[FILE]  demo.svg",
      "[FILE]  package.json",
    ].join("\n"));

    // 验证已有文档时 read/save 不改变 dir 工作目录，且 dir 成功/失败均不改变文档及 undo/redo 历史
    const externalSvg = path.join(otherDir, "saved.svg");
    codeApp.cli.execute("init 400 300");
    codeApp.cli.execute("create rect r1 0 0 10 10");
    codeApp.cli.execute("move r1 5 5");
    codeApp.cli.execute("undo");
    const beforeSvg = codeApp.session.requireDocument().toSvg();
    const beforeHistory = codeApp.session.historyCounts;
    assert.equal(codeApp.cli.execute("dir"), outA);
    assert.equal(codeApp.session.requireDocument().toSvg(), beforeSvg);
    assert.deepEqual(codeApp.session.historyCounts, beforeHistory);

    codeApp.cli.execute(`save "${externalSvg}"`);
    assert.equal(codeApp.cli.execute("dir"), outA);
    assert.throws(() => codeApp.cli.execute("undo"), /io command/);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.rmSync(emptyDir, { recursive: true, force: true });
    fs.rmSync(otherDir, { recursive: true, force: true });
  }
});
