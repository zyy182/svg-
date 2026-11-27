import type { Shape } from "../domain/Shape";

/**
 * 面向属性处理器的只读文档查询视图，禁止处理器直接执行 delete/resize 等绕过属性管线的文档结构变更。
 */
export interface ReadonlyDocumentView {
  readonly size: readonly [number, number];
  find(shapeId: string): Shape;
  has(shapeId: string): boolean;
  allIds(): readonly string[];
}

/**
 * 属性处理器上下文：为插件处理器提供只读图形查询与受控子部件属性委托能力。
 */
export interface AttributeContext {
  readonly document: ReadonlyDocumentView;
  /** 按 ID 获取当前事务副本文档中的图形对象。 */
  getShape(shapeId: string): Shape;
  /** 通过统一属性管线设置其他图形（如子部件）的属性，内置重入保护。 */
  setShapeAttribute(shapeId: string, attr: string, value: string): void;
}

/**
 * 扩展点 4：AttributeHandler。
 * 定义特定图形上特定属性的领域语义；执行运行于 EditCommand 文档副本事务内，保证原子回滚与单 undo 单元。
 */
export interface AttributeHandler {
  /** 唯一注册名，用于 contributes.attributes 核对。 */
  readonly name: string;
  /** 可选冲突裁决优先级（默认 0，数值高者胜出；最高优先级平局时显式报冲突错误）。 */
  readonly priority?: number;
  /** 判断是否负责处理目标图形上的目标属性；不得修改文档状态。 */
  handles(shape: Shape, attr: string, context: AttributeContext): boolean;
  /** 在事务副本文档中执行该属性对应的领域修改。 */
  apply(shape: Shape, attr: string, value: string, context: AttributeContext): void;
  /** 可选：读取该领域属性的当前值，用于 set 与 undo 反馈输出。 */
  read?(shape: Shape, attr: string, context: AttributeContext): string | undefined;
}
