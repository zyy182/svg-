# SVG File Badge & Outline (VSCode 扩展)

## 功能

1. **SVG 文件标记**：在 VSCode Explorer 视图中为所有 `.svg` 文件右侧显示 `[]` 标记，不修改文件名与文件内容；非 SVG 文件及目录不加标记。
2. **SVG 原生大纲**：打开 `.svg` 文件后，在原生 Outline（大纲）视图中展示元素的嵌套结构（有 `id` 显示 `标签名#id`，无 `id` 显示 `标签名`）；点击大纲节点定位至对应源码；编辑过程中自动更新，XML 不完整时安全清空大纲不崩溃。

## 安装与启动步骤

```bash
cd vscode-extension
npm install
npm test
```

### 在 VSCode 扩展开发宿主中运行

方式一（CLI 启动，推荐）：

```bash
code --extensionDevelopmentPath="$(pwd)" "$(pwd)/examples"
```

方式二（VSCode 内按 `F5`）：

1. 在 VSCode 中打开 `vscode-extension` 目录。
2. 按 `F5` 启动 Extension Development Host。
3. 在新窗口中打开 `vscode-extension/examples` 目录：
   - 在 Explorer 中观察 `example.svg` 右侧出现 `[]`，而 `plain.txt` 与目录 `folder.svg/` 无此标记。
   - 以文本编辑器打开 `example.svg`（若新版 VSCode 默认打开为 Image Preview，右键选择 `Open With... -> Text Editor` 或配置 `"workbench.editorAssociations": { "*.svg": "default" }`），在左侧底部展开「Outline / 大纲」视图，点击 `rect#start` 观察编辑器高亮定位到第 3 行；编辑或临时删去闭合标签验证动态更新与容错清空。
