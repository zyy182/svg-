import type { Document } from "../domain/Document";
import type { Shape } from "../domain/Shape";

/**
 * 结构树行渲染上下文。
 * 渲染画布根行 `svg (WxH)` 时 shape 为 undefined；渲染图形行时 shape 为对应图形对象。
 */
export interface TreeNodeContext {
  readonly document: Document;
  readonly shape: Shape | undefined;
}

/**
 * 扩展点 3：TreeDecorator。
 * 为 `tree` 命令每行行尾提供可插拔的附加标签（如 `(box)`、`*`），内核与渲染器零修改。
 */
export interface TreeDecorator {
  /** 唯一装饰器注册名，用于 contributes.decorators 核对。 */
  readonly name: string;
  /** 可选行尾拼接排序权重（数值越小越靠前，默认 0；同权重按注册先后）。 */
  readonly order?: number;
  /** 返回行尾标签文本（不含前导空格）；无需标签时返回 undefined 或空串。 */
  decorate(context: TreeNodeContext): string | undefined;
}
