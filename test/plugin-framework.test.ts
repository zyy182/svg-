import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { AppHost } from "../src/host/AppHost";
import { PluginLoader } from "../src/host/PluginLoader";
import type { AttributeContext, AttributeHandler, ReadonlyShapeView } from "../src/kernel/extension/AttributeHandler";
import type { Shape } from "../src/kernel/domain/Shape";
import type { ShapeProvider } from "../src/kernel/extension/ShapeProvider";
import { MemoryStore } from "./helpers/MemoryStore";

test("four extension points provide safe default behavior when optional plugins are disabled", () => {
  const app = new AppHost().create({ store: new MemoryStore(), disableOptionalPlugins: true });
  app.cli.execute("init 400 300");
  app.cli.execute("create rect r1 10 20 30 40 #eee");
  assert.equal(app.cli.execute("tree"), "svg (400x300)\n└── rect#r1  x=10 y=20 w=30 h=40 fill=#eee");
  assert.equal(app.cli.execute("set r1 fill red"), 'rect#r1 updated: fill="red"');
  assert.throws(() => app.cli.execute("set r1 label foo"), { message: "unknown attribute: label" });
  assert.throws(() => app.cli.execute("create box b1 0 0 10 10 Hi"), { message: "unknown shape type: box (is the plugin loaded?)" });
  assert.throws(() => app.cli.execute("stats"), { message: "unknown command: stats" });
  assert.throws(() => app.cli.execute("dir"), { message: "unknown command: dir" });
});

test("AttributeHandler priority, tie rejection, partial rollback, recursion guard, read() error wrapping and fallback feedback", () => {
  const app = new AppHost().create({ store: new MemoryStore(), disableOptionalPlugins: true });
  app.cli.execute("init");
  app.cli.execute("create g grp");
  app.cli.execute("create rect r1 0 0 10 10 blue in grp");
  app.cli.execute("create rect r2 20 0 10 10 green in grp");
  app.cli.execute("move r1 5 0");
  app.cli.execute("undo");

  // 1. 部分修改后抛错：完整回滚且不转入默认处理，保留 undo/redo 历史
  class PartialFailHandler implements AttributeHandler {
    get name(): string { return "partial-fail"; }
    handles(shape: ReadonlyShapeView, attr: string): boolean { return shape.id === "grp" && attr === "theme"; }
    apply(_shape: Shape, _attr: string, value: string, ctx: AttributeContext): void {
      ctx.setShapeAttribute("r1", "fill", value);
      throw new Error("simulated mid-transaction failure");
    }
  }
  app.attributeRegistry.register(new PartialFailHandler());

  const beforeSvg = app.session.requireDocument().toSvg();
  const beforeHistory = app.session.historyCounts;
  assert.throws(() => app.cli.execute("set grp theme orange"), /attribute handler 'partial-fail' failed: simulated mid-transaction failure/);
  assert.equal(app.session.requireDocument().toSvg(), beforeSvg);
  assert.deepEqual(app.session.historyCounts, beforeHistory);
  assert.equal(app.session.requireDocument().find("r1").attribute("fill"), "blue");

  // redo 分支完好
  app.cli.execute("redo");
  assert.equal(app.session.requireDocument().find("r1").attribute("x"), "5");

  // 2. 重入保护：处理器向自身递归委托时报错并回滚
  class RecursiveHandler implements AttributeHandler {
    get name(): string { return "recursive"; }
    handles(shape: ReadonlyShapeView, attr: string): boolean { return shape.id === "r1" && attr === "loop"; }
    apply(shape: Shape, attr: string, value: string, ctx: AttributeContext): void {
      ctx.setShapeAttribute(shape.id, attr, value);
    }
  }
  app.attributeRegistry.register(new RecursiveHandler());
  assert.throws(() => app.cli.execute("set r1 loop x"), /recursive attribute delegation detected on r1\.loop/);

  // 3. read() 抛非 EditorError 时被包装为 EditorError；只写处理器 set/undo 均不输出 undefined
  class BadReadHandler implements AttributeHandler {
    get name(): string { return "bad-read"; }
    handles(shape: ReadonlyShapeView, attr: string): boolean { return shape.id === "r2" && attr === "broken-read"; }
    apply(shape: Shape, _attr: string, value: string): void { shape.set("fill", value); }
    read(): string { throw new Error("read exploded"); }
  }
  class WriteOnlyVirtualHandler implements AttributeHandler {
    get name(): string { return "write-only"; }
    handles(shape: ReadonlyShapeView, attr: string): boolean { return shape.id === "r2" && attr === "alias-color"; }
    apply(shape: Shape, _attr: string, value: string): void { shape.set("fill", value); }
  }
  app.attributeRegistry.register(new BadReadHandler());
  app.attributeRegistry.register(new WriteOnlyVirtualHandler());
  assert.throws(() => app.cli.execute("set r2 broken-read pink"), /attribute handler 'bad-read' failed: read exploded/);
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "green");
  assert.equal(app.cli.execute("set r2 alias-color teal"), 'rect#r2 updated: alias-color="teal"');
  assert.equal(app.cli.execute("undo"), "undone: rect#r2 alias-color");
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "green");

  // 4. 多处理器优先级与平局冲突规则
  class LowPriorityHandler implements AttributeHandler {
    get name(): string { return "low-fill"; }
    get priority(): number { return 1; }
    handles(shape: ReadonlyShapeView, attr: string): boolean { return shape.id === "r2" && attr === "accent"; }
    apply(shape: Shape, _attr: string, _value: string): void { shape.set("fill", "yellow"); }
  }
  class HighPriorityHandler implements AttributeHandler {
    get name(): string { return "high-fill"; }
    get priority(): number { return 10; }
    handles(shape: ReadonlyShapeView, attr: string): boolean { return shape.id === "r2" && attr === "accent"; }
    apply(shape: Shape, _attr: string, value: string): void { shape.set("fill", value); }
    read(shape: ReadonlyShapeView): string | undefined { return shape.attribute("fill"); }
  }
  app.attributeRegistry.register(new LowPriorityHandler());
  app.attributeRegistry.register(new HighPriorityHandler());

  assert.equal(app.cli.execute("set r2 accent purple"), 'rect#r2 updated: accent="purple"');
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "purple");
  app.cli.execute("undo");
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "green");

  class TiedPriorityHandler implements AttributeHandler {
    get name(): string { return "tied-fill"; }
    get priority(): number { return 10; }
    handles(shape: ReadonlyShapeView, attr: string): boolean { return shape.id === "r2" && attr === "accent"; }
    apply(shape: Shape): void { shape.set("fill", "pink"); }
  }
  app.attributeRegistry.register(new TiedPriorityHandler());
  assert.throws(() => app.cli.execute("set r2 accent cyan"), /ambiguous attribute handlers for r2\.accent: high-fill, tied-fill/);
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "green");
});

test("ShapeRegistry tie rejection, TreeRenderer error wrapping, and post-commit unsubscribe work cleanly", () => {
  const app = new AppHost().create({ store: new MemoryStore(), disableOptionalPlugins: true });

  // 1. 两个同优先级 ShapeProvider 同时匹配同一 SVG 标签 -> 显式报冲突，不静默覆盖
  const dupMatch: ShapeProvider = {
    name: "rect-alt",
    helpSyntax: "create rect-alt <id>",
    svgMatchPriority: 0,
    create: () => { throw new Error("unused"); },
    matchesSvg: tag => tag === "rect",
    fromSvg: () => { throw new Error("unused"); },
  };
  app.shapeRegistry.register(dupMatch);
  assert.throws(
    () => app.codec.parse('<svg><rect id="r1" width="10" height="10"/></svg>'),
    /ambiguous SVG shape providers for <rect>: rect, rect-alt/,
  );

  // 2. TreeDecorator 抛普通 Error 被包装为 EditorError，不崩溃 CLI
  app.decoratorRegistry.register({
    name: "throwing-decorator",
    decorate: () => { throw new Error("decorator boom"); },
  });
  app.cli.execute("init");
  assert.throws(() => app.cli.execute("tree"), /tree decorator 'throwing-decorator' failed: decorator boom/);

  // 3. StagedPluginContext.onSessionEvent 返回的退订函数在提交后依然生效
  let eventCount = 0;
  let unsubscribe: (() => void) | undefined;
  const ok = app.pluginManager.activatePlugin({
    name: "sub-test",
    contributes: {},
    plugin: {
      activate(ctx) {
        unsubscribe = ctx.onSessionEvent(() => { eventCount++; });
      },
    },
  });
  assert.equal(ok, true);
  app.cli.execute("init");
  assert.equal(eventCount, 1);
  unsubscribe!();
  app.cli.execute("init");
  assert.equal(eventCount, 1);

  // 4. 重复激活同名空 contributes 插件拒绝；多个 isDefaultGroup 拒绝
  const dupErrors: string[] = [];
  const isolated = new AppHost().create({ store: new MemoryStore(), disableOptionalPlugins: true, reportError: m => dupErrors.push(m) });
  assert.equal(isolated.pluginManager.activatePlugin({ name: "empty-event-plugin", contributes: {}, plugin: { activate() {} } }), true);
  assert.equal(isolated.pluginManager.activatePlugin({ name: "empty-event-plugin", contributes: {}, plugin: { activate() {} } }), false);
  assert.ok(dupErrors.some(e => e === "error: duplicate registration: plugins/empty-event-plugin"));

  assert.throws(
    () => isolated.shapeRegistry.register({
      name: "g-dup",
      helpSyntax: "create g-dup <id>",
      isDefaultGroup: true,
      create: () => { throw new Error("unused"); },
      matchesSvg: () => false,
      fromSvg: () => { throw new Error("unused"); },
    }),
    /duplicate default container provider/,
  );
});

test("PluginLoader handles all failure modes, invalid config keys, class export, npm packages with exports, and contract validation", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-plugin-loader-"));
  try {
    // 1. 正常插件（接收 options 并导出类而非实例，测试类默认导出兼容）
    const okDir = path.join(dir, "plugin-ok");
    fs.mkdirSync(okDir);
    fs.writeFileSync(path.join(okDir, "package.json"), JSON.stringify({
      name: "plugin-ok",
      main: "./index.js",
      contributes: { decorators: ["ok-tag"] },
    }));
    fs.writeFileSync(path.join(okDir, "index.js"), `
      class OkPlugin {
        activate(ctx, options) {
          const suffix = (options && options.suffix) || "[OK]";
          ctx.registerTreeDecorator({ name: "ok-tag", decorate: ({ shape }) => shape ? suffix : undefined });
        }
      }
      exports.default = OkPlugin;
    `);

    // 2. 放置于 node_modules/@scope/pkg-exports 的包名插件（使用 exports 封锁 ./package.json）
    const scopedDir = path.join(dir, "node_modules", "@svgtest", "pkg-exports");
    fs.mkdirSync(path.join(scopedDir, "dist"), { recursive: true });
    fs.writeFileSync(path.join(scopedDir, "package.json"), JSON.stringify({
      name: "@svgtest/pkg-exports",
      exports: { ".": "./dist/entry.js" },
      contributes: { decorators: ["scoped-tag"] },
    }));
    fs.writeFileSync(path.join(scopedDir, "dist", "entry.js"), `
      exports.default = {
        activate(ctx) {
          ctx.registerTreeDecorator({ name: "scoped-tag", order: 50, decorate: ({ shape }) => shape ? "[NPM]" : undefined });
        }
      };
    `);

    // 3. 禁用插件
    const disabledDir = path.join(dir, "plugin-disabled");
    fs.mkdirSync(disabledDir);
    fs.writeFileSync(path.join(disabledDir, "package.json"), JSON.stringify({ name: "plugin-disabled", main: "./index.js" }));
    fs.writeFileSync(path.join(disabledDir, "index.js"), `throw new Error("must not load disabled plugin");`);

    // 4. 无默认导出插件
    const noDefaultDir = path.join(dir, "plugin-no-default");
    fs.mkdirSync(noDefaultDir);
    fs.writeFileSync(path.join(noDefaultDir, "package.json"), JSON.stringify({ name: "plugin-no-default", main: "./index.js" }));
    fs.writeFileSync(path.join(noDefaultDir, "index.js"), `exports.activate = () => {};`);

    // 5. contributes 声明与实际注册不一致（回滚）
    const mismatchDir = path.join(dir, "plugin-mismatch");
    fs.mkdirSync(mismatchDir);
    fs.writeFileSync(path.join(mismatchDir, "package.json"), JSON.stringify({
      name: "plugin-mismatch",
      main: "./index.js",
      contributes: { decorators: ["declared-only"] },
    }));
    fs.writeFileSync(path.join(mismatchDir, "index.js"), `
      exports.default = {
        activate(ctx) {
          ctx.registerTreeDecorator({ name: "leaked-tag", decorate: () => "[LEAK]" });
        }
      };
    `);

    // 6. activate 中途抛错（回滚）
    const failDir = path.join(dir, "plugin-fail");
    fs.mkdirSync(failDir);
    fs.writeFileSync(path.join(failDir, "package.json"), JSON.stringify({
      name: "plugin-fail",
      main: "./index.js",
      contributes: { decorators: ["partial-tag"] },
    }));
    fs.writeFileSync(path.join(failDir, "index.js"), `
      exports.default = {
        activate(ctx) {
          ctx.registerTreeDecorator({ name: "partial-tag", decorate: () => "[BAD]" });
          ctx.onSessionEvent(() => { throw new Error("leaked listener"); });
          throw new Error("boom in activate");
        }
      };
    `);

    // 7. 重复注册（整包回滚）
    const dupDir = path.join(dir, "plugin-dup");
    fs.mkdirSync(dupDir);
    fs.writeFileSync(path.join(dupDir, "package.json"), JSON.stringify({
      name: "plugin-dup",
      main: "./index.js",
      contributes: { decorators: ["extra-before-dup", "ok-tag"] },
    }));
    fs.writeFileSync(path.join(dupDir, "index.js"), `
      exports.default = {
        activate(ctx) {
          ctx.registerTreeDecorator({ name: "extra-before-dup", decorate: () => "[EXTRA]" });
          ctx.registerTreeDecorator({ name: "ok-tag", decorate: () => "[DUP]" });
        }
      };
    `);

    // 8. 模块存在，但内部子依赖缺失（不得误报 plugin not found）
    const brokenDepDir = path.join(dir, "plugin-broken-dep");
    fs.mkdirSync(brokenDepDir);
    fs.writeFileSync(path.join(brokenDepDir, "package.json"), JSON.stringify({
      name: "plugin-broken-dep",
      main: "./index.js",
      contributes: {},
    }));
    fs.writeFileSync(path.join(brokenDepDir, "index.js"), `require("./nonexistent-internal-helper");`);

    // 9. 注册缺失必需方法的非法扩展对象（在激活期被拦截并回滚）
    const badContractDir = path.join(dir, "plugin-bad-contract");
    fs.mkdirSync(badContractDir);
    fs.writeFileSync(path.join(badContractDir, "package.json"), JSON.stringify({
      name: "plugin-bad-contract",
      main: "./index.js",
      contributes: { decorators: ["no-fn"] },
    }));
    fs.writeFileSync(path.join(badContractDir, "index.js"), `
      exports.default = {
        activate(ctx) {
          ctx.registerTreeDecorator({ name: "no-fn" });
        }
      };
    `);

    // 10. package.json 语法损坏（不得静默当作空清单）
    const badPkgDir = path.join(dir, "plugin-bad-pkg");
    fs.mkdirSync(badPkgDir);
    fs.writeFileSync(path.join(badPkgDir, "package.json"), `{ broken json`);
    fs.writeFileSync(path.join(badPkgDir, "index.js"), `exports.default = { activate() {} };`);

    const configPath = path.join(dir, "plugins.config.json");
    fs.writeFileSync(configPath, JSON.stringify({
      plugins: [
        { module: "./plugin-ok", options: { suffix: "[CUSTOM]" } },
        { module: "@svgtest/pkg-exports" },
        { module: "./plugin-disabled", enabled: false },
        { module: "./does-not-exist" },
        { module: "./plugin-no-default" },
        { module: "./plugin-mismatch" },
        { module: "./plugin-fail" },
        { module: "./plugin-dup" },
        { module: "./plugin-broken-dep" },
        { module: "./plugin-bad-contract" },
        { module: "./plugin-bad-pkg/index.js" },
      ],
    }));

    const errors: string[] = [];
    const app = new AppHost().create({
      store: new MemoryStore(),
      configPath,
      reportError: msg => errors.push(msg),
    });

    assert.ok(errors.some(e => e === "error: plugin not found: ./does-not-exist"), errors.join("\n"));
    assert.ok(errors.some(e => e === "error: plugin has no default export: ./plugin-no-default"), errors.join("\n"));
    assert.ok(errors.some(e => e.startsWith("error: plugin manifest mismatch: plugin-mismatch (declared:")), errors.join("\n"));
    assert.ok(errors.some(e => e === "error: plugin failed to activate: plugin-fail (boom in activate)"), errors.join("\n"));
    assert.ok(errors.some(e => e === "error: duplicate registration: decorators/ok-tag"), errors.join("\n"));
    assert.ok(errors.some(e => e.startsWith("error: plugin failed to activate: plugin-broken-dep (")), errors.join("\n"));
    assert.ok(!errors.some(e => e === "error: plugin not found: ./plugin-broken-dep"));
    assert.ok(errors.some(e => e.includes("plugin-bad-contract") && e.includes("missing decorate method")), errors.join("\n"));
    assert.ok(errors.some(e => e.includes("plugin-bad-pkg/index.js") && e.includes("invalid package.json")), errors.join("\n"));

    assert.deepEqual(app.decoratorRegistry.names(), ["ok-tag", "scoped-tag"]);
    app.cli.execute("init");
    app.cli.execute("create rect r1 0 0 10 20");
    assert.match(app.cli.execute("tree"), /rect#r1  x=0 y=0 w=10 h=20 \[CUSTOM\] \[NPM\]/);

    // 11. 未知配置键（如拼错 enable）被严格拒绝为 invalid plugin config
    const typoConfigPath = path.join(dir, "typo.json");
    fs.writeFileSync(typoConfigPath, JSON.stringify({ plugins: [{ module: "./plugin-ok", enable: false }] }));
    const typoErrors: string[] = [];
    new AppHost().create({ store: new MemoryStore(), configPath: typoConfigPath, reportError: msg => typoErrors.push(msg) });
    assert.deepEqual(typoErrors, ["error: invalid plugin config"]);

    // 12. 语法非法与 schema 非法配置报错后仍以默认内置能力启动
    const badJsonPath = path.join(dir, "bad.json");
    fs.writeFileSync(badJsonPath, "{ invalid json");
    const badErrors: string[] = [];
    const fallbackApp = new AppHost().create({
      store: new MemoryStore(),
      configPath: badJsonPath,
      reportError: msg => badErrors.push(msg),
    });
    assert.deepEqual(badErrors, ["error: invalid plugin config"]);
    fallbackApp.cli.execute("init");
    fallbackApp.cli.execute("create circle c1 1 2 3");
    assert.equal(fallbackApp.session.requireDocument().all().length, 1);

    const badSchemaPath = path.join(dir, "bad-schema.json");
    fs.writeFileSync(badSchemaPath, JSON.stringify({ plugins: "not-an-array" }));
    const schemaErrors: string[] = [];
    new PluginLoader().loadFromConfig(badSchemaPath, fallbackApp.pluginManager);
    const fallbackApp2 = new AppHost().create({
      store: new MemoryStore(),
      configPath: badSchemaPath,
      reportError: msg => schemaErrors.push(msg),
    });
    assert.deepEqual(schemaErrors, ["error: invalid plugin config"]);
    assert.ok(fallbackApp2.shapeRegistry.has("rect"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
