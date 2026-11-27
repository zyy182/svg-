import type { Document } from "../domain/Document";
import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import { TreeDecoratorRegistry } from "./TreeDecoratorRegistry";

/**
 * 结构树渲染器：渲染文档树并依次调用已注册的 TreeDecorator 追加行尾标签。
 * 当没有标签命中时，输出与 Phase 1 基线逐字节完全一致；装饰器运行异常统一规范化为 EditorError。
 */
export class TreeRenderer {
  constructor(private readonly decorators: TreeDecoratorRegistry = new TreeDecoratorRegistry()) {}

  render(document: Document, id?: string): string {
    const orderedDecorators = this.decorators.ordered();
    const lines: string[] = [];

    const decorateLine = (baseLine: string, shape: Shape | undefined): string => {
      if (orderedDecorators.length === 0) return baseLine;
      const tags: string[] = [];
      for (const decorator of orderedDecorators) {
        let rawTag: string | undefined;
        try {
          rawTag = decorator.decorate({ document, shape });
        } catch (error) {
          if (error instanceof EditorError) throw error;
          const reason = error instanceof Error ? error.message : String(error);
          throw new EditorError(`tree decorator '${decorator.name}' failed: ${reason}`);
        }
        const tag = rawTag?.trim();
        if (tag) tags.push(tag);
      }
      return tags.length > 0 ? `${baseLine} ${tags.join(" ")}` : baseLine;
    };

    const visit = (shape: Shape, prefix: string, connector: string): void => {
      lines.push(decorateLine(prefix + connector + shape.summary(), shape));
      const children = shape.asContainer()?.children ?? [];
      const nextPrefix = prefix + (connector === "" ? "" : connector === "└── " ? "    " : "│   ");
      children.forEach((child, index) => {
        visit(child, nextPrefix, index === children.length - 1 ? "└── " : "├── ");
      });
    };

    if (id !== undefined) {
      visit(document.find(id), "", "");
    } else {
      const [width, height] = document.size;
      lines.push(decorateLine(`svg (${width}x${height})`, undefined));
      document.children.forEach((child, index) => {
        visit(child, "", index === document.children.length - 1 ? "└── " : "├── ");
      });
    }

    return lines.join("\n");
  }
}
