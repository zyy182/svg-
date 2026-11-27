import test from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { AppHost } from "../../../src/host/AppHost";
import { Document } from "../../../src/kernel/domain/Document";
import { Shape } from "../../../src/kernel/domain/Shape";
import { TreeDecoratorRegistry } from "../../../src/kernel/extension/TreeDecoratorRegistry";
import { TreeRenderer } from "../../../src/kernel/extension/TreeRenderer";
import { MemoryStore } from "../../../test/helpers/MemoryStore";
import { ModifiedStarDecorator } from "../src/ModifiedStarDecorator";

class StubNode extends Shape {
  constructor(id: string, x: number) { super(id, { x }, ["x"]); }
  override get type(): string { return "rect"; }
  override move(dx: number): void { this.offset(["x"], [], dx, 0); }
  override clone(): StubNode {
    const copy = new StubNode(this.id, this.value("x"));
    this.copyAppearanceTo(copy);
    return copy;
  }
  override summary(): string { return `${this.label} x=${this.value("x")} ${this.paintSummary()}`.trimEnd(); }
}

test("ModifiedStarDecorator state machine covers init, edit, save, re-edit, undo to savepoint, redo, and missing-init first edit", () => {
  const decoratorA = new ModifiedStarDecorator();
  const decoratorB = new ModifiedStarDecorator();
  const registryA = new TreeDecoratorRegistry();
  registryA.register(decoratorA);
  const rendererA = new TreeRenderer(registryA);

  // 1. 缺失 init 时直接收到 edit：以 event.before 建基线，绝不把 event.after 误作干净保存点
  const lateDecorator = new ModifiedStarDecorator();
  const baseDoc = new Document(400, 300);
  const afterEditDoc = baseDoc.clone();
  afterEditDoc.add(new StubNode("late", 1));
  lateDecorator.handleEvent({ type: "edit", before: baseDoc, after: afterEditDoc });
  assert.equal(lateDecorator.decorate({ document: afterEditDoc, shape: undefined }), "*");
  assert.equal(lateDecorator.decorate({ document: afterEditDoc, shape: afterEditDoc.find("late") }), "*");

  // 缺失 init 时收到 resize 也标脏
  const lateResizeDecorator = new ModifiedStarDecorator();
  lateResizeDecorator.handleEvent({ type: "resize", document: baseDoc });
  assert.equal(lateResizeDecorator.decorate({ document: baseDoc, shape: undefined }), "*");

  // 2. 完整生命周期：init -> 新建 -> 保存 -> 再编辑 -> undo 回保存点 -> redo
  const doc0 = new Document(400, 300);
  decoratorA.handleEvent({ type: "init", document: doc0 });
  decoratorB.handleEvent({ type: "init", document: doc0 });
  assert.equal(rendererA.render(doc0), "svg (400x300)");

  const doc1 = doc0.clone();
  doc1.add(new StubNode("r1", 10));
  decoratorA.handleEvent({ type: "edit", before: doc0, after: doc1 });
  assert.equal(rendererA.render(doc1), "svg (400x300) *\n└── rect#r1 x=10 *");
  assert.equal(decoratorB.decorate({ document: doc1, shape: undefined }), undefined);

  decoratorA.handleEvent({ type: "save", document: doc1, path: "a.svg" });
  assert.equal(rendererA.render(doc1), "svg (400x300)\n└── rect#r1 x=10");

  const doc2 = doc1.clone();
  doc2.find("r1").set("fill", "red");
  decoratorA.handleEvent({ type: "edit", before: doc1, after: doc2 });
  assert.equal(rendererA.render(doc2), "svg (400x300) *\n└── rect#r1 x=10 fill=red *");

  decoratorA.handleEvent({ type: "undo", before: doc2, after: doc1 });
  assert.equal(rendererA.render(doc1), "svg (400x300)\n└── rect#r1 x=10");

  decoratorA.handleEvent({ type: "redo", before: doc1, after: doc2 });
  assert.equal(rendererA.render(doc2), "svg (400x300) *\n└── rect#r1 x=10 fill=red *");
});

test("modified-star coexists with (box), marks container on reorder/delete, survives failed save, and isolates concurrent AppHosts", () => {
  const storeA = new MemoryStore();
  const storeB = new MemoryStore();
  const appA = new AppHost().create({ store: storeA });
  const appB = new AppHost().create({ store: storeB, configPath: path.resolve("plugins.config.json") });

  appA.cli.execute("init 800 600");
  appB.cli.execute("init 800 600");
  appA.cli.execute("create g flowchart");
  appA.cli.execute('create box n1 120 100 160 60 "处理数据" in flowchart');
  appA.cli.execute("create line arrow1 280 130 520 130 black in flowchart");

  // 并发 AppHost 隔离：appA 编辑绝不污染 appB
  assert.equal(appB.cli.execute("tree"), "svg (800x600)");

  // 新建尚未保存：box 行同时呈现 (box) 与 *，且稳定输出为 (box) *
  const beforeSaveTree = appA.cli.execute("tree");
  assert.match(beforeSaveTree, /^svg \(800x600\) \*/);
  assert.match(beforeSaveTree, /├── g#n1 \(box\) \*/);

  // save 失败不得清空 *
  storeA.setWriteFailure(true);
  assert.throws(() => appA.cli.execute("save flow.svg"), /cannot write file/);
  assert.match(appA.cli.execute("tree"), /^svg \(800x600\) \*/);
  storeA.setWriteFailure(false);

  // 保存后所有 * 清除，仅保留 (box)
  appA.cli.execute("save flow.svg");
  const savedTree = appA.cli.execute("tree");
  assert.doesNotMatch(savedTree, /\*/);
  assert.match(savedTree, /├── g#n1 \(box\)\n/);

  // 仅修改子图形属性 -> 根行 svg 与 rect#n1-rect 标 *，中间容器 g#flowchart 与 g#n1 不传播 *
  appA.cli.execute("set n1 fill #f5a623");
  assert.equal(appA.cli.execute("tree"), [
    "svg (800x600) *",
    "└── g#flowchart",
    "    ├── g#n1 (box)",
    "    │   ├── rect#n1-rect  x=120 y=100 w=160 h=60 fill=#f5a623 *",
    '    │   └── text#n1-label (140,135) "处理数据"',
    "    └── line#arrow1  (280,130) -> (520,130) stroke=black",
  ].join("\n"));

  // 多步编辑后连续 undo 回到保存点 -> * 全部清除
  appA.cli.execute('set n1 label "处理数据 v2"');
  appA.cli.execute("undo");
  appA.cli.execute("undo");
  assert.equal(appA.cli.execute("tree"), savedTree);

  // 容器直接子序列变更（front 重排 / delete 子节点）-> 直接父容器 g#flowchart 标 *，undo 后消失
  appA.cli.execute("front n1");
  assert.match(appA.cli.execute("tree flowchart"), /^g#flowchart \*/);
  appA.cli.execute("undo");
  assert.doesNotMatch(appA.cli.execute("tree flowchart"), /\*/);

  appA.cli.execute("delete arrow1");
  assert.match(appA.cli.execute("tree flowchart"), /^g#flowchart \*/);
  appA.cli.execute("undo");
  assert.doesNotMatch(appA.cli.execute("tree flowchart"), /\*/);

  // canvas resize 标脏根行；read 重新读入刷新基线清空 *
  appA.cli.execute("canvas 640 480");
  assert.match(appA.cli.execute("tree"), /^svg \(640x480\) \*/);
  appA.cli.execute("read flow.svg");
  assert.doesNotMatch(appA.cli.execute("tree"), /\*/);
});
