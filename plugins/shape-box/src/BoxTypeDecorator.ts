import type { TreeDecorator, TreeNodeContext } from "../../../src/kernel/extension/TreeDecorator";
import { BoxShape } from "./BoxShape";

/**
 * box 结构树行尾类型标签装饰器：为 box 容器行追加 `(box)`。
 */
export class BoxTypeDecorator implements TreeDecorator {
  get name(): string { return "box-type-label"; }
  get order(): number { return 10; }

  decorate(context: TreeNodeContext): string | undefined {
    return context.shape instanceof BoxShape ? "(box)" : undefined;
  }
}
