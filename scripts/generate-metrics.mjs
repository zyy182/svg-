#!/usr/bin/env node
/**
 * 自动化代码指标生成脚本：
 * 从 Git 历史（final 标签与当前 HEAD / 工作区）精确计算 CLI 生产代码的文件清单、
 * 三类行数拆分（内核 / 装配处 / 插件）及圈复杂度增量，并单独统计 VSCode 扩展。
 * 排除 node_modules/ 与 dist/。
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outDir = path.join(repoRoot, "docs", "metrics");

function git(args) {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
}

function listFilesAtRef(ref) {
  const out = git(["ls-tree", "-r", "--name-only", ref]);
  return out ? out.split("\n").filter(Boolean) : [];
}

function listCurrentTrackedAndUntrackedTs() {
  const results = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".git") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".ts")) {
        results.push(path.relative(repoRoot, full).split(path.sep).join("/"));
      }
    }
  };
  walk(repoRoot);
  return results.sort();
}

function readAtRef(ref, file) {
  return execFileSync("git", ["show", `${ref}:${file}`], { cwd: repoRoot, encoding: "utf8" });
}

function classifyCliFile(file) {
  if (file.startsWith("vscode-extension/")) return "vscode-extension";
  if (file.startsWith("test/") || /\/test\//.test(file)) return "test";
  if (file.startsWith("plugins/")) return "插件";
  if (file.startsWith("src/host/") || file === "src/main.ts") return "装配处";
  if (file.startsWith("src/")) return "内核";
  return "other";
}

function inferResponsibility(file) {
  const map = new Map([
    ["src/main.ts", "CLI 进程启动入口与参数解析"],
    ["src/host/AppHost.ts", "宿主组合根工厂，装配内核与双模式插件"],
    ["src/host/CodeAssembly.ts", "方式 A 顶层代码装配入口"],
    ["src/host/PluginLoader.ts", "方式 B 配置驱动动态插件加载器"],
    ["src/host/PluginManager.ts", "统一插件激活、清单校验、防重与回滚管理器"],
    ["src/host/StagedPluginContext.ts", "事务性暂存插件注册上下文"],
    ["src/kernel/extension/ShapeProvider.ts", "ShapeProvider 扩展点接口定义"],
    ["src/kernel/extension/CommandProvider.ts", "Command 扩展点接口定义"],
    ["src/kernel/extension/TreeDecorator.ts", "TreeDecorator 扩展点接口定义"],
    ["src/kernel/extension/AttributeHandler.ts", "AttributeHandler 扩展点接口定义"],
    ["src/kernel/extension/SessionEvent.ts", "会话生命周期事件契约"],
    ["src/kernel/extension/PluginContext.ts", "插件上下文与模块导出接口"],
    ["src/kernel/extension/ShapeRegistry.ts", "图形扩展点注册表"],
    ["src/kernel/extension/AttributeHandlerRegistry.ts", "属性处理器注册表与冲突裁决"],
    ["src/kernel/extension/TreeDecoratorRegistry.ts", "树标签装饰器注册表"],
    ["src/kernel/extension/TreeRenderer.ts", "支持标签装饰的结构树渲染器"],
    ["src/kernel/domain/CompositeShape.ts", "容器图形抽象基类与不变量保护钩子"],
    ["src/kernel/domain/Document.ts", "SVG 文档根容器与结构操作"],
    ["src/kernel/domain/Shape.ts", "图形抽象基类与封装状态"],
    ["src/kernel/domain/ShapeContainer.ts", "容器图形接口"],
    ["src/kernel/domain/ValueRules.ts", "数值与 XML 名称校验规则"],
    ["src/kernel/domain/AffineTransform.ts", "SVG 仿射变换解析与复合"],
    ["src/kernel/domain/EditorError.ts", "单行终端领域错误类型"],
    ["src/kernel/cli/CommandRegistry.ts", "纯命令扩展点注册表"],
    ["src/kernel/cli/BuiltinCommandRegistrar.ts", "内置命令注册装配器"],
    ["src/kernel/cli/Cli.ts", "REPL 与脚本执行器"],
    ["src/kernel/cli/Tokenizer.ts", "命令行词法分词器"],
    ["src/kernel/cli/Arguments.ts", "命令参数解析视图"],
    ["src/kernel/infrastructure/SvgCodec.ts", "基于 ShapeRegistry 的 SVG XML 编解码器"],
    ["src/kernel/infrastructure/SvgFileStore.ts", "UTF-8 与原子写文件存储适配器"],
    ["src/kernel/infrastructure/SvgElement.ts", "XML 解析中间节点"],
    ["src/kernel/application/DocumentSession.ts", "会话状态管理与事件派发"],
    ["src/kernel/application/CommandHistory.ts", "Undo/Redo 历史栈与 IO 屏障"],
    ["src/kernel/application/EditCommand.ts", "文档快照事务编辑命令基类"],
    ["src/kernel/application/SessionCommand.ts", "非编辑类会话命令基类"],
    ["src/kernel/application/Command.ts", "命令模式抽象基类"],
    ["src/kernel/application/DocumentStore.ts", "文档存储端口抽象"],
  ]);
  if (map.has(file)) return map.get(file);
  if (file.startsWith("src/kernel/application/commands/")) {
    return `内置命令实现：${path.basename(file, ".ts")}`;
  }
  if (file.startsWith("plugins/builtin-shapes/")) {
    return `内置图形插件（${path.basename(file, ".ts")}）`;
  }
  if (file.startsWith("plugins/command-stats/")) {
    return `stats 统计命令插件（${path.basename(file, ".ts")}）`;
  }
  if (file.startsWith("plugins/command-dir/")) {
    return `dir 目录命令插件与适配器（${path.basename(file, ".ts")}）`;
  }
  if (file.startsWith("plugins/shape-box/")) {
    return `box 复合图形/属性/标签插件（${path.basename(file, ".ts")}）`;
  }
  if (file.startsWith("plugins/tree-star/")) {
    return `modified-star 树标签插件（${path.basename(file, ".ts")}）`;
  }
  if (file.startsWith("vscode-extension/")) {
    return `VSCode 扩展模块（${path.basename(file, ".ts")}）`;
  }
  return "辅助模块";
}

function computeCyclomaticComplexity(sourceText, fileName) {
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
  let functions = 0;
  let decisions = 0;

  const isFunc = (node) =>
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node);

  const visit = (node) => {
    if (isFunc(node)) functions++;
    if (
      ts.isIfStatement(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isCaseClause(node) ||
      ts.isCatchClause(node) ||
      ts.isConditionalExpression(node)
    ) {
      decisions++;
    } else if (ts.isBinaryExpression(node)) {
      const kind = node.operatorToken.kind;
      if (
        kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        kind === ts.SyntaxKind.BarBarToken ||
        kind === ts.SyntaxKind.QuestionQuestionToken
      ) {
        decisions++;
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return {
    functions,
    decisions,
    // 文件级圈复杂度 = max(1, 函数数) + 决策点数
    complexity: Math.max(1, functions) + decisions,
  };
}

function countLines(text) {
  if (!text) return 0;
  const lines = text.split(/\r?\n/);
  const total = lines.at(-1) === "" ? lines.length - 1 : lines.length;
  const nonEmpty = lines.filter(line => line.trim().length > 0).length;
  return { total, nonEmpty };
}

function analyzeSnapshot(files, reader) {
  const items = [];
  for (const file of files) {
    if (!file.endsWith(".ts")) continue;
    const category = classifyCliFile(file);
    if (!["内核", "装配处", "插件", "vscode-extension"].includes(category)) continue;
    const text = reader(file);
    const lines = countLines(text);
    const cc = computeCyclomaticComplexity(text, file);
    items.push({
      file,
      category,
      responsibility: inferResponsibility(file),
      lines: lines.total,
      nonEmptyLines: lines.nonEmpty,
      functions: cc.functions,
      decisions: cc.decisions,
      complexity: cc.complexity,
    });
  }
  return items;
}

function summarizeByCategory(items, categories) {
  const summary = {};
  for (const cat of categories) {
    const group = items.filter(i => i.category === cat);
    summary[cat] = {
      files: group.length,
      lines: group.reduce((s, i) => s + i.lines, 0),
      nonEmptyLines: group.reduce((s, i) => s + i.nonEmptyLines, 0),
      complexity: group.reduce((s, i) => s + i.complexity, 0),
    };
  }
  return summary;
}

const baselineRef = "final";
const headSha = git(["rev-parse", "--short", "HEAD"]);
const finalSha = git(["rev-parse", "--short", baselineRef]);

const baselineFiles = listFilesAtRef(baselineRef);
const baselineItems = analyzeSnapshot(baselineFiles, file => readAtRef(baselineRef, file));

const currentFiles = listCurrentTrackedAndUntrackedTs();
const currentItems = analyzeSnapshot(currentFiles, file => fs.readFileSync(path.join(repoRoot, file), "utf8"));

const cliCats = ["内核", "装配处", "插件"];
const baseCliSummary = summarizeByCategory(baselineItems, cliCats);
const currCliSummary = summarizeByCategory(currentItems, cliCats);
const vscodeSummary = summarizeByCategory(currentItems, ["vscode-extension"])["vscode-extension"];

const sumSummary = (summary) => ({
  files: Object.values(summary).reduce((s, v) => s + v.files, 0),
  lines: Object.values(summary).reduce((s, v) => s + v.lines, 0),
  nonEmptyLines: Object.values(summary).reduce((s, v) => s + v.nonEmptyLines, 0),
  complexity: Object.values(summary).reduce((s, v) => s + v.complexity, 0),
});

const baseTotal = sumSummary(baseCliSummary);
const currTotal = sumSummary(currCliSummary);
const delta = {
  files: currTotal.files - baseTotal.files,
  lines: currTotal.lines - baseTotal.lines,
  nonEmptyLines: currTotal.nonEmptyLines - baseTotal.nonEmptyLines,
  complexity: currTotal.complexity - baseTotal.complexity,
};

const fmtDelta = (n) => (n >= 0 ? `+${n}` : `${n}`);

fs.mkdirSync(outDir, { recursive: true });

const jsonOutput = {
  generatedFrom: { baselineTag: baselineRef, baselineCommit: finalSha, currentCommit: headSha },
  cli: {
    baseline: { byCategory: baseCliSummary, total: baseTotal },
    current: { byCategory: currCliSummary, total: currTotal },
    delta,
  },
  vscodeExtension: vscodeSummary,
  files: currentItems,
};
fs.writeFileSync(path.join(outDir, "metrics.json"), JSON.stringify(jsonOutput, null, 2) + "\n", "utf8");

const mdLines = [
  "# 代码结构与复杂度指标报告",
  "",
  `> 由 [scripts/generate-metrics.mjs](../../scripts/generate-metrics.mjs) 自动从 Git 历史生成（基线标签 \`${baselineRef}\` @ \`${finalSha}\` → 当前 \`${headSha}\`）。`,
  "> 统计范围排除 `node_modules/`、`dist/` 与测试文件；VSCode 扩展单独统计，不混入 CLI 重构增量。",
  "",
  "## 1. CLI 代码行数与圈复杂度对比（`final` → 当前）",
  "",
  "| 分类 | `final` 文件数 | 当前文件数 | `final` 总行数 | 当前总行数 | 行数变化 | `final` 圈复杂度 | 当前圈复杂度 | 圈复杂度增量 |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
];

for (const cat of cliCats) {
  const b = baseCliSummary[cat];
  const c = currCliSummary[cat];
  mdLines.push(
    `| ${cat} | ${b.files} | ${c.files} | ${b.lines} | ${c.lines} | ${fmtDelta(c.lines - b.lines)} | ${b.complexity} | ${c.complexity} | ${fmtDelta(c.complexity - b.complexity)} |`,
  );
}
mdLines.push(
  `| **CLI 合计** | **${baseTotal.files}** | **${currTotal.files}** | **${baseTotal.lines}** | **${currTotal.lines}** | **${fmtDelta(delta.lines)}** | **${baseTotal.complexity}** | **${currTotal.complexity}** | **${fmtDelta(delta.complexity)}** |`,
  "",
  "## 2. VSCode 扩展独立统计（不计入 CLI 增量）",
  "",
  "| 模块 | 文件数 | 总行数 | 非空行数 | 圈复杂度 |",
  "|---|---:|---:|---:|---:|",
  `| \`vscode-extension/src/\` | ${vscodeSummary.files} | ${vscodeSummary.lines} | ${vscodeSummary.nonEmptyLines} | ${vscodeSummary.complexity} |`,
  "",
  "## 3. 文件清单与职责明细",
  "",
  "| 分类 | 文件路径 | 职责 | 总行数 | 圈复杂度 |",
  "|---|---|---|---:|---:|",
);

for (const item of currentItems) {
  mdLines.push(`| ${item.category} | \`${item.file}\` | ${item.responsibility} | ${item.lines} | ${item.complexity} |`);
}

mdLines.push("");
fs.writeFileSync(path.join(outDir, "report.md"), mdLines.join("\n"), "utf8");
console.log(`Generated docs/metrics/report.md and docs/metrics/metrics.json (CLI files: ${baseTotal.files} -> ${currTotal.files}, CC delta: ${fmtDelta(delta.complexity)})`);
