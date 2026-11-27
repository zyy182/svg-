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

  reader.setEntries([]);
  assert.equal(cli.execute("dir"), "(empty directory)");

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
    { name: "pipe.sock", kind: "other" },
  ]);

  const expected = [
    "[DIR]  .git",
    "[DIR]  docs",
    "[DIR]  plugins",
    "[FILE]  .hidden-file",
    "[FILE]  demo.svg",
    "[FILE]  z.svg",
    "[LINK]  latest.svg",
    "[OTHER]  pipe.sock",
  ].join("\n");
  assert.equal(cli.execute("dir"), expected);

  // 颠倒输入顺序，输出必须完全稳定
  reader.setEntries([
    { name: "pipe.sock", kind: "other" },
    { name: "latest.svg", kind: "link" },
    { name: "demo.svg", kind: "file" },
    { name: ".git", kind: "dir" },
    { name: "docs", kind: "dir" },
    { name: ".hidden-file", kind: "file" },
    { name: "plugins", kind: "dir" },
    { name: "z.svg", kind: "file" },
  ]);
  assert.equal(cli.execute("dir"), expected);

  reader.setFail(true);
  assert.throws(() => cli.execute("dir"), { message: "cannot read directory: /virtual/work" });
  reader.setEntries([{ name: "recovered.svg", kind: "file" }]);
  assert.equal(cli.execute("dir"), "[FILE]  recovered.svg");

  assert.throws(() => cli.execute("dir subdir"), /invalid arguments/);
});

test("NodeFsDirectoryAdapter supports injected Adaptee and handles real files, directories, symlinks, dangling links and ENOTDIR", () => {
  // 1. 验证适配器可注入自定义底层原语（分类 other 及异常封装）
  const fakeDirent = {
    name: "fifo",
    isSymbolicLink: () => false,
    isDirectory: () => false,
    isFile: () => false,
  } as fs.Dirent;
  const customAdapter = new NodeFsDirectoryAdapter(() => [fakeDirent]);
  assert.deepEqual(customAdapter.readEntries("/mock"), [{ name: "fifo", kind: "other" }]);

  // 2. 真实临时目录集成测试（含普通目录、隐藏项、文件/目录/悬空符号链接、ENOTDIR）
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dir-real-"));
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dir-empty-"));
  const otherDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-dir-other-"));
  try {
    fs.mkdirSync(path.join(workDir, "docs"));
    fs.mkdirSync(path.join(workDir, ".hidden-dir"));
    fs.writeFileSync(path.join(workDir, "package.json"), "{}");
    fs.writeFileSync(path.join(workDir, ".env"), "A=1");
    fs.writeFileSync(path.join(workDir, "demo.svg"), "<svg/>");

    let hasSymlinks = false;
    try {
      fs.symlinkSync(path.join(workDir, "demo.svg"), path.join(workDir, "link-file.svg"));
      fs.symlinkSync(path.join(workDir, "docs"), path.join(workDir, "link-dir"));
      fs.symlinkSync(path.join(workDir, "nonexistent-target"), path.join(workDir, "link-dangling"));
      hasSymlinks = true;
    } catch {
      // Windows 无符号链接权限时安全跳过 symlink 项，其余真实断言照常执行
    }

    const emptyApp = new AppHost().create({ workingDirectory: emptyDir });
    assert.equal(emptyApp.cli.execute("dir"), "(empty directory)");

    // 不存在目录与普通文件（ENOTDIR）均统一报 cannot read directory: <path>
    const missingPath = path.join(workDir, "nonexistent");
    const missingApp = new AppHost().create({ workingDirectory: missingPath });
    assert.throws(() => missingApp.cli.execute("dir"), { message: `cannot read directory: ${missingPath}` });
    const fileAsDir = path.join(workDir, "demo.svg");
    const notDirApp = new AppHost().create({ workingDirectory: fileAsDir });
    assert.throws(() => notDirApp.cli.execute("dir"), { message: `cannot read directory: ${fileAsDir}` });

    // 代码装配与配置装配输出逐字节一致
    const configPath = path.resolve("plugins.config.json");
    const codeApp = new AppHost().create({ workingDirectory: workDir });
    const configApp = new AppHost().create({ workingDirectory: workDir, configPath });
    const outA = codeApp.cli.execute("dir");
    const outB = configApp.cli.execute("dir");
    assert.equal(outA, outB);

    const expectedLines = [
      "[DIR]  .hidden-dir",
      "[DIR]  docs",
      "[FILE]  .env",
      "[FILE]  demo.svg",
      "[FILE]  package.json",
      ...(hasSymlinks ? ["[LINK]  link-dangling", "[LINK]  link-dir", "[LINK]  link-file.svg"] : []),
    ];
    assert.equal(outA, expectedLines.join("\n"));

    // 已有文档时 read/save 不改变 dir 工作目录，且 dir 不影响文档与 undo/redo 历史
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
