const assert = require("node:assert/strict");
const path = require("node:path");
const vscode = require("vscode");
const { SvgFileDecorationProvider } = require("../dist/src/SvgFileDecorationProvider");

/**
 * 真实 VSCode Extension Host 集成测试入口。
 * 由 `code --extensionDevelopmentPath=... --extensionTestsPath=...` 调起。
 */
async function run() {
  const examplesDir = path.resolve(__dirname, "..", "examples");
  const svgUri = vscode.Uri.file(path.join(examplesDir, "example.svg"));
  const txtUri = vscode.Uri.file(path.join(examplesDir, "plain.txt"));
  const dirUri = vscode.Uri.file(path.join(examplesDir, "folder.svg"));

  // 1. 验证 FileDecorationProvider 在真实 VSCode 文件系统 API 下的行为
  const decorationProvider = new SvgFileDecorationProvider();
  const svgDeco = await decorationProvider.provideFileDecoration(svgUri, new vscode.CancellationTokenSource().token);
  assert.ok(svgDeco, "example.svg should receive a FileDecoration");
  assert.equal(svgDeco.badge, "[]");
  assert.equal(svgDeco.propagate, false);

  const txtDeco = await decorationProvider.provideFileDecoration(txtUri, new vscode.CancellationTokenSource().token);
  assert.equal(txtDeco, undefined, "plain.txt must not receive a badge");

  const dirDeco = await decorationProvider.provideFileDecoration(dirUri, new vscode.CancellationTokenSource().token);
  assert.equal(dirDeco, undefined, "directory named folder.svg must not receive a badge");
  decorationProvider.dispose();

  // 2. 验证打开 example.svg 后，VSCode 原生 Outline 命令返回正确嵌套符号与源码位置
  const doc = await vscode.workspace.openTextDocument(svgUri);
  await vscode.window.showTextDocument(doc);

  // 等待扩展完成激活与符号注册
  let symbols = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    symbols = (await vscode.commands.executeCommand("vscode.executeDocumentSymbolProvider", svgUri)) || [];
    if (symbols.length > 0) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  assert.equal(symbols.length, 1, "expected single root <svg> symbol");
  assert.equal(symbols[0].name, "svg");
  assert.equal(symbols[0].children.length, 1);
  assert.equal(symbols[0].children[0].name, "g#flow");
  assert.equal(symbols[0].children[0].children[0].name, "rect#start");
  assert.equal(symbols[0].children[0].children[0].selectionRange.start.line, 2);
  assert.equal(symbols[0].children[0].children[1].name, "g#nested");
  assert.equal(symbols[0].children[0].children[1].children[0].name, "text");
  assert.equal(symbols[0].children[0].children[1].children[1].name, "circle#dot");

  // 3. 验证编辑内容后大纲实时更新，以及不完整 XML 清空大纲而不崩溃
  const editor = vscode.window.activeTextEditor;
  assert.ok(editor, "expected active text editor");
  const originalText = doc.getText();
  try {
    const fullRange = new vscode.Range(doc.positionAt(0), doc.positionAt(originalText.length));
    await editor.edit(eb => eb.replace(fullRange, '<svg><g id="broken"><rect id="r1"'));
    const brokenSymbols = (await vscode.commands.executeCommand("vscode.executeDocumentSymbolProvider", svgUri)) || [];
    assert.equal(brokenSymbols.length, 0, "incomplete XML should safely yield empty outline");

    const updatedRange = new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));
    await editor.edit(eb => eb.replace(updatedRange, '<svg><rect id="added" x="1" y="2" width="3" height="4"/></svg>'));
    const updatedSymbols = (await vscode.commands.executeCommand("vscode.executeDocumentSymbolProvider", svgUri)) || [];
    assert.equal(updatedSymbols.length, 1);
    assert.equal(updatedSymbols[0].children[0].name, "rect#added");
  } finally {
    const restoreRange = new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));
    await editor.edit(eb => eb.replace(restoreRange, originalText));
  }

  const reportPath = process.env.VSCODE_HOST_TEST_REPORT;
  if (reportPath) {
    require("node:fs").writeFileSync(reportPath, "PASS: FileDecoration & Outline verified in real VSCode Extension Host\n", "utf8");
  }
  console.log("[VSCode Host Integration] All FileDecoration & Outline assertions passed!");
}

module.exports = { run };
