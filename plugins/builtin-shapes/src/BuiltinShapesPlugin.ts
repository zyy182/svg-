import type { PluginContext, PluginModule } from "../../../src/kernel/extension/PluginContext";
import { CircleShapeProvider } from "./CircleShapeProvider";
import { EllipseShapeProvider } from "./EllipseShapeProvider";
import { GroupShapeProvider } from "./GroupShapeProvider";
import { LineShapeProvider } from "./LineShapeProvider";
import { RectShapeProvider } from "./RectShapeProvider";
import { TextShapeProvider } from "./TextShapeProvider";

/**
 * 内置六种 SVG 图形的插件封装，通过与第三方插件完全相同的 ShapeProvider 扩展点注册。
 */
export class BuiltinShapesPlugin implements PluginModule {
  activate(context: PluginContext): void {
    context.registerShape(new RectShapeProvider());
    context.registerShape(new CircleShapeProvider());
    context.registerShape(new EllipseShapeProvider());
    context.registerShape(new LineShapeProvider());
    context.registerShape(new TextShapeProvider());
    context.registerShape(new GroupShapeProvider());
  }
}
