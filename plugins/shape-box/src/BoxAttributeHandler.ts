import type { Shape } from "../../../src/kernel/domain/Shape";
import type { AttributeContext, AttributeHandler } from "../../../src/kernel/extension/AttributeHandler";
import { BoxShape } from "./BoxShape";

/**
 * box 领域属性处理器：
 * - `fill` 传播至内部矩形 `<id>-rect` 的 `fill`；
 * - `label` 改写内部文本 `<id>-label` 的 `text`。
 */
export class BoxAttributeHandler implements AttributeHandler {
  get name(): string { return "box-attributes"; }

  handles(shape: Shape, attr: string): boolean {
    return shape instanceof BoxShape && (attr === "fill" || attr === "label");
  }

  apply(shape: Shape, attr: string, value: string, context: AttributeContext): void {
    const box = shape as BoxShape;
    if (attr === "fill") {
      context.setShapeAttribute(box.rectChildId, "fill", value);
    } else if (attr === "label") {
      context.setShapeAttribute(box.labelChildId, "text", value);
    }
  }

  read(shape: Shape, attr: string): string | undefined {
    const box = shape as BoxShape;
    if (attr === "fill") return box.rectChild().attribute("fill");
    if (attr === "label") return box.labelChild().attribute("text");
    return undefined;
  }
}
