import { EditorError } from "../../../src/kernel/domain/EditorError";
import type { Shape } from "../../../src/kernel/domain/Shape";
import type {
  AttributeContext,
  AttributeHandler,
  AttributeReadContext,
  ReadonlyShapeView,
} from "../../../src/kernel/extension/AttributeHandler";
import { BoxShape } from "./BoxShape";

/**
 * box 领域属性处理器：
 * - `fill` 传播至内部矩形 `<id>-rect` 的 `fill`；
 * - `label` 改写内部文本 `<id>-label` 的 `text`；
 * - 其余通用呈现属性（如 `stroke` / `stroke-width`）交由默认白名单保留于外层 `<g>` 容器继承。
 */
export class BoxAttributeHandler implements AttributeHandler {
  get name(): string { return "box-attributes"; }

  handles(shape: ReadonlyShapeView, attr: string): boolean {
    return shape.metadataValue("data-kind") === "box" && (attr === "fill" || attr === "label");
  }

  apply(shape: Shape, attr: string, value: string, context: AttributeContext): void {
    if (!(shape instanceof BoxShape)) {
      throw new EditorError(`shape '${shape.id}' is not a BoxShape instance`);
    }
    if (attr === "fill") {
      context.setShapeAttribute(shape.rectChildId, "fill", value);
    } else if (attr === "label") {
      context.setShapeAttribute(shape.labelChildId, "text", value);
    }
  }

  read(shape: ReadonlyShapeView, attr: string, context: AttributeReadContext): string | undefined {
    if (attr === "fill") return context.document.find(`${shape.id}-rect`).attribute("fill");
    if (attr === "label") return context.document.find(`${shape.id}-label`).attribute("text");
    return undefined;
  }
}
