import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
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
import { SvgCodec } from "../../../src/kernel/infrastructure/SvgCodec";
import { SvgFileStore } from "../../../src/kernel/infrastructure/SvgFileStore";
import { MemoryStore } from "../../../test/helpers/MemoryStore";
import boxPlugin, { BoxShape } from "../src/index";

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
    fromSvg(el, id) {
      const r = new StubRect(id, Number(el.attributes.x ?? 0), Number(el.attributes.y ?? 0), Number(el.attributes.width ?? 0), Number(el.attributes.height ?? 0));
      r.loadSvgAttributes(el.attributes);
      return r;
    },
  };
  const stubTextProvider: ShapeProvider = {
    name: "text",
    helpSyntax: "create text ...",
    create: (id, args) => new StubText(id, Number(args[0]), Number(args[1]), args[2]!),
    matchesSvg: tag => tag === "text",
    fromSvg(el, id) {
      const t = new StubText(id, Number(el.attributes.x ?? 0), Number(el.attributes.y ?? 0), el.text);
      t.loadSvgAttributes(el.attributes);
      return t;
    },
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

  return { shapes, attributes, decorators, renderer: new TreeRenderer(decorators), codec: new SvgCodec(shapes) };
}

test("box plugin works independently with stub providers including fromSvg validation and options fail-fast", () => {
  // 激活期非法 options.fill 立即 Fail-Fast
  assert.throws(() => createIsolatedBoxTestEnv({ fill: "" }), /non-empty string/);
  assert.throws(() => createIsolatedBoxTestEnv({ fill: "bad\u0000fill" }), /invalid XML character/);

  const { shapes, attributes, renderer, codec } = createIsolatedBoxTestEnv({ fill: "#eeeeee" });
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
  assert.match(renderer.render(doc), /g#n1 \(box\)/);

  // 隔离环境验证 fromSvg 往返、缺失子部件拒绝与参数异常拒绝
  const roundtrip = codec.parse(doc.toSvg()).document;
  assert.ok(roundtrip.find("n1") instanceof BoxShape);
  assert.equal(roundtrip.find("n1-rect").attribute("fill"), "#f5a623");
  assert.equal(roundtrip.find("n1-label").attribute("text"), "处理数据 v2");
  assert.throws(
    () => codec.parse('<svg><g id="bad" data-kind="box"><rect id="bad-rect" width="10" height="10"/></g></svg>'),
    /invalid box bad/,
  );
  assert.throws(() => shapes.create("box", "b", ["1", "2"]), /invalid parameters for box/);
  assert.throws(() => shapes.create("box", "b", ["1", "2", "-5", "10", "Hi"]), /nonnegative/);
});

test("box via config assembly supports full flowchart, scale, invariants, stroke inheritance, options.fill and session read rollback", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "svg-box-session-"));
  try {
    const customConfig = path.join(tmpDir, "box-options.json");
    fs.writeFileSync(customConfig, JSON.stringify({
      plugins: [
        { module: path.resolve("plugins/command-stats") },
        { module: path.resolve("plugins/shape-box"), options: { fill: "#4a90d9" } },
      ],
    }));

    const app = new AppHost().create({
      store: new SvgFileStore(new SvgCodec(new ShapeRegistry())), // 仅占位，下面直接使用真实 SvgFileStore
      configPath: customConfig,
    });
    const realApp = new AppHost().create({ configPath: customConfig });
    assert.ok(app.shapeRegistry.has("box"));

    // 复现 Phase 1 §6.1 版本 B 流程图并验证 options.fill 生效
    realApp.cli.execute("init 800 600");
    realApp.cli.execute("create g flowchart");
    realApp.cli.execute('create box n1 120 100 160 60 "开始" in flowchart');
    assert.equal(realApp.session.requireDocument().find("n1-rect").attribute("fill"), "#4a90d9");
    realApp.cli.execute('create box n2 520 100 160 60 "处理数据" in flowchart');
    realApp.cli.execute("create line arrow1 280 130 520 130 black in flowchart");

    assert.equal(realApp.cli.execute("set n2 fill #f5a623"), 'g#n2 updated: fill="#f5a623"');
    assert.equal(realApp.cli.execute('set n2 label "处理数据 v2"'), 'g#n2 updated: label="处理数据 v2"');
    // 未由 BoxAttributeHandler 处理的 stroke 遵循外层 <g> 继承属性；非法属性仍报错
    assert.equal(realApp.cli.execute("set n2 stroke black"), 'g#n2 updated: stroke="black"');
    assert.throws(() => realApp.cli.execute("set n2 x 10"), { message: "unknown attribute: x" });
    assert.throws(() => realApp.cli.execute("set n2 text hi"), { message: "unknown attribute: text" });
    assert.throws(() => realApp.cli.execute("set n2 unknown 1"), { message: "unknown attribute: unknown" });

    // 验证 set label 与 scale 各自作为单 undo 单元
    realApp.cli.execute("scale n2 2");
    assert.equal(realApp.session.requireDocument().find("n2-rect").attribute("width"), "320");
    realApp.cli.execute("undo");
    assert.equal(realApp.session.requireDocument().find("n2-rect").attribute("width"), "160");

    // 嵌套 box 及嵌套子部件移除保护
    realApp.cli.execute('create box inner 130 110 40 20 "子框" in n1');
    assert.throws(() => realApp.cli.execute("delete inner-rect"), /cannot remove required child inner-rect from box inner/);
    assert.throws(() => realApp.cli.execute("addto flowchart inner-label"), /cannot remove required child inner-label from box inner/);
    realApp.cli.execute("undo");

    // <id>-rect 与 <id>-label 单独冲突均整条失败
    realApp.cli.execute("create rect c1-rect 0 0 10 10");
    assert.throws(() => realApp.cli.execute('create box c1 0 0 20 20 "冲突1"'), { message: "id already exists: c1-rect" });
    assert.throws(() => realApp.session.requireDocument().find("c1"), /no such shape/);
    realApp.cli.execute('create text c2-label 0 0 "占位"');
    assert.throws(() => realApp.cli.execute('create box c2 0 0 20 20 "冲突2"'), { message: "id already exists: c2-label" });
    assert.throws(() => realApp.session.requireDocument().find("c2"), /no such shape/);
    assert.throws(() => realApp.session.requireDocument().find("c2-rect"), /no such shape/);

    // 保存后执行 move + undo 构造 redo 分支，验证 CLI read 畸形/深层伪装 box 失败时保留原文档、filePath 与 redo
    const savedPath = path.join(tmpDir, "flow.svg");
    realApp.cli.execute(`save "${savedPath}"`);
    realApp.cli.execute("move n1 10 0");
    realApp.cli.execute("undo");
    const beforeReadSvg = realApp.session.requireDocument().toSvg();
    const beforeHistory = realApp.session.historyCounts;

    const brokenFiles = [
      '<svg><g id="b1" data-kind="box"><rect id="b1-rect" width="10" height="10"/></g></svg>',
      '<svg><g id="b2" data-kind="box"><circle id="b2-rect" r="5"/><text id="b2-label">Hi</text></g></svg>',
      '<svg><g id="b3" data-kind="box"><g id="wrap"><rect id="b3-rect" width="10" height="10"/><text id="b3-label">Hidden</text></g></g></svg>',
    ];
    brokenFiles.forEach((xml, idx) => {
      const f = path.join(tmpDir, `broken-${idx}.svg`);
      fs.writeFileSync(f, xml);
      assert.throws(() => realApp.cli.execute(`read "${f}"`), EditorError);
      assert.equal(realApp.session.requireDocument().toSvg(), beforeReadSvg);
      assert.equal(realApp.session.filePath, savedPath);
      assert.deepEqual(realApp.session.historyCounts, beforeHistory);
    });
    realApp.cli.execute("redo");
    assert.equal(realApp.session.requireDocument().find("n1-rect").attribute("x"), "130");

    // 未装 box 插件时，降级读回为普通 g 且可执行 ungroup（非根级）
    const baselineApp = new AppHost().create({ disableOptionalPlugins: true });
    baselineApp.cli.execute(`read "${savedPath}"`);
    assert.equal(baselineApp.session.requireDocument().find("n1") instanceof BoxShape, false);
    assert.equal(baselineApp.cli.execute("ungroup n1"), "g#n1 ungrouped");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
