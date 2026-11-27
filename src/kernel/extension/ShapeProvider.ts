import type { Shape } from "../domain/Shape";

/**
 * 解析阶段 SVG XML 节点的只读视图接口，避免扩展点接口反向依赖 infrastructure 实现。
 */
export interface SvgElementView {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly SvgElementView[];
  readonly text: string;
}

/**
 * 图形创建上下文：允许复合图形插件通过公开注册机制创建子部件，而无需依赖其他插件实现。
 */
export interface ShapeCreateContext {
  createShape(type: string, id: string, args: readonly string[]): Shape;
}

/**
 * SVG 反序列化上下文：支持复合图形插件递归转换子节点并收集告警。
 */
export interface ShapeSvgContext {
  readonly warnings: string[];
  convertChild(element: SvgElementView): Shape;
}

/**
 * 扩展点 1：ShapeProvider。
 * 每种图形类型（含内置六类与扩展图形如 box）通过实现此接口接入内核。
 */
export interface ShapeProvider {
  /** 唯一图形类型名（如 "rect", "box"），用于 create 命令与 contributes.shapes 核对。 */
  readonly name: string;
  /** 在 help 输出中展示的 create 语法说明。 */
  readonly helpSyntax: string;
  /** SVG 反序列化匹配优先级：复合标记（如 data-kind）高于普通标签（默认 0）。 */
  readonly svgMatchPriority?: number;
  /** 标记该提供者是否为 Document.group() 所使用的默认分组容器提供者。 */
  readonly isDefaultGroup?: boolean;
  /** 根据 CLI 参数创建图形对象。 */
  create(id: string, args: readonly string[], context: ShapeCreateContext): Shape;
  /** 判断是否负责反序列化给定的 SVG 元素。 */
  matchesSvg(tag: string, attributes: Readonly<Record<string, string>>): boolean;
  /** 从 SVG 元素（含子节点与文本）恢复完整图形对象。 */
  fromSvg(element: SvgElementView, id: string, context: ShapeSvgContext): Shape;
}
