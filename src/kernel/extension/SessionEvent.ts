import type { Document } from "../domain/Document";

/**
 * 会话生命周期事件：供有状态扩展（如 modified-star 树装饰器）订阅文档变化与保存点。
 */
export type SessionEvent =
  | { readonly type: "init"; readonly document: Document }
  | { readonly type: "read"; readonly document: Document; readonly path: string }
  | { readonly type: "save"; readonly document: Document; readonly path: string }
  | { readonly type: "resize"; readonly document: Document }
  | { readonly type: "edit"; readonly before: Document; readonly after: Document }
  | { readonly type: "undo"; readonly before: Document; readonly after: Document }
  | { readonly type: "redo"; readonly before: Document; readonly after: Document };

export type SessionEventListener = (event: SessionEvent) => void;
