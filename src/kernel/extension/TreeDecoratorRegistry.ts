import { EditorError } from "../domain/EditorError";
import type { TreeDecorator } from "./TreeDecorator";

interface DecoratorEntry {
  readonly decorator: TreeDecorator;
  readonly registrationIndex: number;
}

/**
 * 树标签装饰器注册表（内核侧）：负责契约校验、唯一注册检查及稳定的拼接排序。
 */
export class TreeDecoratorRegistry {
  private readonly entries = new Map<string, DecoratorEntry>();
  private sequence = 0;

  register(decorator: TreeDecorator): void {
    this.validateDecorator(decorator);
    if (this.entries.has(decorator.name)) {
      throw new EditorError(`duplicate registration: decorators/${decorator.name}`);
    }
    this.entries.set(decorator.name, { decorator, registrationIndex: this.sequence++ });
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  names(): readonly string[] {
    return [...this.entries.keys()];
  }

  /** 按 (order 升序, 注册顺序升序) 返回所有已注册装饰器。 */
  ordered(): readonly TreeDecorator[] {
    return [...this.entries.values()]
      .sort((a, b) => {
        const orderDiff = (a.decorator.order ?? 0) - (b.decorator.order ?? 0);
        return orderDiff !== 0 ? orderDiff : a.registrationIndex - b.registrationIndex;
      })
      .map(entry => entry.decorator);
  }

  private validateDecorator(decorator: TreeDecorator): void {
    if (!decorator || typeof decorator !== "object") {
      throw new EditorError("invalid tree decorator: expected object");
    }
    if (typeof decorator.name !== "string" || !decorator.name.trim()) {
      throw new EditorError("invalid tree decorator: missing name");
    }
    if (typeof decorator.decorate !== "function") {
      throw new EditorError(`invalid tree decorator '${decorator.name}': missing decorate method`);
    }
    if (decorator.order !== undefined && (typeof decorator.order !== "number" || !Number.isFinite(decorator.order))) {
      throw new EditorError(`invalid tree decorator '${decorator.name}': order must be a finite number`);
    }
  }
}
