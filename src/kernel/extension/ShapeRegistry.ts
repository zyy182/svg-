import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import type { ShapeContainer } from "../domain/ShapeContainer";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "./ShapeProvider";

/**
 * 图形扩展注册表（内核侧）：仅依赖 ShapeProvider 接口，不依赖任何具体图形实现或硬编码标签名。
 */
export class ShapeRegistry {
  private readonly providers = new Map<string, ShapeProvider>();

  register(provider: ShapeProvider): void {
    this.validateProvider(provider);
    if (this.providers.has(provider.name)) {
      throw new EditorError(`duplicate registration: shapes/${provider.name}`);
    }
    this.providers.set(provider.name, provider);
  }

  has(name: string): boolean {
    return this.providers.has(name);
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
    return provider.create(id, args, {
      createShape: (childType, childId, childArgs) => this.create(childType, childId, childArgs),
    });
  }

  /** 通过已声明 isDefaultGroup 的图形提供者创建默认分组容器，内核不硬编码具体标签名。 */
  createDefaultGroup(id: string): Shape & ShapeContainer {
    const provider = [...this.providers.values()].find(item => item.isDefaultGroup === true);
    if (!provider) {
      throw new EditorError("no default container provider registered");
    }
    const shape = provider.create(id, [], {
      createShape: (childType, childId, childArgs) => this.create(childType, childId, childArgs),
    });
    if (!shape.asContainer()) {
      throw new EditorError(`default container provider '${provider.name}' did not produce a container`);
    }
    return shape as Shape & ShapeContainer;
  }

  fromSvg(element: SvgElementView, id: string, context: ShapeSvgContext): Shape {
    const candidates = [...this.providers.values()]
      .filter(provider => provider.matchesSvg(element.name, element.attributes))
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
    return candidates[0]!.fromSvg(element, id, context);
  }

  private validateProvider(provider: ShapeProvider): void {
    if (!provider || typeof provider !== "object") {
      throw new EditorError("invalid shape provider: expected object");
    }
    if (typeof provider.name !== "string" || !provider.name.trim()) {
      throw new EditorError("invalid shape provider: missing name");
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
  }
}
