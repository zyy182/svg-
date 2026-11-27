import type { Document } from "../domain/Document";
import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import type { AttributeContext, AttributeHandler, ReadonlyDocumentView } from "./AttributeHandler";

/**
 * 属性处理器注册表（内核侧）。
 * 负责处理器契约校验、优先级裁决、平局冲突拒绝、重入保护与异常规范化（失败绝不回退默认属性处理）。
 */
export class AttributeHandlerRegistry {
  private static readonly maxDelegationDepth = 16;
  private readonly handlers = new Map<string, AttributeHandler>();

  register(handler: AttributeHandler): void {
    this.validateHandler(handler);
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

  read(document: Document, shapeId: string, attr: string): string | undefined {
    const shape = document.find(shapeId);
    const context = this.createContext(document, new Set<string>(), 0, true);
    const matched = this.resolveHandler(shape, attr, context);
    if (matched?.read) {
      try {
        return matched.read(shape, attr, context);
      } catch (error) {
        if (error instanceof EditorError) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        throw new EditorError(`attribute handler '${matched.name}' failed: ${reason}`);
      }
    }
    return shape.attribute(attr);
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
    const readOnlyContext = this.createContext(document, activeStack, depth, true);
    const matched = this.resolveHandler(shape, attr, readOnlyContext);

    if (!matched) {
      shape.set(attr, value);
      return;
    }

    activeStack.add(key);
    try {
      const writeContext = this.createContext(document, activeStack, depth + 1, false);
      matched.apply(shape, attr, value, writeContext);
    } catch (error) {
      if (error instanceof EditorError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new EditorError(`attribute handler '${matched.name}' failed: ${reason}`);
    } finally {
      activeStack.delete(key);
    }
  }

  private createContext(
    document: Document,
    activeStack: Set<string>,
    depth: number,
    readOnly: boolean,
  ): AttributeContext {
    const view: ReadonlyDocumentView = {
      get size(): readonly [number, number] { return document.size; },
      find: (id: string) => document.find(id),
      has: (id: string) => document.all().some(item => item.id === id),
      allIds: () => document.all().map(item => item.id),
    };
    return {
      document: view,
      getShape: (id: string) => document.find(id),
      setShapeAttribute: (id: string, attr: string, value: string) => {
        if (readOnly) {
          throw new EditorError("attribute handler cannot mutate document during handles/read");
        }
        this.applyInternal(document, id, attr, value, activeStack, depth);
      },
    };
  }

  private resolveHandler(shape: Shape, attr: string, context: AttributeContext): AttributeHandler | undefined {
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

  private validateHandler(handler: AttributeHandler): void {
    if (!handler || typeof handler !== "object") {
      throw new EditorError("invalid attribute handler: expected object");
    }
    if (typeof handler.name !== "string" || !handler.name.trim()) {
      throw new EditorError("invalid attribute handler: missing name");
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
}
