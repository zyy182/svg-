import type { DocumentSession } from "../../../src/kernel/application/DocumentSession";
import { SessionCommand } from "../../../src/kernel/application/SessionCommand";
import type { Shape } from "../../../src/kernel/domain/Shape";

/**
 * 图形统计命令：按当前子节点顺序深度优先遍历，统计各类叶子数量与容器总数。
 * 只读查询，不修改文档状态，不进入 undo/redo 历史栈。
 */
export class StatsCommand extends SessionCommand {
  constructor(session: DocumentSession) {
    super(session);
  }

  override execute(): string {
    const document = this.session.requireDocument();
    const leafCounts = new Map<string, number>();
    let total = 0;
    let containers = 0;

    const visit = (shapes: readonly Shape[]): void => {
      for (const shape of shapes) {
        const container = shape.asContainer();
        if (container) {
          containers++;
          visit(container.children);
        } else {
          total++;
          leafCounts.set(shape.type, (leafCounts.get(shape.type) ?? 0) + 1);
        }
      }
    };

    visit(document.children);
    const summary = `(total ${total}, containers ${containers})`;
    if (leafCounts.size === 0) return summary;
    const details = [...leafCounts.entries()].map(([type, count]) => `${type}: ${count}`).join("  ");
    return `${details}  ${summary}`;
  }
}
