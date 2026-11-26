import test from "node:test";
import assert from "node:assert/strict";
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

test("ModifiedStarDecorator state machine covers init, edit, save, re-edit, undo to savepoint, redo and instance isolation", () => {
  const decoratorA = new ModifiedStarDecorator();
  const decoratorB = new ModifiedStarDecorator();
  const registryA = new TreeDecoratorRegistry();
  registryA.register(decoratorA);
  const rendererA = new TreeRenderer(registryA);

  // 1. init 基线：无星号
  const doc0 = new Document(400, 300);
  decoratorA.handleEvent({ type: "init", document: doc0 });
  decoratorB.handleEvent({ type: "init", document: doc0 });
  assert.equal(rendererA.render(doc0), "svg (400x300)");

  // 2. 新建节点：立即标 *，且不影响独立实例 decoratorB
  const doc1 = doc0.clone();
  doc1.add(new StubNode("r1", 10));
  decoratorA.handleEvent({ type: "edit", before: doc0, after: doc1 });
  assert.equal(rendererA.render(doc1), "svg (400x300) *\n└── rect#r1 x=10 *");
  assert.equal(decoratorB.decorate({ document: doc1, shape: undefined }), undefined);

  // 3. 保存：所有 * 清空
  decoratorA.handleEvent({ type: "save", document: doc1, path: "a.svg" });
  assert.equal(rendererA.render(doc1), "svg (400x300)\n└── rect#r1 x=10");

  // 4. 再编辑：修改 r1 标 *
  const doc2 = doc1.clone();
  doc2.find("r1").set("fill", "red");
  decoratorA.handleEvent({ type: "edit", before: doc1, after: doc2 });
  assert.equal(rendererA.render(doc2), "svg (400x300) *\n└── rect#r1 x=10 fill=red *");

  // 5. undo 回到保存点：* 消失
  decoratorA.handleEvent({ type: "undo", before: doc2, after: doc1 });
  assert.equal(rendererA.render(doc1), "svg (400x300)\n└── rect#r1 x=10");

  // 6. redo：* 重新出现
  decoratorA.handleEvent({ type: "redo", before: doc1, after: doc2 });
  assert.equal(rendererA.render(doc2), "svg (400x300) *\n└── rect#r1 x=10 fill=red *");
});

test("modified-star coexists independently with (box) decorator in deterministic order", () => {
  const store = new MemoryStore();
  const app = new AppHost().create({ store });
  app.cli.execute("init 800 600");
  app.cli.execute("create g flowchart");
  app.cli.execute('create box n1 120 100 160 60 "处理数据" in flowchart');
  app.cli.execute("create line arrow1 280 130 520 130 black in flowchart");

  // 新建尚未保存：box 行同时呈现 (box) 与 *，且按固定顺序拼接为 (box) *
  const beforeSaveTree = app.cli.execute("tree");
  assert.match(beforeSaveTree, /^svg \(800x600\) \*/);
  assert.match(beforeSaveTree, /├── g#n1 \(box\) \*/);

  // 保存后所有 * 清除，仅保留 (box)
  app.cli.execute("save flow.svg");
  const savedTree = app.cli.execute("tree");
  assert.doesNotMatch(savedTree, /\*/);
  assert.match(savedTree, /├── g#n1 \(box\)$|├── g#n1 \(box\)\n/);

  // 修改 box 的 fill -> 仅根行 svg 与内部 rect#n1-rect 标 *，中间容器 g#flowchart 和 g#n1 不传播 *
  app.cli.execute("set n1 fill #f5a623");
  const editedTree = app.cli.execute("tree");
  assert.equal(editedTree, [
    "svg (800x600) *",
    "└── g#flowchart",
    "    ├── g#n1 (box)",
    "    │   ├── rect#n1-rect  x=120 y=100 w=160 h=60 fill=#f5a623 *",
    '    │   └── text#n1-label (140,135) "处理数据"',
    "    └── line#arrow1  (280,130) -> (520,130) stroke=black",
  ].join("\n"));

  // undo 回到保存点 -> 所有 * 再次清空
  app.cli.execute("undo");
  assert.equal(app.cli.execute("tree"), savedTree);
});
