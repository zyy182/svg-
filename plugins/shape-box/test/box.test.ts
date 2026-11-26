import test from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { AppHost } from "../../../src/host/AppHost";
import { Document } from "../../../src/kernel/domain/Document";
import { EditorError } from "../../../src/kernel/domain/EditorError";
import { Shape } from "../../../src/kernel/domain/Shape";
import { AttributeHandlerRegistry } from "../../../src/kernel/extension/AttributeHandlerRegistry";
import type { ShapeProvider } from "../../../src/kernel/extension/ShapeProvider";
import { ShapeRegistry } from "../../../src/kernel/extension/ShapeRegistry";
import { TreeDecoratorRegistry } from "../../../src/kernel/extension/TreeDecoratorRegistry";
import { TreeRenderer } from "../../../src/kernel/extension/TreeRenderer";
import { MemoryStore } from "../../../test/helpers/MemoryStore";
import boxPlugin, { BoxShape } from "../src/index";

// 独立测试替身：验证 box 插件可在不依赖 builtin-shapes 的隔离环境中完成全部单元测试
class StubRect extends Shape {
  constructor(id: string, x: number, y: number, w: number, h: number) {
    super(id, { x, y, width: w, height: h }, ["x", "y", "width", "height"], new Set(["width", "height"]));
  }
  override get type(): string { return "rect"; }
  override move(dx: number, dy: number): void { this.offset(["x"], ["y"], dx, dy); }
  override clone(): StubRect {
    const c = new StubRect(this.id, this.value("x"), this.value("y"), this.value("width"), this.value("height"));
    this.copyAppearanceTo(c); return c;
  }
  override summary(): string { return `${this.label} x=${this.value("x")} y=${this.value("y")} ${this.paintSummary()}`.trimEnd(); }
}

class StubText extends Shape {
  constructor(id: string, x: number, y: number, private content: string) { super(id, { x, y }, ["x", "y"]); }
  override get type(): string { return "text"; }
  override move(dx: number, dy: number): void { this.offset(["x"], ["y"], dx, dy); }
  override set(attr: string, value: string): void {
    if (attr === "text") this.content = value; else super.set(attr, value);
  }
  override attribute(key: string): string | undefined { return key === "text" ? this.content : super.attribute(key); }
  override clone(): StubText {
    const c = new StubText(this.id, this.value("x"), this.value("y"), this.content);
    this.copyAppearanceTo(c); return c;
  }
  override summary(): string { return `${this.label} "${this.content}"`; }
  protected override contentSvg(): string { return this.content; }
}

function createIsolatedBoxTestEnv(options?: Record<string, unknown>) {
  const shapes = new ShapeRegistry();
  const attributes = new AttributeHandlerRegistry();
  const decorators = new TreeDecoratorRegistry();

  const stubRectProvider: ShapeProvider = {
    name: "rect",
    helpSyntax: "create rect ...",
    create(id, args) {
      const r = new StubRect(id, Number(args[0]), Number(args[1]), Number(args[2]), Number(args[3]));
      if (args[4]) r.set("fill", args[4]);
      return r;
    },
    matchesSvg: tag => tag === "rect",
    fromSvg: (_el, id) => new StubRect(id, 0, 0, 10, 10),
  };
  const stubTextProvider: ShapeProvider = {
    name: "text",
    helpSyntax: "create text ...",
    create: (id, args) => new StubText(id, Number(args[0]), Number(args[1]), args[2]!),
    matchesSvg: tag => tag === "text",
    fromSvg: (el, id) => new StubText(id, 0, 0, el.text),
  };
  shapes.register(stubRectProvider);
  shapes.register(stubTextProvider);

  boxPlugin.activate({
    registerShape: p => shapes.register(p),
    registerCommand: () => undefined,
    registerTreeDecorator: d => decorators.register(d),
    registerAttributeHandler: h => attributes.register(h),
    onSessionEvent: () => () => undefined,
  }, options);

  return { shapes, attributes, decorators, renderer: new TreeRenderer(decorators) };
}

test("box plugin works independently with stub providers for creation, attributes, decorator and options", () => {
  const { shapes, attributes, renderer } = createIsolatedBoxTestEnv({ fill: "#eeeeee" });
  const doc = new Document(800, 600);
  const box = shapes.create("box", "n1", ["120", "100", "160", "60", "开始"]);
  assert.ok(box instanceof BoxShape);
  doc.add(box);

  assert.equal(doc.find("n1-rect").attribute("fill"), "#eeeeee");
  assert.equal(doc.find("n1-label").attribute("text"), "开始");
  assert.match(doc.toSvg(), /<g id="n1" data-kind="box">/);

  attributes.apply(doc, "n1", "fill", "#f5a623");
  attributes.apply(doc, "n1", "label", "处理数据 v2");
  assert.equal(attributes.read(doc, "n1", "fill"), "#f5a623");
  assert.equal(attributes.read(doc, "n1", "label"), "处理数据 v2");
  assert.equal(doc.find("n1-rect").attribute("fill"), "#f5a623");
  assert.equal(doc.find("n1-label").attribute("text"), "处理数据 v2");

  const treeOut = renderer.render(doc);
  assert.match(treeOut, /g#n1 \(box\)/);
});

test("box via config assembly (Method B) supports full flowchart workflow, invariants, undo/redo and roundtrip", () => {
  const store = new MemoryStore();
  const app = new AppHost().create({
    store,
    configPath: path.resolve("plugins.config.json"),
  });

  // 复现 Phase 1 §6.1 版本 B 流程图会话
  app.cli.execute("init 800 600");
  app.cli.execute("create g flowchart");
  app.cli.execute('create box n1 120 100 160 60 "开始" in flowchart');
  app.cli.execute('create box n2 520 100 160 60 "处理数据" in flowchart');
  app.cli.execute("create line arrow1 280 130 520 130 black in flowchart");

  assert.equal(app.cli.execute("set n1 fill #4a90d9"), 'g#n1 updated: fill="#4a90d9"');
  assert.equal(app.cli.execute("set n2 fill #f5a623"), 'g#n2 updated: fill="#f5a623"');
  assert.equal(app.cli.execute('set n2 label "处理数据 v2"'), 'g#n2 updated: label="处理数据 v2"');

  // 验证 set fill 与 set label 各自为独立 undo 单元
  assert.equal(app.cli.execute("undo"), 'g#n2 updated: label="处理数据"');
  assert.equal(app.session.requireDocument().find("n2-label").attribute("text"), "处理数据");
  assert.equal(app.cli.execute("redo"), 'g#n2 updated: label="处理数据 v2"');
  assert.equal(app.session.requireDocument().find("n2-label").attribute("text"), "处理数据 v2");

  // 整体 move、嵌套 box 与 stats 统计
  app.cli.execute("move n2 0 100");
  assert.equal(app.session.requireDocument().find("n2-rect").attribute("y"), "200");
  assert.equal(app.session.requireDocument().find("n2-label").attribute("y"), "235");
  app.cli.execute("undo");
  assert.equal(app.session.requireDocument().find("n2-rect").attribute("y"), "100");

  assert.equal(app.cli.execute("stats"), "rect: 2  text: 2  line: 1  (total 5, containers 3)");

  // 支持再嵌套 box
  app.cli.execute('create box inner 130 110 40 20 "子框" in n1');
  assert.equal(app.session.requireDocument().find("inner").parent?.label, "g#n1");
  app.cli.execute("undo");

  // 保护不变量：ungroup 拒绝 box；直接删除、移走、分组必要子部件被拒绝
  const beforeGuard = app.session.requireDocument().toSvg();
  assert.throws(() => app.cli.execute("ungroup n1"), { message: "cannot ungroup box: n1" });
  assert.throws(() => app.cli.execute("delete n1-rect"), /cannot remove required child n1-rect from box n1/);
  assert.throws(() => app.cli.execute("delete n1-label"), /cannot remove required child n1-label from box n1/);
  assert.throws(() => app.cli.execute("addto flowchart n1-rect"), /cannot remove required child n1-rect from box n1/);
  assert.throws(() => app.cli.execute("group bad n1-rect arrow1"), /cannot remove required child n1-rect from box n1/);
  assert.equal(app.session.requireDocument().toSvg(), beforeGuard);

  // 同级重排 box 内部元素仍允许；整块删除 box 成功且可 undo
  app.cli.execute("front n1-rect");
  app.cli.execute("undo");
  app.cli.execute("delete n1");
  assert.throws(() => app.session.requireDocument().find("n1-rect"), /no such shape/);
  app.cli.execute("undo");
  assert.ok(app.session.requireDocument().find("n1") instanceof BoxShape);

  // 子部件 ID 冲突：创建前已有 n3-rect 时整条命令失败且不留容器或子部件
  app.cli.execute("create rect n3-rect 0 0 10 10");
  const beforeConflict = app.session.requireDocument().toSvg();
  assert.throws(() => app.cli.execute('create box n3 0 0 50 50 "冲突"'), { message: "id already exists: n3-rect" });
  assert.equal(app.session.requireDocument().toSvg(), beforeConflict);
  assert.throws(() => app.session.requireDocument().find("n3"), /no such shape/);
  assert.throws(() => app.session.requireDocument().find("n3-label"), /no such shape/);

  // 序列化与读回：装了插件读回为 BoxShape；未装插件降级为普通 g
  const svgText = app.session.requireDocument().toSvg();
  assert.match(svgText, /data-kind="box"/);
  const reloadedWithBox = app.codec.parse(svgText).document;
  assert.ok(reloadedWithBox.find("n1") instanceof BoxShape);
  assert.match(app.treeRenderer.render(reloadedWithBox), /g#n1 \(box\)/);

  const baselineApp = new AppHost().create({ store: new MemoryStore(), disableOptionalPlugins: true });
  const degraded = baselineApp.codec.parse(svgText).document;
  assert.equal(degraded.find("n1").type, "g");
  assert.equal(degraded.find("n1") instanceof BoxShape, false);
  assert.match(degraded.toSvg(), /data-kind="box"/);

  // 读回边界：缺失必要子部件 / 类型错误 / 重复 ID 必须拒绝整个读入并保持原文档
  const activeBeforeInvalid = app.session.requireDocument().toSvg();
  const brokenCases = [
    '<svg><g id="bad1" data-kind="box"><rect id="bad1-rect" width="10" height="10"/></g></svg>',
    '<svg><g id="bad2" data-kind="box"><circle id="bad2-rect" r="5"/><text id="bad2-label">Hi</text></g></svg>',
    '<svg><g id="bad3" data-kind="box"><rect id="bad3-rect" width="10" height="10"/><text id="bad3-rect">dup</text></g></svg>',
  ];
  for (const broken of brokenCases) {
    assert.throws(() => app.codec.parse(broken), EditorError, broken);
  }
  assert.equal(app.session.requireDocument().toSvg(), activeBeforeInvalid);
});
