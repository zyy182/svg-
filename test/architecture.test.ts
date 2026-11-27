import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";

const repoRoot = path.resolve(".");
const kernelRoot = path.join(repoRoot, "src", "kernel");
const hostRoot = path.join(repoRoot, "src", "host");
const pluginsRoot = path.join(repoRoot, "plugins");

function isInside(targetPath: string, containerDir: string): boolean {
  const rel = path.relative(containerDir, targetPath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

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

/** 递归收集一个源文件中的全部依赖声明：import / export from / import = require / require() / 动态 import()。 */
function collectModuleSpecifiers(ast: ts.SourceFile): readonly string[] {
  const specs: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specs.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      specs.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      specs.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]!)) {
      const callee = node.expression;
      const isRequire = ts.isIdentifier(callee) && callee.text === "require";
      const isDynamicImport = callee.kind === ts.SyntaxKind.ImportKeyword;
      if (isRequire || isDynamicImport) specs.push(node.arguments[0]!.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return specs;
}

const kernelLayerRules: Record<string, ReadonlySet<string>> = {
  domain: new Set(["domain"]),
  extension: new Set(["extension", "domain", "application"]),
  application: new Set(["application", "domain", "extension"]),
  infrastructure: new Set(["infrastructure", "application", "domain", "extension"]),
  cli: new Set(["cli", "application", "domain", "extension"]),
};

const kernelAllowedExternals: Record<string, ReadonlySet<string>> = {
  domain: new Set(),
  extension: new Set(),
  application: new Set(),
  cli: new Set(["node:stream", "node:readline"]),
  infrastructure: new Set(["saxes", "node:crypto", "node:fs", "node:path"]),
};

test("source imports and requires obey the declared layer dependency direction", () => {
  let checked = 0;
  for (const full of collectTsFiles(kernelRoot)) {
    const rel = path.relative(kernelRoot, full);
    const layer = rel.split(path.sep)[0]!;
    const allowed = kernelLayerRules[layer];
    const allowedExt = kernelAllowedExternals[layer];
    assert.ok(allowed && allowedExt, rel);

    const ast = ts.createSourceFile(full, fs.readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true);
    for (const spec of collectModuleSpecifiers(ast)) {
      if (spec.startsWith(".")) {
        const resolved = path.resolve(path.dirname(full), spec);
        assert.ok(isInside(resolved, kernelRoot), `kernel file ${rel} must not depend outside kernel: ${spec}`);
        const targetLayer = path.relative(kernelRoot, resolved).split(path.sep)[0]!;
        assert.ok(allowed.has(targetLayer), `${rel} depends on forbidden kernel layer ${targetLayer}`);
        checked++;
      } else {
        assert.ok(allowedExt.has(spec), `${rel} imports forbidden external package ${spec}`);
      }
    }
  }
  assert.ok(checked > 50);
});

test("plugins depend only on public kernel abstractions, never on host, other plugins, or internal commands", () => {
  const pluginDirs = fs.readdirSync(pluginsRoot, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
  assert.ok(pluginDirs.length >= 1);
  const internalAppDir = path.join(kernelRoot, "application", "commands");
  const historyPath = path.join(kernelRoot, "application", "CommandHistory");

  for (const pluginName of pluginDirs) {
    const pluginSrcDir = path.join(pluginsRoot, pluginName, "src");
    for (const full of collectTsFiles(pluginSrcDir)) {
      const rel = path.relative(repoRoot, full);
      const ast = ts.createSourceFile(full, fs.readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true);
      for (const spec of collectModuleSpecifiers(ast)) {
        if (!spec.startsWith(".")) continue;
        const resolved = path.resolve(path.dirname(full), spec);
        if (isInside(resolved, pluginSrcDir)) continue;
        assert.ok(!isInside(resolved, hostRoot), `plugin ${rel} must not depend on host assembly: ${spec}`);
        assert.ok(!isInside(resolved, pluginsRoot), `plugin ${rel} must not depend on another plugin: ${spec}`);
        assert.ok(isInside(resolved, kernelRoot), `plugin ${rel} depends outside kernel: ${spec}`);
        const kernelLayer = path.relative(kernelRoot, resolved).split(path.sep)[0]!;
        assert.ok(
          ["domain", "extension", "application"].includes(kernelLayer),
          `plugin ${rel} must not depend on kernel internal layer ${kernelLayer}`,
        );
        assert.ok(!isInside(resolved, internalAppDir), `plugin ${rel} must not depend on concrete builtin commands: ${spec}`);
        assert.notEqual(resolved, historyPath, `plugin ${rel} must not depend on CommandHistory internals`);
      }
    }
  }
});

test("PluginLoader and BuiltinAssembly remain isolated from optional plugins and plugin modules avoid top-level mutable state", () => {
  // 1. PluginLoader 不得包含对 plugins/ 的任何静态依赖或 switch 分派
  const loaderPath = path.join(hostRoot, "PluginLoader.ts");
  const loaderAst = ts.createSourceFile(loaderPath, fs.readFileSync(loaderPath, "utf8"), ts.ScriptTarget.Latest, true);
  for (const spec of collectModuleSpecifiers(loaderAst)) {
    assert.ok(!spec.includes("plugins/"), `PluginLoader must not hardcode plugin dependency: ${spec}`);
  }
  const checkNoSwitch = (node: ts.Node): void => {
    assert.ok(!ts.isSwitchStatement(node), "PluginLoader must not contain switch dispatch");
    ts.forEachChild(node, checkNoSwitch);
  };
  checkNoSwitch(loaderAst);

  // 2. BuiltinAssembly 不得依赖任何可选插件或 CodeAssembly
  const builtinPath = path.join(hostRoot, "BuiltinAssembly.ts");
  const builtinAst = ts.createSourceFile(builtinPath, fs.readFileSync(builtinPath, "utf8"), ts.ScriptTarget.Latest, true);
  for (const spec of collectModuleSpecifiers(builtinAst)) {
    assert.ok(!spec.includes("CodeAssembly"), `BuiltinAssembly must not reference CodeAssembly: ${spec}`);
    assert.ok(!/plugins\/(command-|shape-box|tree-star)/.test(spec), `BuiltinAssembly must not import optional plugin: ${spec}`);
  }

  // 3. 插件源码不得声明模块级可变 let/var 变量（守住实例隔离不变量）
  for (const full of collectTsFiles(pluginsRoot)) {
    const ast = ts.createSourceFile(full, fs.readFileSync(full, "utf8"), ts.ScriptTarget.Latest, true);
    for (const stmt of ast.statements) {
      if (ts.isVariableStatement(stmt)) {
        const flags = stmt.declarationList.flags;
        const isConst = (flags & ts.NodeFlags.Const) !== 0;
        assert.ok(isConst, `plugin ${path.relative(repoRoot, full)} declares mutable module-level variable`);
      }
    }
  }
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

test("shape behavior uses polymorphism rather than switches on Shape or shape.type branches (TypeChecker-verified)", () => {
  const configPath = ts.findConfigFile(repoRoot, ts.sys.fileExists, "tsconfig.json");
  assert.ok(configPath);
  const parsed = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, ts.sys.readFile).config,
    ts.sys,
    repoRoot,
  );
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();

  const isShapeType = (type: ts.Type): boolean => {
    const symbolName = type.getSymbol()?.getName();
    if (symbolName === "Shape" || symbolName === "ReadonlyShapeView" || symbolName === "CompositeShape") return true;
    const bases = type.getBaseTypes?.() ?? [];
    return bases.some(base => isShapeType(base));
  };

  const allProdFiles = new Set([
    ...collectTsFiles(kernelRoot),
    ...collectTsFiles(hostRoot),
    ...collectTsFiles(pluginsRoot),
  ]);

  for (const full of allProdFiles) {
    const sf = program.getSourceFile(full);
    assert.ok(sf, `missing source file in program: ${full}`);
    const visit = (node: ts.Node): void => {
      if (ts.isSwitchStatement(node)) {
        const exprType = checker.getTypeAtLocation(node.expression);
        // 允许对 SessionEvent.type 等非 Shape 判别联合使用 switch，禁止对 Shape.type 使用 switch
        const exprText = node.expression.getText(sf);
        if (ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "type") {
          const objType = checker.getTypeAtLocation(node.expression.expression);
          assert.ok(!isShapeType(objType), `${full} switches on Shape.type: ${exprText}`);
        }
        assert.ok(!isShapeType(exprType), `${full} switches directly on Shape: ${exprText}`);
      }
      if (ts.isIfStatement(node) || ts.isConditionalExpression(node)) {
        const condition = ts.isIfStatement(node) ? node.expression : node.condition;
        const scanCondition = (sub: ts.Node): void => {
          if (ts.isPropertyAccessExpression(sub) && sub.name.text === "type") {
            const objType = checker.getTypeAtLocation(sub.expression);
            assert.ok(!isShapeType(objType), `${full} branches on Shape.type: ${sub.getText(sf)}`);
          }
          ts.forEachChild(sub, scanCondition);
        };
        scanCondition(condition);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
});
