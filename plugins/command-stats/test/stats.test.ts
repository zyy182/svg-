import test from "node:test";
import assert from "node:assert/strict";
import { DocumentSession } from "../../../src/kernel/application/DocumentSession";
import { DocumentStore } from "../../../src/kernel/application/DocumentStore";
import { Cli } from "../../../src/kernel/cli/Cli";
import { CommandRegistry } from "../../../src/kernel/cli/CommandRegistry";
import { CompositeShape } from "../../../src/kernel/domain/CompositeShape";
import type { Document } from "../../../src/kernel/domain/Document";
import { EditorError } from "../../../src/kernel/domain/EditorError";
import { Shape } from "../../../src/kernel/domain/Shape";
import statsPlugin from "../src/index";

// 独立测试替身：不依赖 builtin-shapes 或其他插件包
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

test("stats plugin counts leaves in DFS first-appearance order, counts containers excluding root, and does not alter undo history", () => {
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

  const doc: Document = session.requireDocument();
  const c1 = new StubContainer("g1");
  c1.insert(new StubLeaf("r1", "rect"));
  c1.insert(new StubLeaf("c1", "circle"));
  const c2 = new StubContainer("b1");
  c2.insert(new StubLeaf("r2", "rect"));
  c2.insert(new StubLeaf("t1", "text"));
  c2.insert(new StubLeaf("t2", "text"));
  c1.insert(c2);
  doc.add(c1);
  doc.add(new StubLeaf("r3", "rect"));

  const beforeSvg = doc.toSvg();
  const beforeHistory = session.historyCounts;
  assert.equal(cli.execute("stats"), "rect: 3  circle: 1  text: 2  (total 6, containers 2)");
  assert.equal(doc.toSvg(), beforeSvg);
  assert.deepEqual(session.historyCounts, beforeHistory);

  // 多余参数报错
  assert.throws(() => cli.execute("stats extra"), /invalid arguments/);
});
