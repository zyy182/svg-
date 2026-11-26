import { EditorError } from "./EditorError";
import { Shape } from "./Shape";
import type { ShapeContainer } from "./ShapeContainer";

/**
 * 复合容器图形抽象基类（Composite 模式）。
 * 为普通分组与复合图形插件提供统一的子树管理、环检测与不变量保护钩子。
 */
export abstract class CompositeShape extends Shape implements ShapeContainer {
  private readonly items: Shape[] = [];

  protected constructor(id: string) {
    super(id, {}, []);
  }

  get children(): readonly Shape[] { return Object.freeze([...this.items]); }
  override asContainer(): ShapeContainer { return this; }
  asShape(): Shape { return this; }
  override descendants(): readonly Shape[] { return this.items.flatMap(child => [child, ...child.descendants()]); }

  /** 子类可覆写以保护必要子部件不被外部命令直接移除或移走。 */
  protected validateRemoval(_shape: Shape): void {
    // 默认普通容器允许移除任意子节点
  }

  /** 子类可覆写以拒绝不合法的 ungroup（例如复合图形 box）。 */
  validateUngroup(): void {
    // 默认普通容器允许解组（根级限制由 Document 统一检查）
  }

  /** 查找直接子节点（按 id），便于子类或属性处理器安全访问内部部件。 */
  findDirectChild(id: string): Shape | undefined {
    return this.items.find(child => child.id === id);
  }

  insert(shape: Shape, index = this.items.length): void {
    for (let parent: ShapeContainer | undefined = this; parent; parent = parent.parent) {
      if (parent === shape.asContainer()) {
        throw new EditorError(`cannot move a container into its own descendant: ${shape.id}`);
      }
    }
    if (!Number.isInteger(index) || index < 0 || index > this.items.length) {
      throw new EditorError("invalid insertion index");
    }
    shape.parent?.remove(shape);
    this.items.splice(Math.min(index, this.items.length), 0, shape);
    shape.bindParent(this);
  }

  remove(shape: Shape): void {
    const index = this.items.indexOf(shape);
    if (index < 0) throw new EditorError(`no such child: ${shape.id}`);
    this.validateRemoval(shape);
    this.items.splice(index, 1);
    shape.bindParent(undefined);
  }

  reorder(shape: Shape, front: boolean): void {
    const index = this.items.indexOf(shape);
    if (index < 0) throw new EditorError(`no such child: ${shape.id}`);
    this.items.splice(index, 1);
    this.items.splice(front ? this.items.length : 0, 0, shape);
  }

  override move(dx: number, dy: number): void {
    for (const child of this.items) child.move(dx, dy);
  }

  override scale(factor: number): void {
    super.scale(factor);
    for (const child of this.items) child.scale(factor);
  }

  protected copyChildrenTo(target: CompositeShape): void {
    this.copyAppearanceTo(target);
    for (const child of this.items) target.insert(child.clone());
  }

  override summary(): string { return `${this.label} ${this.paintSummary()}`.trimEnd(); }
  protected override contentSvg(): string { return this.items.map(child => child.toSvg()).join(""); }
  protected override ownContentSignature(): string { return ""; }
}
