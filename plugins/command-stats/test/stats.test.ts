import test from "node:test";
import assert from "node:assert/strict";
import { AppHost } from "../../../src/host/AppHost";
import { DocumentSession } from "../../../src/kernel/application/DocumentSession";
import { DocumentStore } from "../../../src/kernel/application/DocumentStore";
import { Cli } from "../../../src/kernel/cli/Cli";
import { CommandRegistry } from "../../../src/kernel/cli/CommandRegistry";
import { CompositeShape } from "../../../src/kernel/domain/CompositeShape";
import type { Document } from "../../../src/kernel/domain/Document";
import { EditorError } from "../../../src/kernel/domain/EditorError";
import { Shape } from "../../../src/kernel/domain/Shape";
import { MemoryStore } from "../../../test/helpers/MemoryStore";
import statsPlugin from "../src/index";

class StubStore extends DocumentStore {
  override read(): never { throw new EditorError("unused"); }
  override write(): void { /* unused */ }
}

class StubLeaf extends Shape {
  constructor(id: string, private readonly kind: string) { super(id, {}, []); }
  override get type(): string { return this.kind; }
  override move(): void { /* noop */ }
  override clone(): StubLeaf { return new StubLeaf(this.id, this.kind); }
  override summary(): string { return this.label; }
}

class StubContainer extends CompositeShape {
  constructor(id: string) { super(id); }
  override get type(): string { return "g"; }
  override clone(): StubContainer {
    const copy = new StubContainer(this.id);
    this.copyChildrenTo(copy);
    return copy;
  }
}

test("stats plugin handles empty doc, container-only doc, DFS order after reorder, and preserves undo/redo stacks", () => {
  const session = new DocumentSession(new StubStore(), id => new StubContainer(id));
  const registry = new CommandRegistry(session);
  statsPlugin.activate({
    registerShape: () => undefined,
    registerCommand: provider => registry.register(provider),
    registerTreeDecorator: () => undefined,
    registerAttributeHandler: () => undefined,
    onSessionEvent: () => () => undefined,
  });
  const cli = new Cli(session, registry);

  assert.ok(registry.help().includes("stats"));
  assert.throws(() => cli.execute("stats"), { message: "no document. use 'init' or 'read' first" });

  session.init(800, 600);
  assert.equal(cli.execute("stats"), "(total 0, containers 0)");

  // 仅有容器、无叶子图形
  const doc: Document = session.requireDocument();
  const c1 = new StubContainer("g1");
  doc.add(c1);
  assert.equal(cli.execute("stats"), "(total 0, containers 1)");

  c1.insert(new StubLeaf("r1", "rect"));
  c1.insert(new StubLeaf("c1", "circle"));
  const c2 = new StubContainer("b1");
  c2.insert(new StubLeaf("r2", "rect"));
  c2.insert(new StubLeaf("t1", "text"));
  c2.insert(new StubLeaf("t2", "text"));
  c1.insert(c2);
  doc.add(new StubLeaf("r3", "rect"));

  assert.equal(cli.execute("stats"), "rect: 3  circle: 1  text: 2  (total 6, containers 2)");

  // 重排子节点顺序后，类型输出顺序按新的首次出现顺序更新
  doc.reorder("c1", false);
  assert.equal(cli.execute("stats"), "circle: 1  rect: 3  text: 2  (total 6, containers 2)");
  assert.throws(() => cli.execute("stats extra"), /invalid arguments/);

  // 完整会话验证 stats 不破坏 undo/redo 历史栈
  const app = new AppHost().create({ store: new MemoryStore() });
  app.cli.execute("init");
  app.cli.execute("create rect r1 0 0 10 10");
  app.cli.execute("move r1 5 5");
  app.cli.execute("undo");
  const beforeHistory = app.session.historyCounts;
  assert.equal(app.cli.execute("stats"), "rect: 1  (total 1, containers 0)");
  assert.deepEqual(app.session.historyCounts, beforeHistory);
  app.cli.execute("redo");
  assert.equal(app.session.requireDocument().find("r1").attribute("x"), "5");
});
