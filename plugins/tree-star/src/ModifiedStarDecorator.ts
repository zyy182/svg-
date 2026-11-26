import type { Document } from "../../../src/kernel/domain/Document";
import type { SessionEvent } from "../../../src/kernel/extension/SessionEvent";
import type { TreeDecorator, TreeNodeContext } from "../../../src/kernel/extension/TreeDecorator";

/**
 * modified-star 结构树装饰器：
 * - 所有状态封装于实例私有字段，不使用任何模块级状态；
 * - 采用“内容与上次保存点/初始基线对比”的 dirty 语义：undo 回到保存点后 `*` 自动消失；
 * - 根行 `svg (...)` 在文档整体相对基线有变化时标 `*`，图形行仅在其自身状态相对基线变化（或新建）时标 `*`，
 *   不向中间祖先容器传播。
 */
export class ModifiedStarDecorator implements TreeDecorator {
  private savedDocumentSvg: string | undefined;
  private savedSignatures = new Map<string, string>();
  private dirtyIds = new Set<string>();
  private documentDirty = false;

  get name(): string { return "modified-star"; }
  get order(): number { return 100; }

  handleEvent(event: SessionEvent): void {
    const handlers: Readonly<Record<SessionEvent["type"], () => void>> = {
      init: () => this.captureBaseline((event as Extract<SessionEvent, { type: "init" }>).document),
      read: () => this.captureBaseline((event as Extract<SessionEvent, { type: "read" }>).document),
      save: () => this.captureBaseline((event as Extract<SessionEvent, { type: "save" }>).document),
      resize: () => this.recompute((event as Extract<SessionEvent, { type: "resize" }>).document),
      edit: () => this.recompute((event as Extract<SessionEvent, { type: "edit" }>).after),
      undo: () => this.recompute((event as Extract<SessionEvent, { type: "undo" }>).after),
      redo: () => this.recompute((event as Extract<SessionEvent, { type: "redo" }>).after),
    };
    handlers[event.type]();
  }

  decorate(context: TreeNodeContext): string | undefined {
    if (context.shape === undefined) {
      return this.documentDirty ? "*" : undefined;
    }
    return this.dirtyIds.has(context.shape.id) ? "*" : undefined;
  }

  private captureBaseline(document: Document): void {
    this.savedDocumentSvg = document.toSvg();
    this.savedSignatures = new Map<string, string>();
    for (const shape of document.all()) {
      this.savedSignatures.set(shape.id, shape.ownSignature());
    }
    this.dirtyIds.clear();
    this.documentDirty = false;
  }

  private recompute(document: Document): void {
    if (this.savedDocumentSvg === undefined) {
      this.captureBaseline(document);
      return;
    }
    this.documentDirty = document.toSvg() !== this.savedDocumentSvg;
    const nextDirty = new Set<string>();
    for (const shape of document.all()) {
      const baselineSig = this.savedSignatures.get(shape.id);
      if (baselineSig === undefined || baselineSig !== shape.ownSignature()) {
        nextDirty.add(shape.id);
      }
    }
    this.dirtyIds = nextDirty;
  }
}
