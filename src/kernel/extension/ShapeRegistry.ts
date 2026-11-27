import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import type { ShapeContainer } from "../domain/ShapeContainer";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "./ShapeProvider";

/**
 * 图形扩展注册表（内核侧）：仅依赖 ShapeProvider 接口，统一执行契约校验、冲突拒绝与异常规范化。
 */
export class ShapeRegistry {
  private readonly providers = new Map<string, ShapeProvider>();

  static validate(provider: ShapeProvider): void {
    if (!provider || typeof provider !== "object") {
      throw new EditorError("invalid shape provider: expected object");
    }
    if (typeof provider.name !== "string" || !/^\S+$/.test(provider.name)) {
      throw new EditorError("invalid shape provider: name must be a non-empty token without whitespace");
    }
    if (typeof provider.helpSyntax !== "string" || !provider.helpSyntax.trim()) {
      throw new EditorError(`invalid shape provider '${provider.name}': missing helpSyntax`);
    }
    if (typeof provider.create !== "function" || typeof provider.matchesSvg !== "function" || typeof provider.fromSvg !== "function") {
      throw new EditorError(`invalid shape provider '${provider.name}': missing required methods`);
    }
    if (provider.svgMatchPriority !== undefined && (typeof provider.svgMatchPriority !== "number" || !Number.isFinite(provider.svgMatchPriority))) {
      throw new EditorError(`invalid shape provider '${provider.name}': svgMatchPriority must be a finite number`);
    }
    if (provider.isDefaultGroup !== undefined && typeof provider.isDefaultGroup !== "boolean") {
      throw new EditorError(`invalid shape provider '${provider.name}': isDefaultGroup must be boolean`);
    }
  }

  register(provider: ShapeProvider): void {
    ShapeRegistry.validate(provider);
    if (this.providers.has(provider.name)) {
      throw new EditorError(`duplicate registration: shapes/${provider.name}`);
    }
    if (provider.isDefaultGroup === true) {
      const existingDefault = [...this.providers.values()].find(item => item.isDefaultGroup === true);
      if (existingDefault) {
        throw new EditorError(`duplicate default container provider: ${existingDefault.name}, ${provider.name}`);
      }
    }
    this.providers.set(provider.name, provider);
  }

  has(name: string): boolean {
    return this.providers.has(name);
  }

  hasDefaultGroup(): boolean {
    return [...this.providers.values()].some(item => item.isDefaultGroup === true);
  }

  all(): readonly ShapeProvider[] {
    return [...this.providers.values()];
  }

  names(): readonly string[] {
    return [...this.providers.keys()];
  }

  create(type: string, id: string, args: readonly string[]): Shape {
    const provider = this.providers.get(type);
    if (!provider) {
      throw new EditorError(`unknown shape type: ${type} (is the plugin loaded?)`);
    }
    try {
      return provider.create(id, args, {
        createShape: (childType, childId, childArgs) => this.create(childType, childId, childArgs),
      });
    } catch (error) {
      if (error instanceof EditorError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new EditorError(`shape provider '${provider.name}' failed: ${reason}`);
    }
  }

  /** 通过唯一声明 isDefaultGroup 的提供者创建默认分组容器，内核零硬编码具体图形名。 */
  createDefaultGroup(id: string): Shape & ShapeContainer {
    const defaults = [...this.providers.values()].filter(item => item.isDefaultGroup === true);
    if (defaults.length === 0) {
      throw new EditorError("no default container provider registered");
    }
    if (defaults.length > 1) {
      throw new EditorError(`duplicate default container provider: ${defaults.map(item => item.name).join(", ")}`);
    }
    const provider = defaults[0]!;
    const shape = this.create(provider.name, id, []);
    const container = shape.asContainer();
    if (!container || container.asShape() !== shape) {
      throw new EditorError(`default container provider '${provider.name}' did not produce a valid container`);
    }
    return shape as Shape & ShapeContainer;
  }

  fromSvg(element: SvgElementView, id: string, context: ShapeSvgContext): Shape {
    const candidates = [...this.providers.values()]
      .filter(provider => {
        try {
          return provider.matchesSvg(element.name, element.attributes);
        } catch (error) {
          if (error instanceof EditorError) throw error;
          const reason = error instanceof Error ? error.message : String(error);
          throw new EditorError(`shape provider '${provider.name}' failed: ${reason}`);
        }
      })
      .sort((a, b) => (b.svgMatchPriority ?? 0) - (a.svgMatchPriority ?? 0));

    if (candidates.length === 0) {
      throw new EditorError(`unknown shape type: ${element.name} (is the plugin loaded?)`);
    }
    if (candidates.length > 1) {
      const topPriority = candidates[0]!.svgMatchPriority ?? 0;
      const tied = candidates.filter(provider => (provider.svgMatchPriority ?? 0) === topPriority);
      if (tied.length > 1) {
        const names = tied.map(provider => provider.name).join(", ");
        throw new EditorError(`ambiguous SVG shape providers for <${element.name}>: ${names}`);
      }
    }
    const matched = candidates[0]!;
    try {
      return matched.fromSvg(element, id, context);
    } catch (error) {
      if (error instanceof EditorError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new EditorError(`shape provider '${matched.name}' failed: ${reason}`);
    }
  }
}
