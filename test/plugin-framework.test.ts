import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { AppHost } from "../src/host/AppHost";
import { PluginLoader } from "../src/host/PluginLoader";
import type { AttributeContext, AttributeHandler } from "../src/kernel/extension/AttributeHandler";
import type { Shape } from "../src/kernel/domain/Shape";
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

test("AttributeHandler priority selection, tie rejection, and partial-mutation rollback preserve document and history", () => {
  const app = new AppHost().create({ store: new MemoryStore(), disableOptionalPlugins: true });
  app.cli.execute("init");
  app.cli.execute("create g grp");
  app.cli.execute("create rect r1 0 0 10 10 blue in grp");
  app.cli.execute("create rect r2 20 0 10 10 green in grp");
  app.cli.execute("move r1 5 0");
  app.cli.execute("undo");

  // 注册一个在部分修改 r1 后抛错的处理器，验证整个事务回滚且不转入默认处理
  class PartialFailHandler implements AttributeHandler {
    get name(): string { return "partial-fail"; }
    handles(shape: Shape, attr: string): boolean { return shape.id === "grp" && attr === "theme"; }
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

  // 验证 redo 分支依然完好
  app.cli.execute("redo");
  assert.equal(app.session.requireDocument().find("r1").attribute("x"), "5");

  // 验证多处理器优先级与平局冲突规则
  class LowPriorityHandler implements AttributeHandler {
    get name(): string { return "low-fill"; }
    get priority(): number { return 1; }
    handles(shape: Shape, attr: string): boolean { return shape.id === "r2" && attr === "accent"; }
    apply(shape: Shape, _attr: string, _value: string): void { shape.set("fill", "yellow"); }
  }
  class HighPriorityHandler implements AttributeHandler {
    get name(): string { return "high-fill"; }
    get priority(): number { return 10; }
    handles(shape: Shape, attr: string): boolean { return shape.id === "r2" && attr === "accent"; }
    apply(shape: Shape, _attr: string, value: string): void { shape.set("fill", value); }
    read(shape: Shape): string | undefined { return shape.attribute("fill"); }
  }
  app.attributeRegistry.register(new LowPriorityHandler());
  app.attributeRegistry.register(new HighPriorityHandler());

  assert.equal(app.cli.execute("set r2 accent purple"), 'rect#r2 updated: accent="purple"');
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "purple");
  app.cli.execute("undo");
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "green");

  // 注册同最高优先级处理器 -> 显式报冲突错误，防止未定义覆盖
  class TiedPriorityHandler implements AttributeHandler {
    get name(): string { return "tied-fill"; }
    get priority(): number { return 10; }
    handles(shape: Shape, attr: string): boolean { return shape.id === "r2" && attr === "accent"; }
    apply(shape: Shape): void { shape.set("fill", "pink"); }
  }
  app.attributeRegistry.register(new TiedPriorityHandler());
  assert.throws(() => app.cli.execute("set r2 accent cyan"), /ambiguous attribute handlers for r2\.accent: high-fill, tied-fill/);
  assert.equal(app.session.requireDocument().find("r2").attribute("fill"), "green");
});

test("PluginLoader handles all four failure modes, invalid config, duplicates, options, enabled=false and rollback", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-plugin-loader-"));
  try {
    // 1. 正常插件（接收 options 并注册一个装饰器）
    const okDir = path.join(dir, "plugin-ok");
    fs.mkdirSync(okDir);
    fs.writeFileSync(path.join(okDir, "package.json"), JSON.stringify({
      name: "plugin-ok",
      main: "./index.js",
      contributes: { decorators: ["ok-tag"] },
    }));
    fs.writeFileSync(path.join(okDir, "index.js"), `
      exports.default = {
        activate(ctx, options) {
          const suffix = (options && options.suffix) || "[OK]";
          ctx.registerTreeDecorator({ name: "ok-tag", decorate: ({ shape }) => shape ? suffix : undefined });
        }
      };
    `);

    // 2. 禁用插件（即使代码抛错也不应被加载）
    const disabledDir = path.join(dir, "plugin-disabled");
    fs.mkdirSync(disabledDir);
    fs.writeFileSync(path.join(disabledDir, "package.json"), JSON.stringify({ name: "plugin-disabled", main: "./index.js" }));
    fs.writeFileSync(path.join(disabledDir, "index.js"), `throw new Error("must not load disabled plugin");`);

    // 3. 无默认导出插件
    const noDefaultDir = path.join(dir, "plugin-no-default");
    fs.mkdirSync(noDefaultDir);
    fs.writeFileSync(path.join(noDefaultDir, "package.json"), JSON.stringify({ name: "plugin-no-default", main: "./index.js" }));
    fs.writeFileSync(path.join(noDefaultDir, "index.js"), `exports.activate = () => {};`);

    // 4. contributes 声明与实际注册不一致（同时先注册了一个装饰器，必须全部回滚）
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

    // 5. activate 中途抛错（先注册的装饰器和事件订阅必须全部回滚）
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

    // 6. 重复注册（尝试注册已存在的 ok-tag 及新装饰器，整包回滚）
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

    // 7. 模块存在，但内部依赖缺失（不应误报为顶层 plugin not found）
    const brokenDepDir = path.join(dir, "plugin-broken-dep");
    fs.mkdirSync(brokenDepDir);
    fs.writeFileSync(path.join(brokenDepDir, "package.json"), JSON.stringify({
      name: "plugin-broken-dep",
      main: "./index.js",
      contributes: {},
    }));
    fs.writeFileSync(path.join(brokenDepDir, "index.js"), `require("./nonexistent-internal-helper");`);

    const configPath = path.join(dir, "plugins.config.json");
    fs.writeFileSync(configPath, JSON.stringify({
      plugins: [
        { module: "./plugin-ok", options: { suffix: "[CUSTOM]" } },
        { module: "./plugin-disabled", enabled: false },
        { module: "./does-not-exist" },
        { module: "./plugin-no-default" },
        { module: "./plugin-mismatch" },
        { module: "./plugin-fail" },
        { module: "./plugin-dup" },
        { module: "./plugin-broken-dep" },
      ],
    }));

    const errors: string[] = [];
    const app = new AppHost().create({
      store: new MemoryStore(),
      configPath,
      reportError: msg => errors.push(msg),
    });

    // 验证四类错误、重复注册、内部依赖失败的精确消息
    assert.ok(errors.some(e => e === "error: plugin not found: ./does-not-exist"), errors.join("\n"));
    assert.ok(errors.some(e => e === "error: plugin has no default export: ./plugin-no-default"), errors.join("\n"));
    assert.ok(errors.some(e => e.startsWith("error: plugin manifest mismatch: plugin-mismatch (declared:")), errors.join("\n"));
    assert.ok(errors.some(e => e === "error: plugin failed to activate: plugin-fail (boom in activate)"), errors.join("\n"));
    assert.ok(errors.some(e => e === "error: duplicate registration: decorators/ok-tag"), errors.join("\n"));
    assert.ok(
      errors.some(e => e.startsWith("error: plugin failed to activate: plugin-broken-dep (")),
      `broken internal dependency must report failed to activate, got:\n${errors.join("\n")}`,
    );
    assert.ok(!errors.some(e => e === "error: plugin not found: ./plugin-broken-dep"));

    // 验证回滚彻底，仅 plugin-ok 生效，主程序正常运行
    assert.deepEqual(app.decoratorRegistry.names(), ["ok-tag"]);
    app.cli.execute("init");
    app.cli.execute("create rect r1 0 0 10 20");
    assert.match(app.cli.execute("tree"), /rect#r1  x=0 y=0 w=10 h=20 \[CUSTOM\]/);

    // 8. 验证非法配置语法/结构报错后仍以默认内置能力启动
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

    // 验证空结构非法（plugins 不是数组）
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
