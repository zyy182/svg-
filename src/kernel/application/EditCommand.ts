import type { Document } from "../domain/Document";
import { EditorError } from "../domain/EditorError";
import { Command } from "./Command";
import type { DocumentSession } from "./DocumentSession";

/**
 * 编辑类命令抽象基类（Command + Memento 事务）：
 * 在文档副本上执行修改，完整校验成功后原子发布，保证单条命令即为一个 undo 单元且失败自动回滚。
 */
export abstract class EditCommand extends Command {
  private before: Document | undefined;
  private after: Document | undefined;
  private result = "";

  constructor(session: DocumentSession) { super(session); }
  override get undoable(): boolean { return true; }
  protected abstract apply(document: Document): string;
  protected undoFeedback(_document: Document): string { return `undone: ${this.result}`; }

  override execute(): string {
    const current = this.session.requireDocument();
    const candidate = current.clone();
    const result = this.apply(candidate);
    candidate.validate();
    const before = current.clone();
    const after = candidate.clone();
    this.before = before;
    this.after = after;
    this.result = result;
    this.session.replaceForEdit(candidate, "edit", before);
    return result;
  }

  override undo(): string {
    if (!this.before) throw new EditorError("command has not been executed");
    const restored = this.before.clone();
    this.session.replaceForEdit(restored, "undo", this.after);
    // 传入克隆后的活动文档而非原始 Memento this.before，杜绝扩展 read() 钩子污染历史快照
    return this.undoFeedback(restored);
  }

  override redo(): string {
    if (!this.after) throw new EditorError("command has not been executed");
    const reapplied = this.after.clone();
    this.session.replaceForEdit(reapplied, "redo", this.before);
    return this.result;
  }
}
