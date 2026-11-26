import type { Command } from "../application/Command";
import type { DocumentSession } from "../application/DocumentSession";
import type { AttributeHandlerRegistry } from "./AttributeHandlerRegistry";
import type { ShapeRegistry } from "./ShapeRegistry";
import type { TreeRenderer } from "./TreeRenderer";

/**
 * 命令参数校验与读取接口（内核向命令插件暴露的只读参数视图）。
 */
export interface CommandArguments {
  readonly length: number;
  expect(lengths: readonly number[]): void;
  at(index: number): string;
  optional(index: number): string | undefined;
  number(index: number): number;
  slice(index: number): readonly string[];
  withParent(): { parameters: CommandArguments; parent?: string };
}

/**
 * 命令执行上下文：向内置与插件命令暴露受控的内核能力。
 */
export interface CommandContext {
  readonly session: DocumentSession;
  readonly shapeRegistry: ShapeRegistry;
  readonly attributeRegistry: AttributeHandlerRegistry;
  readonly treeRenderer: TreeRenderer;
  readonly getHelpText: () => string;
  readonly workingDirectory: string;
}

/**
 * 扩展点 2：Command 扩展提供者接口（与 Command 抽象类配合）。
 * 插件通过实现此接口向内核注册新命令及其语法说明与 Command 实例构造逻辑。
 */
export interface CommandProvider {
  /** 唯一命令名（如 "stats", "dir"），用于 CLI 分派与 contributes.commands 核对。 */
  readonly name: string;
  /** help 列表中显示的命令语法与说明。 */
  readonly syntax: string;
  /** 执行该命令前是否必须存在已打开/初始化的文档。 */
  readonly needsDocument: boolean;
  /** 校验参数并构造具体的 Command 实例。 */
  create(args: CommandArguments, context: CommandContext): Command;
}
