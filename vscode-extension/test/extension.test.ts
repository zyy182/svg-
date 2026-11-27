import test from "node:test";
import assert from "node:assert/strict";
import { SvgFileClassifier } from "../src/SvgFileClassifier";
import { SvgOutlineParser } from "../src/SvgOutlineParser";

test("SvgFileClassifier marks only non-directory .svg files (all case variants)", () => {
  const classifier = new SvgFileClassifier();
  assert.equal(classifier.shouldDecorate("/workspace/example.svg", false), true);
  assert.equal(classifier.shouldDecorate("/workspace/ICON.SVG", false), true);
  assert.equal(classifier.shouldDecorate("/workspace/Chart.Svg", false), true);
  assert.equal(classifier.shouldDecorate("C:\\proj\\chart.sVg", false), true);

  assert.equal(classifier.shouldDecorate("/workspace/plain.txt", false), false);
  assert.equal(classifier.shouldDecorate("/workspace/example.svg.bak", false), false);
  assert.equal(classifier.shouldDecorate("/workspace/.svg", false), false);
  assert.equal(classifier.shouldDecorate("/workspace/folder.svg", true), false);
  assert.equal(classifier.shouldDecorate("/workspace/subdir", true), false);
});

test("SvgOutlineParser parses nested groups, id labels, anonymous elements, Unicode names and exact source locations", () => {
  const parser = new SvgOutlineParser();
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">',
    '  <g id="flow" data-描述="主流程">',
    '    <rect id="start" x="20" y="20" width="120" height="60" data-expr="a > b"/>',
    '    <g id="nested">',
    '      <text x="30" y="50">Hello &amp; SVG</text>',
    '      <circle id="节点一" cx="10" cy="10" r="5"/>',
    '    </g>',
    '  </g>',
    '</svg>',
  ].join("\n");

  const roots = parser.parse(svg);
  assert.equal(roots.length, 1);

  const svgNode = roots[0]!;
  assert.equal(svgNode.label, "svg");
  assert.equal(svgNode.range.start.line, 0);
  assert.equal(svgNode.range.end.line, 8);

  const flowNode = svgNode.children[0]!;
  assert.equal(flowNode.label, "g#flow");
  assert.equal(flowNode.selectionRange.start.line, 1);

  const rectNode = flowNode.children[0]!;
  assert.equal(rectNode.label, "rect#start");
  assert.equal(rectNode.selectionRange.start.line, 2);
  assert.equal(rectNode.selectionRange.start.character, 4);

  const nestedNode = flowNode.children[1]!;
  assert.deepEqual(nestedNode.children.map(c => c.label), ["text", "circle#节点一"]);
  assert.equal(nestedNode.children[0]!.id, undefined);
});

test("SvgOutlineParser updates cleanly after document edits", () => {
  const parser = new SvgOutlineParser();
  const initial = '<svg><rect id="r1" x="0" y="0" width="10" height="10"/></svg>';
  const edited = '<svg>\n  <rect id="r1" x="0" y="0" width="10" height="10"/>\n  <circle id="c2" cx="5" cy="5" r="3"/>\n</svg>';

  assert.deepEqual(parser.parse(initial)[0]!.children.map(c => c.label), ["rect#r1"]);
  const after = parser.parse(edited);
  assert.deepEqual(after[0]!.children.map(c => c.label), ["rect#r1", "circle#c2"]);
  assert.equal(after[0]!.children[1]!.selectionRange.start.line, 2);
});

test("SvgOutlineParser returns empty outline without throwing on incomplete or malformed XML", () => {
  const parser = new SvgOutlineParser();
  const malformedCases = [
    "",
    "   \n  ",
    '<svg><g id="open">',
    '<svg><rect id="r1" x="10',
    "<svg><g></rect></svg>",
    "<svg><g></ g></svg>",
    '<svg><rect id="r1"x="10"/></svg>',
    '<svg><rect x="a<b" id="r1"/></svg>',
    '<svg><rect id="a" id="b"/></svg>',
    "<svg><!bad></svg>",
    "<svg><!-- unterminated comment</svg>",
    "<svg><text><![CDATA[unterminated</svg>",
    "<html><body>not svg</body></html>",
    "<svg></svg><svg></svg>",
    "<svg><g id='a'><rect/></g></svg> trailing",
  ];

  for (const input of malformedCases) {
    assert.deepEqual(parser.parse(input), [], `expected empty outline for: ${JSON.stringify(input)}`);
  }
});

test("SvgOutlineParser handles DOCTYPE with internal comments, CDATA, XML declarations and CRLF", () => {
  const parser = new SvgOutlineParser();
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE svg [<!-- comment with > and [ inside DOCTYPE -->]>',
    '<!-- <rect id="fake"/> -->',
    '<svg width="100" height="100">',
    '  <text id="t1"><![CDATA[<g id="not-a-tag"/>]]></text>',
    '</svg>',
  ].join("\r\n");

  const roots = parser.parse(svg);
  assert.equal(roots.length, 1);
  assert.deepEqual(roots[0]!.children.map(c => c.label), ["text#t1"]);
  assert.equal(roots[0]!.children[0]!.selectionRange.start.line, 4);
});
