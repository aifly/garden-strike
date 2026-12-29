# 植物突击队 · 末日花园

一款在浏览器中运行的单人 3D 飞行射击游戏。驾驶豌豆飞梭或卷心菜重炮，穿过强化门，在三个庭院中迎战巨型园丁。

![阳光庭院实机画面](art/garden-strike-v2/01-cabbage-garden.png)

## 本地试玩

在仓库根目录运行以下命令。

```bash
python3 -m http.server 4186 --bind 127.0.0.1
```

打开[游戏大厅](http://127.0.0.1:4186/garden-strike/)，使用支持 WebGL 的浏览器即可游玩。游戏已包含 Three.js 和本地素材，无需安装依赖。

- 用左右方向键、A 和 D 键或左右拖动来移动，植物会自动射击。
- 穿过左侧或右侧的门选择本局强化。躲开红色冲撞区和紫色孢子。
- 能量满后按空格或点技能按钮。按 Esc 或 P 暂停。

[操作与计分说明](garden-strike/README.md) · [实机图集](art/garden-strike-v2/README.md) · [Three.js 许可](garden-strike/vendor/three.LICENSE)

## 测试

安装 Node.js 22 后，在仓库根目录运行 `npm test`。
