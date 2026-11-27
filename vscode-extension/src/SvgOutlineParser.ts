/**
 * 文本位置（0-based 行号与列号，对应 VSCode Position）。
 */
export interface TextPosition {
  readonly line: number;
  readonly character: number;
}

/**
 * 文本范围（起止位置，对应 VSCode Range）。
 */
export interface TextSpan {
  readonly start: TextPosition;
  readonly end: TextPosition;
}

/**
 * 解析出的 SVG 大纲节点模型。
 */
export interface SvgOutlineNode {
  readonly tagName: string;
  readonly id?: string;
  /** 大纲显示标签：有 id 时为 "tag#id"，无 id 时为 "tag" */
  readonly label: string;
  /** 整个元素的完整源码范围（从开始标签到结束标签） */
  readonly range: TextSpan;
  /** 开始标签范围，用于点击大纲节点时精确定位 */
  readonly selectionRange: TextSpan;
  readonly children: readonly SvgOutlineNode[];
}

interface OpenElementFrame {
  readonly tagName: string;
  readonly id?: string;
  readonly startOffset: number;
  readonly selectionEndOffset: number;
  readonly children: SvgOutlineNode[];
}

interface ParsedStartTag {
  readonly tagName: string;
  readonly id?: string;
  readonly selfClosing: boolean;
  readonly endOffset: number;
}

/**
 * 带精确行列位置追踪与严格 XML 语法校验的 SVG 大纲解析器。
 * 遇到不完整或非法 XML（未闭合标签、属性缺空白、属性值含裸 <、重复 id、非法 </ g> 等）时安全返回 []。
 */
export class SvgOutlineParser {
  // XML 1.0 Name 规则（支持 Unicode 元素名与属性名）
  private static readonly xmlNamePattern =
    /^[:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}][:A-Z_a-z0-9.\-\u00B7\u0300-\u036F\u203F-\u2040\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}]*$/u;

  parse(source: string): readonly SvgOutlineNode[] {
    if (!source.trim()) return [];
    const lineStarts = this.computeLineStarts(source);
    const toPos = (offset: number): TextPosition => this.offsetToPosition(lineStarts, offset);

    const stack: OpenElementFrame[] = [];
    const roots: SvgOutlineNode[] = [];
    let index = 0;

    while (index < source.length) {
      const lt = source.indexOf("<", index);
      if (lt < 0) {
        return stack.length === 0 && !source.slice(index).trim() ? this.finalize(roots) : [];
      }
      if (stack.length === 0 && source.slice(index, lt).trim()) return [];

      const specialEnd = this.skipSpecialConstruct(source, lt, stack.length, roots.length);
      if (specialEnd === -1) return [];
      if (specialEnd > lt) {
        index = specialEnd;
        continue;
      }

      if (source.startsWith("</", lt)) {
        const nextIndex = this.consumeEndTag(source, lt, stack, roots, toPos);
        if (nextIndex < 0) return [];
        index = nextIndex;
        continue;
      }

      const parsedTag = this.parseStartTag(source, lt);
      if (!parsedTag) return [];
      this.pushOrEmitStartTag(parsedTag, lt, stack, roots, toPos);
      index = parsedTag.endOffset;
    }

    return stack.length === 0 ? this.finalize(roots) : [];
  }

  private finalize(roots: readonly SvgOutlineNode[]): readonly SvgOutlineNode[] {
    if (roots.length !== 1) return [];
    return this.localName(roots[0]!.tagName) === "svg" ? roots : [];
  }

  /** 跳过注释、CDATA、处理指令及根元素前的 DOCTYPE；返回新偏移，遇到非法构造返回 -1，非特殊构造返回 lt。 */
  private skipSpecialConstruct(source: string, lt: number, stackDepth: number, rootCount: number): number {
    if (source.startsWith("<!--", lt)) {
      const end = source.indexOf("-->", lt + 4);
      return end < 0 ? -1 : end + 3;
    }
    if (source.startsWith("<![CDATA[", lt)) {
      if (stackDepth === 0) return -1;
      const end = source.indexOf("]]>", lt + 9);
      return end < 0 ? -1 : end + 3;
    }
    if (source.startsWith("<?", lt)) {
      const end = source.indexOf("?>", lt + 2);
      return end < 0 ? -1 : end + 2;
    }
    if (source.startsWith("<!", lt)) {
      if (stackDepth > 0 || rootCount > 0 || !/^<!DOCTYPE\s/i.test(source.slice(lt))) return -1;
      const end = this.findDeclarationEnd(source, lt + 9);
      return end < 0 ? -1 : end + 1;
    }
    return lt;
  }

  private consumeEndTag(
    source: string,
    lt: number,
    stack: OpenElementFrame[],
    roots: SvgOutlineNode[],
    toPos: (offset: number) => TextPosition,
  ): number {
    const gt = source.indexOf(">", lt + 2);
    if (gt < 0) return -1;
    const raw = source.slice(lt + 2, gt);
    // XML 1.0："</" 后必须紧接标签名，禁止前导空白（拒绝 "</ g>"），仅允许标签名后尾随空白
    const match = /^([^\s]+)\s*$/.exec(raw);
    if (!match || !SvgOutlineParser.xmlNamePattern.test(match[1]!)) return -1;

    const top = stack.pop();
    if (!top || top.tagName !== match[1]!) return -1;
    this.appendNode(this.buildNode(top, gt + 1, toPos), stack, roots);
    return gt + 1;
  }

  private pushOrEmitStartTag(
    tag: ParsedStartTag,
    lt: number,
    stack: OpenElementFrame[],
    roots: SvgOutlineNode[],
    toPos: (offset: number) => TextPosition,
  ): void {
    const frame: OpenElementFrame = {
      tagName: tag.tagName,
      id: tag.id,
      startOffset: lt,
      selectionEndOffset: tag.endOffset,
      children: [],
    };
    if (tag.selfClosing) {
      this.appendNode(this.buildNode(frame, tag.endOffset, toPos), stack, roots);
    } else {
      stack.push(frame);
    }
  }

  private appendNode(node: SvgOutlineNode, stack: OpenElementFrame[], roots: SvgOutlineNode[]): void {
    if (stack.length > 0) stack[stack.length - 1]!.children.push(node);
    else roots.push(node);
  }

  private buildNode(
    frame: OpenElementFrame,
    closeEndOffset: number,
    toPos: (offset: number) => TextPosition,
  ): SvgOutlineNode {
    const displayTag = this.localName(frame.tagName);
    const label = frame.id ? `${displayTag}#${frame.id}` : displayTag;
    return {
      tagName: displayTag,
      id: frame.id,
      label,
      range: { start: toPos(frame.startOffset), end: toPos(closeEndOffset) },
      selectionRange: { start: toPos(frame.startOffset), end: toPos(frame.selectionEndOffset) },
      children: frame.children,
    };
  }

  private parseStartTag(source: string, lt: number): ParsedStartTag | undefined {
    let cursor = this.scanWordEnd(source, lt + 1);
    const tagName = source.slice(lt + 1, cursor);
    if (!SvgOutlineParser.xmlNamePattern.test(tagName)) return undefined;

    const seenAttrs = new Set<string>();
    let id: string | undefined;

    while (cursor < source.length) {
      const wsStart = cursor;
      cursor = this.skipWhitespace(source, cursor);
      if (source[cursor] === ">") return { tagName, id, selfClosing: false, endOffset: cursor + 1 };
      if (source[cursor] === "/" && source[cursor + 1] === ">") return { tagName, id, selfClosing: true, endOffset: cursor + 2 };

      // 标签名与属性之间、以及相邻属性之间必须至少包含一个空白字符
      if (cursor === wsStart) return undefined;

      const attr = this.parseAttribute(source, cursor);
      if (!attr || seenAttrs.has(attr.name)) return undefined;
      seenAttrs.add(attr.name);
      if (attr.name === "id" && attr.value.trim().length > 0) id = attr.value;
      cursor = attr.nextOffset;
    }
    return undefined;
  }

  private parseAttribute(source: string, start: number): { name: string; value: string; nextOffset: number } | undefined {
    const nameEnd = this.scanWordEnd(source, start);
    const name = source.slice(start, nameEnd);
    if (!SvgOutlineParser.xmlNamePattern.test(name)) return undefined;

    let cursor = this.skipWhitespace(source, nameEnd);
    if (source[cursor] !== "=") return undefined;
    cursor = this.skipWhitespace(source, cursor + 1);

    const quote = source[cursor];
    if (quote !== '"' && quote !== "'") return undefined;
    const valEnd = source.indexOf(quote, cursor + 1);
    if (valEnd < 0) return undefined;

    const value = source.slice(cursor + 1, valEnd);
    // XML 1.0 禁止属性值中出现未转义 "<"
    if (value.includes("<")) return undefined;
    return { name, value, nextOffset: valEnd + 1 };
  }

  private findDeclarationEnd(source: string, start: number): number {
    let depth = 0;
    let quote: string | undefined;
    for (let i = start; i < source.length; i++) {
      if (!quote && source.startsWith("<!--", i)) {
        const end = source.indexOf("-->", i + 4);
        if (end < 0) return -1;
        i = end + 2;
        continue;
      }
      if (!quote && source.startsWith("<?", i)) {
        const end = source.indexOf("?>", i + 2);
        if (end < 0) return -1;
        i = end + 1;
        continue;
      }
      const ch = source[i]!;
      if (quote) {
        if (ch === quote) quote = undefined;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "[") {
        depth++;
      } else if (ch === "]") {
        depth = Math.max(0, depth - 1);
      } else if (ch === ">" && depth === 0) {
        return i;
      }
    }
    return -1;
  }

  private scanWordEnd(source: string, start: number): number {
    let cursor = start;
    while (cursor < source.length && !/[\s=/>]/.test(source[cursor]!)) cursor++;
    return cursor;
  }

  private skipWhitespace(source: string, start: number): number {
    let cursor = start;
    while (cursor < source.length && /\s/.test(source[cursor]!)) cursor++;
    return cursor;
  }

  private localName(tagName: string): string {
    const idx = tagName.indexOf(":");
    return idx >= 0 ? tagName.slice(idx + 1) : tagName;
  }

  private computeLineStarts(source: string): number[] {
    const starts = [0];
    for (let i = 0; i < source.length; i++) {
      if (source[i] === "\n") starts.push(i + 1);
    }
    return starts;
  }

  private offsetToPosition(lineStarts: readonly number[], offset: number): TextPosition {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (lineStarts[mid]! <= offset) low = mid + 1;
      else high = mid - 1;
    }
    const line = Math.max(0, high);
    return { line, character: offset - lineStarts[line]! };
  }
}
