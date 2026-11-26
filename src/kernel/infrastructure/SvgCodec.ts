import { SaxesParser } from "saxes";
import { Document, type GroupFactory } from "../domain/Document";
import { EditorError } from "../domain/EditorError";
import type { Shape } from "../domain/Shape";
import type { ShapeContainer } from "../domain/ShapeContainer";
import { ValueRules } from "../domain/ValueRules";
import type { ShapeRegistry } from "../extension/ShapeRegistry";
import type { SvgElementView } from "../extension/ShapeProvider";
import { SvgElement } from "./SvgElement";

/**
 * SVG 编解码器：完全通过内核 ShapeRegistry 与 ShapeProvider 协议恢复多态图形，
 * 不硬编码任何具体图形标签或插件类型。
 */
export class SvgCodec {
  private readonly groupFactory: GroupFactory;

  constructor(private readonly registry: ShapeRegistry, groupFactory?: GroupFactory) {
    this.groupFactory = groupFactory ?? ((id: string) => {
      const shape = this.registry.create("g", id, []);
      const container = shape.asContainer();
      if (!container) throw new EditorError("registered 'g' provider did not produce a container");
      return shape as Shape & ShapeContainer;
    });
  }

  parse(source: string): { document: Document; warnings: readonly string[] } {
    if (Buffer.byteLength(source, "utf8") > 5 * 1024 * 1024) throw new EditorError("SVG exceeds 5 MiB");
    const parser = new SaxesParser({ xmlns: true });
    const stack: SvgElement[] = [];
    let root: SvgElement | undefined;
    let namespace: string | undefined;
    let count = 0;

    parser.on("error", error => { throw new EditorError(`invalid SVG XML: ${error.message}`); });
    parser.on("doctype", () => { throw new EditorError("DOCTYPE is not supported"); });
    parser.on("processinginstruction", () => { throw new EditorError("XML processing instructions are not supported"); });
    parser.on("opentag", tag => {
      if (namespace === undefined) namespace = tag.uri;
      if ((tag.uri !== "" && tag.uri !== "http://www.w3.org/2000/svg") || tag.uri !== namespace) {
        throw new EditorError("unsupported or mixed SVG namespace");
      }
      if (++count > 10001 || stack.length > 128) {
        throw new EditorError("document limit exceeded (10000 elements, depth 128)");
      }
      const attributes: Record<string, string> = Object.create(null) as Record<string, string>;
      for (const attribute of Object.values(tag.attributes)) {
        if (attribute.uri === "http://www.w3.org/2000/xmlns/") continue;
        if (attribute.uri) throw new EditorError(`unsupported attribute namespace: ${attribute.name}`);
        attributes[attribute.name] = attribute.value;
      }
      const element = new SvgElement(tag.local, Object.freeze(attributes));
      if (stack.length) stack.at(-1)!.addChild(element);
      else if (root) throw new EditorError("multiple SVG roots");
      else root = element;
      stack.push(element);
    });
    parser.on("text", text => {
      if (stack.length) stack.at(-1)!.appendText(text);
      else if (text.trim()) throw new EditorError("text outside SVG root");
    });
    parser.on("cdata", text => { stack.at(-1)?.appendText(text); });
    parser.on("closetag", () => { stack.pop(); });
    parser.write(source).close();

    if (!root || root.name !== "svg") throw new EditorError("root element must be svg");
    if (root.text.trim()) throw new EditorError("svg cannot contain text");
    const allowed = new Set(["width", "height", "viewBox", "version"]);
    for (const key of Object.keys(root.attributes)) {
      if (!allowed.has(key)) throw new EditorError(`unsupported root attribute: ${key}`);
    }

    const numeric = (value: string | undefined, fallback: number): number =>
      value === undefined ? fallback : ValueRules.number(value.endsWith("px") ? value.slice(0, -2) : value);
    const document = new Document(numeric(root.attributes.width, 800), numeric(root.attributes.height, 600), this.groupFactory);
    if (root.attributes.viewBox !== undefined) document.setViewBox(root.attributes.viewBox);

    const reserved = new Set<string>();
    for (const element of root.all().slice(1)) {
      const id = element.attributes.id;
      if (id !== undefined) {
        ValueRules.id(id);
        if (reserved.has(id)) throw new EditorError(`id already exists: ${id}`);
        reserved.add(id);
      }
    }

    const counters = new Map<string, number>();
    const warnings: string[] = [];
    const convert = (element: SvgElementView): Shape => {
      let id = element.attributes.id;
      if (id === undefined) {
        let index = counters.get(element.name) ?? 1;
        while (reserved.has(`${element.name}${index}`)) index++;
        id = `${element.name}${index}`;
        counters.set(element.name, index + 1);
        reserved.add(id);
        warnings.push(`warning: assigned id ${id} to unnamed <${element.name}>`);
      }
      return this.registry.fromSvg(element, id, {
        warnings,
        convertChild: child => convert(child),
      });
    };

    for (const child of root.children) document.add(convert(child));
    document.validate();
    return { document, warnings };
  }

  serialize(document: Document): string { return document.toSvg(); }
}
