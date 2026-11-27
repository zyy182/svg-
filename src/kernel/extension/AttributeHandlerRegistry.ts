import type { Document } from "../domain/Document";
import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import type {
  AttributeContext,
  AttributeHandler,
  AttributeReadContext,
  ReadonlyDocumentView,
  ReadonlyShapeView,
} from "./AttributeHandler";

/**
 * 属性处理器注册表（内核侧）。
 * 负责契约校验、真只读查询隔离、优先级裁决、平局冲突拒绝、重入保护与异常规范化（失败绝不回退默认处理）。
 */
export class AttributeHandlerRegistry {
  private static readonly maxDelegationDepth = 16;
  private readonly handlers = new Map<string, AttributeHandler>();

  static validate(handler: AttributeHandler): void {
    if (!handler || typeof handler !== "object") {
      throw new EditorError("invalid attribute handler: expected object");
    }
    if (typeof handler.name !== "string" || !/^\S+$/.test(handler.name)) {
      throw new EditorError("invalid attribute handler: name must be a non-empty token without whitespace");
    }
    if (typeof handler.handles !== "function" || typeof handler.apply !== "function") {
      throw new EditorError(`invalid attribute handler '${handler.name}': missing handles or apply method`);
    }
    if (handler.read !== undefined && typeof handler.read !== "function") {
      throw new EditorError(`invalid attribute handler '${handler.name}': read must be a function`);
    }
    if (handler.priority !== undefined && (typeof handler.priority !== "number" || !Number.isFinite(handler.priority))) {
      throw new EditorError(`invalid attribute handler '${handler.name}': priority must be a finite number`);
    }
  }

  register(handler: AttributeHandler): void {
    AttributeHandlerRegistry.validate(handler);
    if (this.handlers.has(handler.name)) {
      throw new EditorError(`duplicate registration: attributes/${handler.name}`);
    }
    this.handlers.set(handler.name, handler);
  }

  has(name: string): boolean {
    return this.handlers.has(name);
  }

  names(): readonly string[] {
    return [...this.handlers.keys()];
  }

  apply(document: Document, shapeId: string, attr: string, value: string): void {
    this.applyInternal(document, shapeId, attr, value, new Set<string>(), 0);
  }

  /** 读取属性当前值，返回 { value, handledByWriteOnly } 供命令生成精准反馈。 */
  read(document: Document, shapeId: string, attr: string): string | undefined {
    const shape = document.find(shapeId);
    const shapeView = this.toReadonlyShape(shape);
    const readContext = this.createReadContext(document);
    const matched = this.resolveHandler(shapeView, attr, readContext);
    if (matched?.read) {
      try {
        return matched.read(shapeView, attr, readContext);
      } catch (error) {
        if (error instanceof EditorError) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        throw new EditorError(`attribute handler '${matched.name}' failed: ${reason}`);
      }
    }
    return shape.attribute(attr);
  }

  /** 判断指定属性是否命中了一个未提供 read() 的只写型处理器。 */
  isWriteOnlyHandled(document: Document, shapeId: string, attr: string): boolean {
    const shape = document.find(shapeId);
    const shapeView = this.toReadonlyShape(shape);
    const readContext = this.createReadContext(document);
    const matched = this.resolveHandler(shapeView, attr, readContext);
    return Boolean(matched && !matched.read && shape.attribute(attr) === undefined);
  }

  private applyInternal(
    document: Document,
    shapeId: string,
    attr: string,
    value: string,
    activeStack: Set<string>,
    depth: number,
  ): void {
    const key = `${shapeId}\0${attr}`;
    if (activeStack.has(key) || depth >= AttributeHandlerRegistry.maxDelegationDepth) {
      throw new EditorError(`recursive attribute delegation detected on ${shapeId}.${attr}`);
    }
    const shape = document.find(shapeId);
    const shapeView = this.toReadonlyShape(shape);
    const readContext = this.createReadContext(document);
    const matched = this.resolveHandler(shapeView, attr, readContext);

    if (!matched) {
      shape.set(attr, value);
      return;
    }

    activeStack.add(key);
    try {
      const writeContext: AttributeContext = {
        document: readContext.document,
        setShapeAttribute: (id: string, targetAttr: string, targetValue: string) => {
          this.applyInternal(document, id, targetAttr, targetValue, activeStack, depth + 1);
        },
      };
      matched.apply(shape, attr, value, writeContext);
    } catch (error) {
      if (error instanceof EditorError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new EditorError(`attribute handler '${matched.name}' failed: ${reason}`);
    } finally {
      activeStack.delete(key);
    }
  }

  private toReadonlyShape(shape: Shape): ReadonlyShapeView {
    const container = shape.asContainer();
    const childIds = Object.freeze((container?.children ?? []).map(child => child.id));
    return Object.freeze({
      id: shape.id,
      type: shape.type,
      label: shape.label,
      parentLabel: shape.parent?.label,
      isContainer: container !== undefined,
      childIds,
      attribute: (key: string) => shape.attribute(key),
      metadataValue: (key: string) => shape.metadataValue(key),
      summary: () => shape.summary(),
    });
  }

  private createReadContext(document: Document): AttributeReadContext {
    const view: ReadonlyDocumentView = {
      get size(): readonly [number, number] { return document.size; },
      find: (id: string) => this.toReadonlyShape(document.find(id)),
      has: (id: string) => document.all().some(item => item.id === id),
      allIds: () => document.all().map(item => item.id),
    };
    return { document: view };
  }

  private resolveHandler(
    shape: ReadonlyShapeView,
    attr: string,
    context: AttributeReadContext,
  ): AttributeHandler | undefined {
    const matched = [...this.handlers.values()].filter(handler => {
      try {
        return handler.handles(shape, attr, context);
      } catch (error) {
        if (error instanceof EditorError) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        throw new EditorError(`attribute handler '${handler.name}' failed: ${reason}`);
      }
    });

    if (matched.length === 0) return undefined;
    if (matched.length === 1) return matched[0];

    matched.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    const topPriority = matched[0]!.priority ?? 0;
    const tied = matched.filter(handler => (handler.priority ?? 0) === topPriority);
    if (tied.length > 1) {
      const names = tied.map(handler => handler.name).join(", ");
      throw new EditorError(`ambiguous attribute handlers for ${shape.id}.${attr}: ${names}`);
    }
    return tied[0];
  }
}
