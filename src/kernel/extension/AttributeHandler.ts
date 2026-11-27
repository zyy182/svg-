import type { Shape } from "../domain/Shape";

/**
 * 面向扩展查询阶段的真只读图形视图：严禁暴露 set/move/scale/asContainer 等任何可变方法。
 */
export interface ReadonlyShapeView {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly parentLabel: string | undefined;
  readonly isContainer: boolean;
  readonly childIds: readonly string[];
  attribute(key: string): string | undefined;
  metadataValue(key: string): string | undefined;
  summary(): string;
}

/**
 * 面向扩展查询阶段的真只读文档视图。
 */
export interface ReadonlyDocumentView {
  readonly size: readonly [number, number];
  find(shapeId: string): ReadonlyShapeView;
  has(shapeId: string): boolean;
  allIds(): readonly string[];
}

/**
 * 只读查询上下文：供 AttributeHandler.handles() 与 read() 使用，确保绝不篡改文档或历史快照。
 */
export interface AttributeReadContext {
  readonly document: ReadonlyDocumentView;
}

/**
 * 写事务上下文：仅在 EditCommand 文档副本事务内供 AttributeHandler.apply() 使用。
 */
export interface AttributeContext extends AttributeReadContext {
  /** 通过统一属性管线设置目标或子部件图形属性，内置重入保护。 */
  setShapeAttribute(shapeId: string, attr: string, value: string): void;
}

/**
 * 扩展点 4：AttributeHandler。
 * 定义特定图形上特定属性的领域语义；handles/read 仅接触真只读视图，apply 运行于 EditCommand 副本文档事务内。
 */
export interface AttributeHandler {
  /** 唯一注册名（不含空白字符），用于 contributes.attributes 核对。 */
  readonly name: string;
  /** 可选冲突裁决优先级（默认 0，数值高者胜出；最高优先级平局时显式报冲突错误）。 */
  readonly priority?: number;
  /** 判断是否负责处理目标图形上的目标属性；仅接收只读视图，不得修改文档状态。 */
  handles(shape: ReadonlyShapeView, attr: string, context: AttributeReadContext): boolean;
  /** 在事务副本文档中执行该属性对应的领域修改。 */
  apply(shape: Shape, attr: string, value: string, context: AttributeContext): void;
  /** 可选：读取该领域属性的当前值，用于 set 与 undo 反馈输出。 */
  read?(shape: ReadonlyShapeView, attr: string, context: AttributeReadContext): string | undefined;
}
