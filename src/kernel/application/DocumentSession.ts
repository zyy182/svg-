import { Document, type GroupFactory } from "../domain/Document";
import { EditorError } from "../domain/EditorError";
import type { SessionEvent, SessionEventListener } from "../extension/SessionEvent";
import type { Command } from "./Command";
import { CommandHistory } from "./CommandHistory";
import type { DocumentStore } from "./DocumentStore";

/**
 * 文档编辑会话：管理当前活动文档、文件路径、命令历史以及面向扩展的生命周期事件通知。
 */
export class DocumentSession {
  private document: Document | undefined;
  private path: string | undefined;
  private readonly history = new CommandHistory();
  private readonly listeners = new Set<SessionEventListener>();
  private active = true;

  constructor(
    private readonly store: DocumentStore,
    private readonly groupFactory?: GroupFactory,
  ) {}

  get running(): boolean { return this.active; }
  get filePath(): string | undefined { return this.path; }
  get historyCounts(): readonly [number, number] { return this.history.counts; }

  /** 订阅会话生命周期事件，返回取消订阅函数（便于插件失败回滚或清理）。 */
  subscribe(listener: SessionEventListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(event: SessionEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  requireDocument(): Document {
    if (!this.document) throw new EditorError("no document. use 'init' or 'read' first");
    return this.document;
  }

  init(width = 800, height = 600): string {
    const document = new Document(width, height, this.groupFactory);
    this.document = document;
    this.path = undefined;
    this.emit({ type: "init", document });
    return `canvas ${width}x${height} created`;
  }

  read(path: string): string {
    const loaded = this.store.read(path);
    loaded.document.validate();
    this.document = loaded.document;
    this.path = path;
    this.emit({ type: "read", document: loaded.document, path });
    return [...loaded.warnings, `read ${path} (${loaded.document.all().length} elements)`].join("\n");
  }

  save(path?: string): string {
    const document = this.requireDocument();
    const target = path ?? this.path;
    if (!target) throw new EditorError("cannot write file: no path. use 'save <file.svg>'");
    this.store.write(target, document);
    this.path = target;
    this.emit({ type: "save", document, path: target });
    return `saved to ${target} (${document.all().length} elements)`;
  }

  resize(width: number, height: number): string {
    const current = this.requireDocument();
    const candidate = current.clone();
    candidate.resize(width, height);
    this.document = candidate;
    this.emit({ type: "resize", document: candidate });
    return `canvas resized to ${width}x${height}`;
  }

  replaceForEdit(
    document: Document,
    transition: "edit" | "undo" | "redo" = "edit",
    previous?: Document,
  ): void {
    const before = previous ?? this.document ?? document;
    this.document = document;
    this.emit({ type: transition, before, after: document });
  }

  execute(command: Command): string { return this.history.execute(command); }
  undo(): string { this.requireDocument(); return this.history.undo(); }
  redo(): string { this.requireDocument(); return this.history.redo(); }
  quit(): string { this.active = false; return "bye"; }
}
