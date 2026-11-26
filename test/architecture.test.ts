import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";

const repoRoot = path.resolve(".");
const kernelRoot = path.join(repoRoot, "src", "kernel");
const hostRoot = path.join(repoRoot, "src", "host");
const pluginsRoot = path.join(repoRoot, "plugins");

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "test") continue;
      results.push(...collectTsFiles(full));
    } else if (entry.name.endsWith(".ts")) {
      results.push(full);
    }
  }
  return results;
}

const kernelRules: Record<string, ReadonlySet<string>> = {
  domain: new Set(["domain"]),
  extension: new Set(["extension", "domain", "application"]),
  application: new Set(["application", "domain", "extension"]),
  infrastructure: new Set(["infrastructure", "application", "domain", "extension"]),
  cli: new Set(["cli", "application", "domain", "extension"]),
};

test("source imports obey the declared layer dependency direction", () => {
  let checked = 0;
  for (const full of collectTsFiles(kernelRoot)) {
    const rel = path.relative(kernelRoot, full);
    const layer = rel.split(path.sep)[0]!;
    const allowed = kernelRules[layer];
    assert.ok(allowed, rel);

    const ast = ts.createSourceFile(full, fs.readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true);
    for (const statement of ast.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const spec = statement.moduleSpecifier.text;
      if (spec.startsWith(".")) {
        const resolved = path.resolve(path.dirname(full), spec);
        assert.ok(resolved.startsWith(kernelRoot), `kernel file ${rel} must not import outside kernel: ${spec}`);
        const targetLayer = path.relative(kernelRoot, resolved).split(path.sep)[0]!;
        assert.ok(allowed.has(targetLayer), `${rel} imports forbidden kernel layer ${targetLayer}`);
        checked++;
      } else if (layer === "domain" || layer === "application" || layer === "extension") {
        assert.fail(`${rel} imports external IO/runtime package ${spec}`);
      }
    }
  }
  assert.ok(checked > 50);
});

test("plugins depend only on public kernel abstractions and never on host or other plugins", () => {
  const pluginDirs = fs.readdirSync(pluginsRoot, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
  assert.ok(pluginDirs.length >= 1);
  for (const pluginName of pluginDirs) {
    const pluginSrcDir = path.join(pluginsRoot, pluginName, "src");
    for (const full of collectTsFiles(pluginSrcDir)) {
      const rel = path.relative(repoRoot, full);
      const ast = ts.createSourceFile(full, fs.readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true);
      for (const statement of ast.statements) {
        if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
        const spec = statement.moduleSpecifier.text;
        if (!spec.startsWith(".")) continue;
        const resolved = path.resolve(path.dirname(full), spec);
        if (resolved.startsWith(pluginSrcDir)) continue;
        assert.ok(!resolved.startsWith(hostRoot), `plugin ${rel} must not depend on host assembly: ${spec}`);
        assert.ok(!resolved.startsWith(pluginsRoot), `plugin ${rel} must not depend on another plugin: ${spec}`);
        assert.ok(resolved.startsWith(kernelRoot), `plugin ${rel} imports outside kernel: ${spec}`);
        const kernelLayer = path.relative(kernelRoot, resolved).split(path.sep)[0]!;
        assert.ok(
          ["domain", "extension", "application"].includes(kernelLayer),
          `plugin ${rel} must not depend on kernel internal layer ${kernelLayer}`,
        );
      }
    }
  }
});

test("PluginLoader contains no static plugin imports or hardcoded plugin switch branches", () => {
  const loaderPath = path.join(hostRoot, "PluginLoader.ts");
  const source = fs.readFileSync(loaderPath, "utf8");
  const ast = ts.createSourceFile(loaderPath, source, ts.ScriptTarget.Latest, true);
  for (const statement of ast.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      assert.ok(!statement.moduleSpecifier.text.includes("plugins/"), `PluginLoader must not statically import plugin: ${statement.moduleSpecifier.text}`);
    }
  }
  const visit = (node: ts.Node): void => {
    assert.ok(!ts.isSwitchStatement(node), "PluginLoader must not contain switch dispatch");
    ts.forEachChild(node, visit);
  };
  visit(ast);
});

test("production classes use one class per matching file and encapsulate fields", () => {
  let checked = 0;
  const allProdFiles = [
    ...collectTsFiles(kernelRoot),
    ...collectTsFiles(hostRoot),
    ...collectTsFiles(pluginsRoot),
  ];
  for (const full of allProdFiles) {
    const ast = ts.createSourceFile(full, fs.readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true);
    const classes = ast.statements.filter(ts.isClassDeclaration);
    assert.ok(classes.length <= 1, full);
    for (const declaration of classes) {
      assert.equal(declaration.name?.text, path.basename(full, ".ts"));
      checked++;
      for (const member of declaration.members) {
        if (ts.isPropertyDeclaration(member)) {
          const modifiers = ts.getModifiers(member) ?? [];
          assert.ok(
            modifiers.some(modifier => [ts.SyntaxKind.PrivateKeyword, ts.SyntaxKind.ProtectedKeyword].includes(modifier.kind)),
            `${full} exposes field ${member.name.getText(ast)}`,
          );
        }
      }
    }
  }
  assert.ok(checked >= 40);
});

test("shape behavior uses polymorphism rather than switches or shape-type branches", () => {
  const allProdFiles = [
    ...collectTsFiles(kernelRoot),
    ...collectTsFiles(hostRoot),
    ...collectTsFiles(pluginsRoot),
  ];
  for (const full of allProdFiles) {
    const ast = ts.createSourceFile(full, fs.readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      assert.ok(!ts.isSwitchStatement(node), `${full} contains switch dispatch`);
      if (ts.isIfStatement(node) || ts.isConditionalExpression(node)) {
        const condition = ts.isIfStatement(node) ? node.expression : node.condition;
        assert.ok(!/\b\w+\.type\b/.test(condition.getText(ast)), `${full} branches on shape.type`);
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
});
