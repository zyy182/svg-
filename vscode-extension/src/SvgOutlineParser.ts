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

/**
 * 轻量级、带精确行列位置追踪的 SVG XML 大纲解析器。
 * 遇到不完整或非法 XML 时安全返回空数组，不抛出未捕获异常。
 */
export class SvgOutlineParser {
  /**
   * 解析 SVG 文本并返回顶层节点列表（正常情况下为单个 svg 根节点）。
   */
  parse(source: string): readonly SvgOutlineNode[] {
    if (!source.trim()) return [];
    const lineStarts = this.computeLineStarts(source);
    const toPos = (offset: number): TextPosition => this.offsetToPosition(lineStarts, offset);

    const stack: OpenElementFrame[] = [];
    const roots: SvgOutlineNode[] = [];
    const length = source.length;
    let index = 0;

    while (index < length) {
      const lt = source.indexOf("<", index);
      if (lt < 0) {
        if (stack.length === 0 && source.slice(index).trim()) return [];
        break;
      }
      if (stack.length === 0 && source.slice(index, lt).trim()) {
        return [];
      }

      // 注释 <!-- ... -->
      if (source.startsWith("<!--", lt)) {
        const end = source.indexOf("-->", lt + 4);
        if (end < 0) return [];
        index = end + 3;
        continue;
      }

      // CDATA <![CDATA[ ... ]]>
      if (source.startsWith("<![CDATA[", lt)) {
        if (stack.length === 0) return [];
        const end = source.indexOf("]]>", lt + 9);
        if (end < 0) return [];
        index = end + 3;
        continue;
      }

      // 处理指令 <? ... ?>
      if (source.startsWith("<?", lt)) {
        const end = source.indexOf("?>", lt + 2);
        if (end < 0) return [];
        index = end + 2;
        continue;
      }

      // 声明 <!DOCTYPE ...>
      if (source.startsWith("<!", lt)) {
        const end = this.findDeclarationEnd(source, lt + 2);
        if (end < 0) return [];
        index = end + 1;
        continue;
      }

      // 结束标签 </tag>
      if (source.startsWith("</", lt)) {
        const gt = source.indexOf(">", lt + 2);
        if (gt < 0) return [];
        const rawCloseName = source.slice(lt + 2, gt).trim();
        if (!this.isValidTagName(rawCloseName)) return [];
        const top = stack.pop();
        if (!top || top.tagName !== rawCloseName) return [];

        const node = this.buildNode(top, gt + 1, toPos);
        if (stack.length > 0) {
          stack[stack.length - 1]!.children.push(node);
        } else {
          roots.push(node);
        }
        index = gt + 1;
        continue;
      }

      // 开始标签或自闭合标签 <tag ...> / <tag .../>
      const parsedTag = this.parseStartTag(source, lt);
      if (!parsedTag) return [];

      const frame: OpenElementFrame = {
        tagName: parsedTag.tagName,
        id: parsedTag.id,
        startOffset: lt,
        selectionEndOffset: parsedTag.endOffset,
        children: [],
      };

      if (parsedTag.selfClosing) {
        const node = this.buildNode(frame, parsedTag.endOffset, toPos);
        if (stack.length > 0) {
          stack[stack.length - 1]!.children.push(node);
        } else {
          roots.push(node);
        }
      } else {
        stack.push(frame);
      }
      index = parsedTag.endOffset;
    }

    // 未闭合标签或根元素不合法时，返回空大纲
    if (stack.length !== 0 || roots.length !== 1) return [];
    const rootLocalName = this.localName(roots[0]!.tagName);
    if (rootLocalName !== "svg") return [];
    return roots;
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

  private parseStartTag(
    source: string,
    lt: number,
  ): { tagName: string; id?: string; selfClosing: boolean; endOffset: number } | undefined {
    const length = source.length;
    let cursor = lt + 1;
    const nameStart = cursor;
    while (cursor < length && !/[\s/>]/.test(source[cursor]!)) {
      cursor++;
    }
    const tagName = source.slice(nameStart, cursor);
    if (!this.isValidTagName(tagName)) return undefined;

    let id: string | undefined;
    while (cursor < length) {
      while (cursor < length && /\s/.test(source[cursor]!)) cursor++;
      if (cursor >= length) return undefined;

      if (source[cursor] === ">") {
        return { tagName, id, selfClosing: false, endOffset: cursor + 1 };
      }
      if (source[cursor] === "/" && source[cursor + 1] === ">") {
        return { tagName, id, selfClosing: true, endOffset: cursor + 2 };
      }

      // 解析属性名
      const attrStart = cursor;
      while (cursor < length && !/[\s=/>]/.test(source[cursor]!)) cursor++;
      const attrName = source.slice(attrStart, cursor);
      if (!attrName || !this.isValidTagName(attrName)) return undefined;

      while (cursor < length && /\s/.test(source[cursor]!)) cursor++;
      if (source[cursor] !== "=") return undefined;
      cursor++;
      while (cursor < length && /\s/.test(source[cursor]!)) cursor++;

      const quote = source[cursor];
      if (quote !== '"' && quote !== "'") return undefined;
      cursor++;
      const valStart = cursor;
      const valEnd = source.indexOf(quote, valStart);
      if (valEnd < 0) return undefined;
      const attrValue = source.slice(valStart, valEnd);
      if (attrName === "id" && attrValue.trim().length > 0) {
        id = attrValue;
      }
      cursor = valEnd + 1;
    }
    return undefined;
  }

  private findDeclarationEnd(source: string, start: number): number {
    let depth = 0;
    let quote: string | undefined;
    for (let i = start; i < source.length; i++) {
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

  private isValidTagName(name: string): boolean {
    return /^[:A-Z_a-z][\w:.\-]*$/.test(name);
  }

  private localName(tagName: string): string {
    const idx = tagName.indexOf(":");
    return idx >= 0 ? tagName.slice(idx + 1) : tagName;
  }

  private computeLineStarts(source: string): number[] {
    const starts = [0];
    for (let i = 0; i < source.length; i++) {
      if (source[i] === "\n") {
        starts.push(i + 1);
      }
    }
    return starts;
  }

  private offsetToPosition(lineStarts: readonly number[], offset: number): TextPosition {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (lineStarts[mid]! <= offset) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    const line = Math.max(0, high);
    return { line, character: offset - lineStarts[line]! };
  }
}
