import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "./ShapeProvider";

/**
 * 图形扩展注册表（内核侧）：仅依赖 ShapeProvider 接口，不依赖任何具体图形实现。
 */
export class ShapeRegistry {
  private readonly providers = new Map<string, ShapeProvider>();

  register(provider: ShapeProvider): void {
    if (!provider || typeof provider.name !== "string" || !provider.name.trim()) {
      throw new EditorError("invalid shape provider: missing name");
    }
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

  fromSvg(element: SvgElementView, id: string, context: ShapeSvgContext): Shape {
    const candidates = [...this.providers.values()]
      .filter(provider => provider.matchesSvg(element.name, element.attributes))
      .sort((a, b) => (b.svgMatchPriority ?? 0) - (a.svgMatchPriority ?? 0));

    const matched = candidates[0];
    if (!matched) {
      throw new EditorError(`unknown shape type: ${element.name} (is the plugin loaded?)`);
    }
    return matched.fromSvg(element, id, context);
  }
}
