import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { TreeRenderer } from "../src/kernel/extension/TreeRenderer";
import { createBuiltinShapeRegistry, createTestCodec, createTestDocument, createTestFileStore } from "./helpers/TestFactory";

test("roundtrip all six types, nested parents, escaped text and viewBox", () => {
  const factory = createBuiltinShapeRegistry(), doc = createTestDocument(400, 300), codec = createTestCodec();
  doc.setViewBox("0 0 200 150"); doc.add(factory.create("g", "outer", []));
  for (const [type, args] of [["rect", ["1", "2", "3", "4", "red"]], ["circle", ["1", "2", "3"]],
    ["ellipse", ["1", "2", "3", "4"]], ["line", ["1", "2", "3", "4", "black"]],
    ["text", ["1", "2", "中文 & <SVG>\r\n\t"]]] as const) doc.add(factory.create(type, type, args), "outer");
  const svg = doc.toSvg(), loaded = codec.parse(svg);
  assert.equal(loaded.document.toSvg(), svg); assert.deepEqual(loaded.warnings, []);
  assert.equal(loaded.document.find("text").attribute("text"), "中文 & <SVG>\r\n\t");
});

test("anonymous IDs use tag counters, avoid later explicit IDs and warn", () => {
  const result = createTestCodec().parse('<svg><rect width="1" height="1"/><circle r="1"/><rect id="rect1" width="2" height="2"/><rect width="3" height="3"/></svg>');
  assert.deepEqual(result.document.all().map(s => s.id), ["rect2", "circle1", "rect1", "rect3"]);
  assert.deepEqual(result.warnings, ["warning: assigned id rect2 to unnamed <rect>", "warning: assigned id circle1 to unnamed <circle>", "warning: assigned id rect3 to unnamed <rect>"]);
});

test("Unicode identifiers roundtrip and svg remains addressable as a normal shape", () => {
  const codec = createTestCodec(), renderer = new TreeRenderer();
  const loaded = codec.parse('<svg><g id="svg"><rect id="节点一" width="10" height="20"/><text id="标题">中文</text></g></svg>');
  assert.equal(loaded.document.find("节点一").parent?.label, "g#svg");
  assert.equal(renderer.render(codec.parse(loaded.document.toSvg()).document), renderer.render(loaded.document));
  assert.deepEqual(loaded.warnings, []);
});

test("imports course SVG transforms and text presentation without tag-based editing", () => {
  const doc = createTestCodec().parse('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><g id="g" transform="translate(200,0) scale(0.8)"><rect id="r" x="0" y="0" width="120" height="60"/><text id="t" x="60" y="38" text-anchor="middle" font-size="16" fill="white">End</text></g></svg>').document;
  assert.match(doc.toSvg(), /transform="matrix\(0.8 0 0 0.8 200 0\)"/);
  assert.equal(doc.find("t").attribute("text-anchor"), "middle");
  const copy = createTestCodec().parse(doc.toSvg()).document; assert.equal(copy.toSvg(), doc.toSvg());
});

test("unregistered composite metadata is preserved while its SVG g uses ordinary group behavior", () => {
  const codec = createTestCodec();
  const loaded = codec.parse('<svg><g id="n1" data-kind="box"><rect id="n1-rect" width="10" height="20"/><text id="n1-label">Box</text></g></svg>').document;
  assert.equal(loaded.find("n1").type, "g"); assert.ok(loaded.find("n1").asContainer());
  const cloned = loaded.clone(); cloned.find("n1").move(3, 4);
  assert.equal(cloned.find("n1-rect").attribute("x"), "3");
  assert.match(cloned.toSvg(), /data-kind="box"/);
  assert.equal(codec.parse(cloned.toSvg()).document.toSvg(), cloned.toSvg());
  assert.throws(() => cloned.find("n1").set("data-kind", "box"), /unknown attribute/);
});

test("rejects malformed XML, duplicate IDs, unsupported types and mixed namespaces", () => {
  for (const source of ['<svg>', '<svg><circle id="a" r="1"/><circle id="a" r="1"/></svg>', '<html/>',
    '<svg><path d="M0 0"/></svg>', '<svg><text id="t"><tspan>x</tspan></text></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><circle xmlns="" r="1"/></svg>',
    '<svg><circle r="NaN"/></svg>', '<svg><circle r="1"/>stray</svg>',
    '<!DOCTYPE svg [<!ENTITY x "boom">]><svg/>', '<svg><script>x</script></svg>', '<svg width="50%"/>']) {
    assert.throws(() => createTestCodec().parse(source), Error, source);
  }
});

test("text-only whitespace survives serialization and import accepts comments and px", () => {
  const codec = createTestCodec(); const doc = codec.parse('<svg width="100px" height="20px"><!-- comment --><text id="t">  \t </text><rect id="r" width="5px" height="6px" rx="2"/></svg>').document;
  assert.deepEqual(doc.size, [100, 20]); assert.equal(doc.find("r").attribute("ry"), "2");
  assert.equal(codec.parse(doc.toSvg()).document.find("t").attribute("text"), "  \t ");
});

test("declaration-like text in comments and CDATA does not reject a valid SVG", () => {
  const source = '<svg><!-- examples: <!DOCTYPE svg> and <!ENTITY x "y"> -->' +
    '<text id="t"><![CDATA[<!DOCTYPE is plain text here]]></text></svg>';
  const codec = createTestCodec(), document = codec.parse(source).document;
  assert.equal(document.find("t").attribute("text"), "<!DOCTYPE is plain text here");
  assert.equal(codec.parse(document.toSvg()).document.toSvg(), document.toSvg());
  assert.throws(() => codec.parse('<!DOCTYPE svg><svg/>'), /DOCTYPE/);
  assert.throws(() => codec.parse('<!DOCTYPE svg [<!ENTITY x "value">]><svg><text id="t">&x;</text></svg>'), /DOCTYPE/);
});

test("file adapter handles UTF-8 BOM, actual files and specified file errors", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "svg-ts-files-"));
  try {
    const file = path.join(directory, "中文 文件.svg"), store = createTestFileStore();
    fs.writeFileSync(file, '\ufeff<svg><circle id="c" r="1"/></svg>');
    const doc = store.read(file).document; store.write(file, doc);
    assert.equal(store.read(file).document.toSvg(), doc.toSvg());
    assert.throws(() => store.read(path.join(directory, "missing.svg")), /cannot read file:/);
    assert.throws(() => store.write(path.join(directory, "missing", "a.svg"), doc), /cannot write file:/);
    fs.writeFileSync(file, Buffer.from([255])); assert.throws(() => store.read(file), /UTF-8/);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("atomic replacement failure preserves existing destination and cleans temporary file", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "svg-ts-atomic-"));
  try {
    const target = path.join(directory, "destination"); fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, "sentinel"), "keep");
    assert.throws(() => createTestFileStore().write(target, createTestDocument()), /cannot write file:/);
    assert.equal(fs.readFileSync(path.join(target, "sentinel"), "utf8"), "keep");
    assert.deepEqual(fs.readdirSync(directory), ["destination"]);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test("limits apply before unbounded parsing or writing", () => {
  const codec = createTestCodec();
  assert.throws(() => codec.parse("<svg>" + "<g>".repeat(129) + "</g>".repeat(129) + "</svg>"), /limit/);
  assert.throws(() => codec.parse(" ".repeat(5 * 1024 * 1024 + 1)), /5 MiB/);
});

test("atomic save refuses an existing read-only file and leaves no temporary file", {
  skip: process.platform === "win32" ? "POSIX file mode permissions" : false,
}, () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "svg-ts-readonly-"));
  const target = path.join(directory, "readonly.svg");
  const original = '<svg><circle id="original" r="1"/></svg>';
  try {
    fs.writeFileSync(target, original, { mode: 0o444 });
    assert.throws(() => createTestFileStore().write(target, createTestDocument()), {
      message: `cannot write file: ${target}`,
    });
    assert.equal(fs.readFileSync(target, "utf8"), original);
    assert.deepEqual(fs.readdirSync(directory), ["readonly.svg"]);
  } finally {
    fs.chmodSync(target, 0o600);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
