import type { Document } from "../domain/Document";
import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import type { AttributeContext, AttributeHandler } from "./AttributeHandler";

/**
 * 属性处理器注册表（内核侧）。
 * 负责处理器匹配、优先级裁决与平局冲突拒绝，并保证处理器失败时不回退到默认属性处理。
 */
export class AttributeHandlerRegistry {
  private readonly handlers = new Map<string, AttributeHandler>();

  register(handler: AttributeHandler): void {
    if (!handler || typeof handler.name !== "string" || !handler.name.trim()) {
      throw new EditorError("invalid attribute handler: missing name");
    }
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

  /**
   * 对文档中的指定图形执行属性设置：
   * 1. 若命中唯一最高优先级处理器，交由其执行（抛错时立即向上传播以触发事务回滚，绝不回退默认处理）；
   * 2. 若最高优先级存在多个处理器平局，拒绝执行并抛出冲突错误；
   * 3. 若无处理器命中，回退至 Phase 1 默认图形 set 白名单规则。
   */
  apply(document: Document, shapeId: string, attr: string, value: string): void {
    const shape = document.find(shapeId);
    const context = this.createContext(document);
    const matched = this.resolveHandler(shape, attr, context);

    if (!matched) {
      shape.set(attr, value);
      return;
    }

    try {
      matched.apply(shape, attr, value, context);
    } catch (error) {
      if (error instanceof EditorError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new EditorError(`attribute handler '${matched.name}' failed: ${reason}`);
    }
  }

  /**
   * 读取属性值以生成 set / undo 反馈。优先使用命中处理器的 read 钩子，否则回退到 shape.attribute。
   */
  read(document: Document, shapeId: string, attr: string): string | undefined {
    const shape = document.find(shapeId);
    const context = this.createContext(document);
    const matched = this.resolveHandler(shape, attr, context);
    if (matched?.read) {
      return matched.read(shape, attr, context);
    }
    return shape.attribute(attr);
  }

  private createContext(document: Document): AttributeContext {
    return {
      document,
      getShape: (id: string) => document.find(id),
      setShapeAttribute: (id: string, attr: string, value: string) => {
        this.apply(document, id, attr, value);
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
}
