# Illustrator Split / Dedupe / Dash

一款免费开源的 Adobe Illustrator 脚本：把选中的路径从锚点处拆成独立线段，识别完全重合、反向重合与部分重合的直线区段，只保留一份几何结果，并把发生重叠的区段改为虚线。

## 主要功能

- 处理路径、复合路径和编组中的路径。
- 矩形等闭合路径会在每个锚点处断开。
- 曲线会按误差折线化，再参与拆分和判断。
- 支持完全重合、反向重合和部分重合线段。
- 只将真正重叠的区段设置为虚线，其他区段保留原描边。
- 重叠误差默认 `0.1 mm`，虚线默认 `2 mm / 1 mm`。
- 结果集中放入 `Split_Dedupe_Result` 编组。
- 界面底部署名为 `mootop.top`。

## 下载与使用

1. 下载发行包并解压。
2. 在 Illustrator 中选择需要处理的对象。
3. 选择“文件 → 脚本 → 其他脚本”。
4. 打开 `Illustrator_Split_Dedupe_Dash.jsx`。
5. 设置误差、虚线长度和间隔，然后开始处理。

完整说明请参阅 [HELP.md](HELP.md)，开发思路请参阅 [DEVELOPMENT_NOTES.md](DEVELOPMENT_NOTES.md)。

## 重要提示

脚本会在成功生成结果后删除被处理的原路径。首次使用请在文件副本上测试；处理后如需恢复，可立即撤销。

## 兼容性

- Adobe Illustrator 2022 或更高版本
- Windows / macOS
- ExtendScript (`.jsx`)

## 许可

[MIT License](LICENSE) — 免费使用、修改与分发。

项目主页：[mootop.top](https://mootop.top)
