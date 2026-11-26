import type { Shape } from "./Shape";

/**
 * 图形容器接口：统一文档根与各类容器图形（普通分组 g、复合图形 box 等）。
 */
export interface ShapeContainer {
  readonly children: readonly Shape[];
  readonly parent: ShapeContainer | undefined;
  readonly label: string;
  asShape(): Shape | undefined;
  insert(shape: Shape, index?: number): void;
  remove(shape: Shape): void;
  /** 同父容器内调整绘制顺序，不触发跨容器移除约束。 */
  reorder(shape: Shape, front: boolean): void;
  /** 校验该容器是否允许执行 ungroup；不允许时抛出 EditorError。 */
  validateUngroup(): void;
}
