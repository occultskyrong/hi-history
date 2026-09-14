# 关羽人物资料预览

状态：`implemented`（独立、未发布的展示预览），不是 schema 5 全站接入；五份样本 JSON 和正式站点均未改动。

在仓库根目录启动：

```sh
node apps/hsa-site/docs/previews/guanyu/serve.mjs
```

打开 <http://127.0.0.1:4174/docs/previews/guanyu/index.html>。服务只公开预览、五份 JSON、正式站点入口及公开数据 JSON、两份结构/方法 HTML；不公开源码或 `.git`。预览版本为 `0.1.0`，与站点版本分开。

键盘 Tab 使用方向键、Home、End 的手动模式，交互原则参考 [W3C APG Tabs 示例](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/examples/tabs-manual/)；未复制代码或引入依赖。

检查：`node --test apps/hsa-site/docs/previews/guanyu/preview.test.mjs`。该检查不等于史料复核或发布。
