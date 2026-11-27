import type { Document } from "../../../src/kernel/domain/Document";
import type { Shape } from "../../../src/kernel/domain/Shape";
import type { SessionEvent } from "../../../src/kernel/extension/SessionEvent";
import type { TreeDecorator, TreeNodeContext } from "../../../src/kernel/extension/TreeDecorator";

/**
 * modified-star 结构树装饰器：
 * - 所有状态封装于实例私有字段，严禁模块级状态；
 * - 在插件侧基于公开只读属性与容器子序列计算指纹，不污染核心 Shape 基类；
 * - 采用“与上次保存点/初始基线内容对比”的 dirty 语义：undo 回到保存点后 `*` 自动消失；
 * - 根行 `svg (...)` 在文档整体相对基线存在任意差异时标 `*`；
 *   图形行在其自身状态变化、新建，或作为容器其直接子元素增删/重排时标 `*`，
 *   单纯子图形属性变动不向祖先容器传播。
 */
export class ModifiedStarDecorator implements TreeDecorator {
  private savedDocumentSvg: string | undefined;
  private savedNodeFingerprints = new Map<string, string>();
  private dirtyIds = new Set<string>();
  private documentDirty = false;

  get name(): string { return "modified-star"; }
  get order(): number { return 100; }

  handleEvent(event: SessionEvent): void {
    switch (event.type) {
      case "init":
      case "read":
      case "save":
        this.captureBaseline(event.document);
        return;
      case "resize":
        if (this.savedDocumentSvg === undefined) {
          this.documentDirty = true;
          return;
        }
        this.recompute(event.document);
        return;
      case "edit":
      case "undo":
      case "redo":
        if (this.savedDocumentSvg === undefined) {
          this.captureBaseline(event.before);
        }
        this.recompute(event.after);
        return;
    }
  }

  decorate(context: TreeNodeContext): string | undefined {
    if (context.shape === undefined) {
      return this.documentDirty ? "*" : undefined;
    }
    return this.dirtyIds.has(context.shape.id) ? "*" : undefined;
  }

  private captureBaseline(document: Document): void {
    this.savedDocumentSvg = document.toSvg();
    this.savedNodeFingerprints = new Map<string, string>();
    for (const shape of document.all()) {
      this.savedNodeFingerprints.set(shape.id, this.fingerprint(shape));
    }
    this.dirtyIds.clear();
    this.documentDirty = false;
  }

  private recompute(document: Document): void {
    this.documentDirty = document.toSvg() !== this.savedDocumentSvg;
    const nextDirty = new Set<string>();
    for (const shape of document.all()) {
      const baseline = this.savedNodeFingerprints.get(shape.id);
      if (baseline === undefined || baseline !== this.fingerprint(shape)) {
        nextDirty.add(shape.id);
      }
    }
    this.dirtyIds = nextDirty;
  }

  private fingerprint(shape: Shape): string {
    const sortedAttrs = [...shape.ownAttributes()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const directChildIds = shape.asContainer()?.children.map(child => child.id) ?? [];
    return JSON.stringify({
      type: shape.type,
      parent: shape.parent?.label ?? "",
      attrs: sortedAttrs,
      children: directChildIds,
    });
  }
}
