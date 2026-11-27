#!/usr/bin/env node
/**
 * 自动化代码指标生成脚本：
 * 严格从 Git 历史（基线标签 final 与目标引用，默认 HEAD）读取源码快照，
 * 计算 CLI 生产代码的文件清单、职责、总行数/非空行数（按 内核 / 装配处 / 插件 三类拆分）
 * 与 TypeScript AST 圈复杂度增量，并单独统计 VSCode 扩展源码（严格排除所有测试、node_modules 与 dist）。
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outDir = path.join(repoRoot, "docs", "metrics");

function parseCliRef(argv) {
  let targetRef = "HEAD";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--ref" && argv[i + 1]) {
      targetRef = argv[++i];
    }
  }
  return targetRef;
}

function git(args) {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
}

function listFilesAtRef(ref) {
  const out = git(["ls-tree", "-r", "--name-only", ref]);
  return out ? out.split("\n").filter(Boolean) : [];
}

function readAtRef(ref, file) {
  return execFileSync("git", ["show", `${ref}:${file}`], { cwd: repoRoot, encoding: "utf8" });
}

function classifyFile(file) {
  // 排除所有测试文件、依赖与构建产物（优先判定，防止 vscode-extension/test 混入生产统计）
  if (
    file.startsWith("node_modules/") ||
    file.includes("/node_modules/") ||
    file.startsWith("dist/") ||
    file.includes("/dist/") ||
    file.startsWith("test/") ||
    file.includes("/test/") ||
    file.endsWith(".test.ts")
  ) {
    return "excluded";
  }
  if (file.startsWith("vscode-extension/src/")) return "vscode-extension";
  if (file.startsWith("plugins/") && file.includes("/src/")) return "插件";
  if (file.startsWith("src/host/") || file === "src/main.ts") return "装配处";
  if (file.startsWith("src/")) return "内核";
  return "other";
}

const exactResponsibilityMap = new Map([
  ["src/main.ts", "CLI 进程启动入口、互斥参数校验与流调度"],
  ["src/host/AppHost.ts", "宿主组合根工厂，隔离方式 A/B 与内置装配"],
  ["src/host/BuiltinAssembly.ts", "内置六类图形插件独立装配器（不依赖可选插件）"],
  ["src/host/CodeAssembly.ts", "方式 A 唯一顶层可选插件代码装配入口"],
  ["src/host/PackageManifestReader.ts", "统一插件 package.json 与 contributes 读取校验器"],
  ["src/host/PluginLoader.ts", "方式 B 配置驱动动态插件加载器与四类故障处理"],
  ["src/host/PluginManager.ts", "统一插件激活、契约校验、清单核对、防重与回滚管理器"],
  ["src/host/StagedPluginContext.ts", "事务性暂存注册上下文与提交后可退订事件句柄"],
  ["src/kernel/extension/ShapeProvider.ts", "ShapeProvider 扩展点接口与 SVG/创建上下文定义"],
  ["src/kernel/extension/CommandProvider.ts", "CommandProvider 扩展点接口与命令上下文定义"],
  ["src/kernel/extension/TreeDecorator.ts", "TreeDecorator 扩展点接口定义"],
  ["src/kernel/extension/AttributeHandler.ts", "AttributeHandler 扩展点接口与只读文档视图定义"],
  ["src/kernel/extension/SessionEvent.ts", "会话生命周期事件契约定义"],
  ["src/kernel/extension/PluginContext.ts", "插件注册上下文与模块导出接口定义"],
  ["src/kernel/extension/ShapeRegistry.ts", "图形扩展点注册表、默认容器工厂与平局冲突裁决"],
  ["src/kernel/extension/AttributeHandlerRegistry.ts", "属性处理器注册表、优先级裁决与重入保护"],
  ["src/kernel/extension/TreeDecoratorRegistry.ts", "树标签装饰器注册表与稳定排序"],
  ["src/kernel/extension/TreeRenderer.ts", "结构树渲染器与装饰器异常安全封装"],
  ["src/kernel/domain/CompositeShape.ts", "复合容器图形抽象基类与移除/解组不变量钩子"],
  ["src/kernel/domain/Document.ts", "SVG 文档根容器、全局唯一性校验与结构操作"],
  ["src/kernel/domain/Shape.ts", "图形领域抽象基类、封装状态与自有状态签名"],
  ["src/kernel/domain/ShapeContainer.ts", "容器图形接口（含同容器重排与解组校验）"],
  ["src/kernel/domain/ValueRules.ts", "数值、非负约束与 Unicode XML 名称校验规则"],
  ["src/kernel/domain/AffineTransform.ts", "SVG 仿射变换解析与矩阵复合"],
  ["src/kernel/domain/EditorError.ts", "单行终端领域错误类型"],
  ["src/kernel/cli/CommandRegistry.ts", "纯命令扩展点注册表（可注入帮助页尾）"],
  ["src/kernel/cli/BuiltinCommandRegistrar.ts", "Phase 1 内置 20 条命令注册装配器"],
  ["src/kernel/cli/Cli.ts", "交互式 REPL 与脚本模式执行器"],
  ["src/kernel/cli/Tokenizer.ts", "支持引号、转义与整行注释的分词器"],
  ["src/kernel/cli/Arguments.ts", "命令位置参数与 in 尾缀解析器"],
  ["src/kernel/infrastructure/SvgCodec.ts", "基于 ShapeRegistry 的 SVG XML 编解码器"],
  ["src/kernel/infrastructure/SvgFileStore.ts", "UTF-8/BOM 读取与原子替换文件存储适配器"],
  ["src/kernel/infrastructure/SvgElement.ts", "XML 解析中间节点（实现 SvgElementView）"],
  ["src/kernel/application/DocumentSession.ts", "活动文档会话管理与生命周期事件总线"],
  ["src/kernel/application/CommandHistory.ts", "Undo/Redo 历史栈与 IO 屏障管理"],
  ["src/kernel/application/EditCommand.ts", "基于文档 Memento 副本的原子编辑命令基类"],
  ["src/kernel/application/SessionCommand.ts", "非撤销类会话/查询命令基类"],
  ["src/kernel/application/Command.ts", "Command 模式抽象基类"],
  ["src/kernel/application/DocumentStore.ts", "文档持久化端口抽象类"],
  // 内置图形插件明细
  ["plugins/builtin-shapes/src/BuiltinShapesPlugin.ts", "内置六类图形插件入口类"],
  ["plugins/builtin-shapes/src/index.ts", "内置六类图形插件包默认导出入口"],
  ["plugins/builtin-shapes/src/Rect.ts", "矩形图形领域类"],
  ["plugins/builtin-shapes/src/RectShapeProvider.ts", "rect 图形 ShapeProvider 实现"],
  ["plugins/builtin-shapes/src/Circle.ts", "圆形图形领域类"],
  ["plugins/builtin-shapes/src/CircleShapeProvider.ts", "circle 图形 ShapeProvider 实现"],
  ["plugins/builtin-shapes/src/Ellipse.ts", "椭圆图形领域类"],
  ["plugins/builtin-shapes/src/EllipseShapeProvider.ts", "ellipse 图形 ShapeProvider 实现"],
  ["plugins/builtin-shapes/src/Line.ts", "直线图形领域类"],
  ["plugins/builtin-shapes/src/LineShapeProvider.ts", "line 图形 ShapeProvider 实现"],
  ["plugins/builtin-shapes/src/Text.ts", "文本图形领域类"],
  ["plugins/builtin-shapes/src/TextShapeProvider.ts", "text 图形 ShapeProvider 实现"],
  ["plugins/builtin-shapes/src/Group.ts", "普通分组容器领域类"],
  ["plugins/builtin-shapes/src/GroupShapeProvider.ts", "g 分组 ShapeProvider 实现（声明默认容器）"],
  // stats 插件明细
  ["plugins/command-stats/src/StatsCommand.ts", "stats 命令实现：DFS 统计各类叶子与容器数量"],
  ["plugins/command-stats/src/StatsCommandProvider.ts", "stats 命令 CommandProvider 实现"],
  ["plugins/command-stats/src/StatsPlugin.ts", "stats 命令插件入口类"],
  ["plugins/command-stats/src/index.ts", "stats 插件包默认导出入口"],
  // dir 插件明细
  ["plugins/command-dir/src/DirectoryReader.ts", "Adapter 模式 Target：目录读取抽象端口接口"],
  ["plugins/command-dir/src/NodeFsDirectoryAdapter.ts", "Adapter 模式 Adapter：适配 Node.js fs.readdirSync"],
  ["plugins/command-dir/src/DirCommand.ts", "Adapter 模式 Client：dir 命令排序与格式化实现"],
  ["plugins/command-dir/src/DirCommandProvider.ts", "dir 命令 CommandProvider 实现"],
  ["plugins/command-dir/src/DirPlugin.ts", "dir 命令插件入口类"],
  ["plugins/command-dir/src/index.ts", "dir 插件包默认导出入口"],
  // box 插件明细
  ["plugins/shape-box/src/BoxShape.ts", "box 复合图形领域类（保护子部件与解组不变量）"],
  ["plugins/shape-box/src/BoxShapeProvider.ts", "box 图形 ShapeProvider 实现（创建与 SVG 读回校验）"],
  ["plugins/shape-box/src/BoxAttributeHandler.ts", "box 领域属性处理器（fill 传播与 label 文本改写）"],
  ["plugins/shape-box/src/BoxTypeDecorator.ts", "box 结构树行尾类型标签装饰器（(box)）"],
  ["plugins/shape-box/src/BoxPlugin.ts", "box 插件入口类（支持 options.fill 缺省填充）"],
  ["plugins/shape-box/src/index.ts", "box 插件包默认导出入口"],
  // tree-star 插件明细
  ["plugins/tree-star/src/ModifiedStarDecorator.ts", "modified-star 树装饰器与实例私有 dirty 状态机"],
  ["plugins/tree-star/src/TreeStarPlugin.ts", "modified-star 插件入口类（订阅 SessionEvent）"],
  ["plugins/tree-star/src/index.ts", "modified-star 插件包默认导出入口"],
  // VSCode 扩展明细
  ["vscode-extension/src/extension.ts", "VSCode 扩展激活入口，注册文件装饰与大纲提供者"],
  ["vscode-extension/src/SvgFileClassifier.ts", "纯逻辑 SVG 文件判定器（排除目录与非 .svg）"],
  ["vscode-extension/src/SvgFileDecorationProvider.ts", "实现 FileDecorationProvider，为 .svg 附加 [] 标记"],
  ["vscode-extension/src/SvgOutlineParser.ts", "带精确行列定位与 XML 容错的 SVG 大纲解析器"],
  ["vscode-extension/src/SvgDocumentSymbolProvider.ts", "实现 DocumentSymbolProvider，适配原生 Outline 视图"],
]);

function inferResponsibility(file) {
  if (exactResponsibilityMap.has(file)) return exactResponsibilityMap.get(file);
  if (file.startsWith("src/kernel/application/commands/")) {
    return `内置命令实现：${path.basename(file, ".ts")}`;
  }
  return `模块文件：${path.basename(file, ".ts")}`;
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
    complexity: Math.max(1, functions) + decisions,
  };
}

function countLines(text) {
  if (!text) return { total: 0, nonEmpty: 0 };
  const lines = text.split(/\r?\n/);
  const total = lines.at(-1) === "" ? lines.length - 1 : lines.length;
  const nonEmpty = lines.filter(line => line.trim().length > 0).length;
  return { total, nonEmpty };
}

function analyzeSnapshot(files, reader) {
  const items = [];
  for (const file of files) {
    if (!file.endsWith(".ts")) continue;
    const category = classifyFile(file);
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
  return items.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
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
const targetRef = parseCliRef(process.argv.slice(2));
const finalCommit = git(["rev-parse", "--short", `${baselineRef}^{commit}`]);
const targetCommit = git(["rev-parse", "--short", `${targetRef}^{commit}`]);

const baselineFiles = listFilesAtRef(baselineRef);
const baselineItems = analyzeSnapshot(baselineFiles, file => readAtRef(baselineRef, file));

const currentFiles = listFilesAtRef(targetRef);
const currentItems = analyzeSnapshot(currentFiles, file => readAtRef(targetRef, file));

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
  generatedFrom: {
    baselineTag: baselineRef,
    baselineCommit: finalCommit,
    targetRef,
    targetCommit,
  },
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
  `> 由 [scripts/generate-metrics.mjs](../../scripts/generate-metrics.mjs) 严格从 Git 历史快照自动生成（基线 \`${baselineRef}\` @ \`${finalCommit}\` → 目标 \`${targetRef}\` @ \`${targetCommit}\`）。`,
  "> 统计范围严格排除全部测试文件（`test/`、`*/test/`、`*.test.ts`）、`node_modules/` 与 `dist/`；VSCode 扩展生产源码单独统计，不混入 CLI 重构增量。",
  "",
  "## 1. CLI 生产代码行数与圈复杂度对比（`final` → 当前）",
  "",
  "| 分类 | `final` 文件数 | 当前文件数 | `final` 总行数（非空） | 当前总行数（非空） | 非空行变化 | `final` 圈复杂度 | 当前圈复杂度 | 圈复杂度增量 |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
];

for (const cat of cliCats) {
  const b = baseCliSummary[cat];
  const c = currCliSummary[cat];
  mdLines.push(
    `| ${cat} | ${b.files} | ${c.files} | ${b.lines} (${b.nonEmptyLines}) | ${c.lines} (${c.nonEmptyLines}) | ${fmtDelta(c.nonEmptyLines - b.nonEmptyLines)} | ${b.complexity} | ${c.complexity} | ${fmtDelta(c.complexity - b.complexity)} |`,
  );
}
mdLines.push(
  `| **CLI 合计** | **${baseTotal.files}** | **${currTotal.files}** | **${baseTotal.lines} (${baseTotal.nonEmptyLines})** | **${currTotal.lines} (${currTotal.nonEmptyLines})** | **${fmtDelta(delta.nonEmptyLines)}** | **${baseTotal.complexity}** | **${currTotal.complexity}** | **${fmtDelta(delta.complexity)}** |`,
  "",
  "## 2. VSCode 扩展生产源码独立统计（不计入 CLI 增量）",
  "",
  "| 模块 | 文件数 | 总行数 | 非空行数 | 圈复杂度 |",
  "|---|---:|---:|---:|---:|",
  `| \`vscode-extension/src/\` | ${vscodeSummary.files} | ${vscodeSummary.lines} | ${vscodeSummary.nonEmptyLines} | ${vscodeSummary.complexity} |`,
  "",
  "## 3. 文件清单与职责明细",
  "",
  "| 分类 | 文件路径 | 职责 | 总行数 | 非空行数 | 圈复杂度 |",
  "|---|---|---|---:|---:|---:|",
);

for (const item of currentItems) {
  mdLines.push(`| ${item.category} | \`${item.file}\` | ${item.responsibility} | ${item.lines} | ${item.nonEmptyLines} | ${item.complexity} |`);
}

mdLines.push("");
fs.writeFileSync(path.join(outDir, "report.md"), mdLines.join("\n"), "utf8");
console.log(
  `Generated docs/metrics/report.md and metrics.json (${baselineRef}@${finalCommit} -> ${targetRef}@${targetCommit}, ` +
  `CLI files: ${baseTotal.files} -> ${currTotal.files}, CC delta: ${fmtDelta(delta.complexity)}, VSCode src files: ${vscodeSummary.files})`,
);
