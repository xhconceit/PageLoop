# PageLoop 原型

在仓库根目录运行 `python3 prototype/serve.py`，打开 [本地原型](http://127.0.0.1:8000/preview/)。
原来的 [首页地址](http://127.0.0.1:8000/) 也会自动跳转，保留查询参数和页面路由。

请用这个脚本启动预览。它让浏览器每次都重新读取本地资源，避免旧脚本和新样式混用。
改完文件后普通刷新即可。页面不会自动刷新，刷新前请先完成当前操作。

[合规复审记录](AUDIT.md)按原编号列出 28 项修复、浏览器验收结果和数据保留范围。

## 基础组件

[组件展示页](http://127.0.0.1:8000/preview/#/components)和资料库共用 [js/ui/index.js](js/ui/index.js) 的原生组件。展示页下方的 React 组件参数表保留作正式版接口参考。原型的调用与返回值可对照 [component-examples.js](js/component-examples.js)。

| 用途 | 创建函数 | 返回值 |
| --- | --- | --- |
| 导航 | `createExpander`、`createSegments`、`createTabs`、`createPager` | 原生元素。通过回调接收操作，用 `setTabsValue` 重置标签页 |
| 反馈与信息 | `createProgress`、`createBanner`、`createBadge`、`createIcon` | 原生元素。连续更新用 `setProgressValue`，传 `value: null` 表示进度未知 |
| 表单 | `createCheckbox`、`createRadio`、`createTextarea`、`createSelect`、`createInput` | 将 `root` 插入页面，读写原生 `control`。下拉框在挂载后调用 `enhanceSelect(control, { signal })`，卸载时中止监听 |
| 操作 | `createButton`、`createDialog` | 按钮返回原生按钮或链接。弹窗返回含 `dialog` 的对象，挂载后用 `openModalDialog` 打开，调用 `requestCloseDialog` 请求关闭 |

组件样式由 [ui.css](css/ui.css)、[fields.css](css/fields.css)、[navigation.css](css/navigation.css)、[icons.css](css/icons.css) 和 [surfaces.css](css/surfaces.css) 管理。展示页只负责示例数据和排列方式，资料库负责搜索、进度、导入等业务状态。
