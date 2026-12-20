# HX STONE

[个人网站](https://hxstone.github.io) · Hexun 的游戏、长跑和学习笔记。网站主要使用 DeepSeek Harness 搭建。

## 页面与视觉

- 首页用山脊上的跑者、橙色日轮和 HX 字标展示个人身份。三个精选游戏均可点击封面读介绍，或点击试玩直接打开。
- 作品页保留五个游戏的截图、开发记录与原有锚点。笔记页只显示有文章的分类。关于页介绍课余生活和 AI 协作过程。
- 英文为默认语言，中文译文和无障碍标签在 `assets/js/i18n.js`。语言偏好保存在本机，浏览器禁用存储时仍可在当前页面切换。
- 页面样式在 `assets/css/base.css`，字体为本地 Archivo、IBM Plex Mono 和 Anton。新增的 Anton 字体许可见 `assets/fonts/anton-LICENSE.txt`。首页的跑者和三张游戏概念封面为 AI 生成插画，游戏截图在 `assets/img/work/`。
- 主站使用静态 HTML、CSS 和 JavaScript，不需要构建。没有账号、分析脚本或第三方资源请求。游戏使用独立样式。

## 本机预览

在仓库根目录运行以下命令，访问 [本地首页](http://127.0.0.1:8123/)。使用 HTTP 预览可以加载游戏的 JavaScript 模块，也能验证 404 页的根路径。

```sh
py -m http.server 8123 --bind 127.0.0.1
```

## 检查和维护

在仓库根目录运行 `node scripts/check-site.mjs`，检查站内资源路径、锚点、新标签页链接和内容安全策略。脚本只用 Node 内置模块。

主站的脚本、样式、图片和字体来自本站。翻译使用纯文本和指定属性。保留强调格式时，给强调标签和相邻文本分别设置翻译键。

`projects/` 中的三个单文件游戏用 CSP 哈希允许自己的内联脚本和样式。编辑后先审查代码，再运行 `node scripts/check-site.mjs --update-hashes` 同步哈希。`games/2359/` 使用外部脚本和样式文件。

[PROJECT: PHANTOM](phantom/README.md) 的生产构建由 Vite 写入 `phantom/dist/`，与主站一起部署到 GitHub Pages。构建配置会添加生产环境的内容安全策略。开发和预览默认仅监听本机。

```sh
cd phantom
pnpm install --frozen-lockfile
pnpm audit
pnpm run dev
# 停止开发服务器后再构建
pnpm run build
```

## 写一篇新笔记

1. 复制 `notes/_template.html`，命名为日期和英文短标题。
2. 更新页面标题、摘要、日期和分类，在 `.prose` 中写正文。准备发布时移除模板的 `noindex`。
3. 在 `notes.html` 添加文章链接和摘要，填写 `data-cat`，更新静态数量。
4. 更新首页近期笔记，在 `assets/js/i18n.js` 添加对应中文。
5. 运行站内检查并预览两种语言。

本站是个人作品与笔记的归档。文章与代码欢迎阅读和参考，请勿整站搬运或用于商业用途。
