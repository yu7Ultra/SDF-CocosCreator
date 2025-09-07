## SDF-CocosCreator / 基于 SDF 的避障与群体 Steering (Cocos Creator)

English | [中文在后面 / Chinese below](#中文说明)

---
### 1. Overview
This project provides a Signed Distance Field (SDF) based obstacle avoidance & crowd steering toolkit for Cocos Creator (3.x). It includes:
- CPU baking of a 2D SDF grid (XY plane) from multiple obstacle shapes (rectangle, ellipse, polygon) with rotation & scale.
- Rich visualization: cell heat map, obstacle outlines, optional iso-contours (Marching Squares), height mapping colors.
- Steering agents: a feature-rich agent (`SDFAgent`) and a high‑performance lightweight agent (`SDFAgentFast`).
- Mutual agent avoidance (toggle) treating agents as dynamic circles.
- Large scale benchmark support (10,000+ lightweight agents).
- JSON export/import for baked SDF data.
- Global debug toggle + selective runtime drawing.
- Batched visualization for thousands of fast agents (`SDFFastAgentsVisualizer`).

Use cases: crowd movement, local collision avoidance, navigation prototyping, spatial analysis, quick research iterations.

---
### 2. Main Components
| Component | Purpose |
|-----------|---------|
| `SDFObstacle` | Defines an obstacle (RECT / ELLIPSE / POLYGON) with transform, supports height value, outline drawing. |
| `SDFFieldBaker` | Bakes SDF grid, stores data, provides `sample / gradient / sampleXY / gradientXY`, draws visualization layers, exports/imports JSON. |
| `SDFAgent` | Full-feature agent: mouse follow, sliding on obstacles, stuck detection + detour logic, mutual avoidance, debug drawing. |
| `SDFAgentFast` | Minimal allocation agent for mass simulation (separate `step(dt)` call). Optional mutual avoidance. |
| `SDFBatchSpawner` | Spawns & updates thousands of `SDFAgentFast` and logs performance statistics. |
| `SDFFastAgentsVisualizer` | Single Graphics batching to render many fast agents as dots / velocity lines (debug only). |
| `SDFDebugGlobal` | Global static flag + hotkey (F9) to enable/disable all debug visuals. |

---
### 3. Feature Highlights
- Shape SDFs: exact analytical distance for rectangle / ellipse / polygon (winding + edge distance). 
- Rotation & Scale aware sampling (inverse transform per obstacle).
- Grid sampling resolution control + stride skipping + capped draw cells for performance.
- Iso-contours (Marching Squares) with stroke batching (prevents giant path buffers).
- Height mapping colorization (optional gradient effect).
- Fast sampling variants (`sampleXY`, `gradientXY`) returning float / gradient without temporary allocations.
- Agent sliding, outward penetration push, smoothing (velocity damping), stuck detection (progress monitor) + side detour selection.
- Mutual agent avoidance (circle separation + predictive soft approach zone).
- Serialization (JSON): versioned metadata + grid metrics.
- Benchmark hooks: bake duration + multi-agent stepping timing.

---
### 4. Quick Start
1. Create a node and add `SDFFieldBaker`.
2. Add child nodes with `SDFObstacle` components (set shape + dimensions / polygon points).
3. Configure bake width/height + resolution in `SDFFieldBaker`.
4. Click bake (in editor) or trigger at runtime (ensure obstacles active).
5. Add an `SDFAgent` and assign the baker in the `field` property.
6. Enable `followMouse` and assign a Camera (orthographic) to test interactive steering.
7. For large scale: create a node with `SDFBatchSpawner` (point to the baker) and configure amount.
8. (Optional) Add `SDFFastAgentsVisualizer` to visualize the mass agents.
9. Press F9 to toggle global debug drawing (if implemented binding remains).

---
### 5. Mutual Agent Avoidance
`SDFAgent` & `SDFAgentFast` each expose toggles:
- `avoidAgents` (enable / disable)
- `agentAvoidStrength` (push force)
- `agentRangeMultiplier` (early soft avoidance radius)
- `agentMaxCheck` (cap scanned neighbors per frame; reduces O(N²) cost)

Disable it for pure obstacle-only perf tests.

---
### 6. Stuck + Detour Logic (SDFAgent)
If progress toward target stagnates (low distance improvement for `stuckTime`), the agent selects a side tangent (choosing freer side via distance probes) and temporarily biases motion tangentially until progress recovers or timeout occurs.

---
### 7. Performance Tips
- Reduce `resX / resY` or raise `sampleStep` to speed baking.
- Limit `maxDrawCells` & disable iso-contours for runtime heavy scenes.
- Use `SDFAgentFast` for large crowds; keep `avoidAgents` off first, then enable with small `agentMaxCheck` (4~8) if needed.
- Increase `refreshInterval` in `SDFFastAgentsVisualizer` when >5k agents.
- Lower `tangentialBoost` if oscillation occurs near thin passages.

---
### 8. Serialization
Call `exportJSON()` on `SDFFieldBaker` to obtain a JSON string (store as asset / remote). Use `importJSON(json)` to load precomputed grids instead of re-baking at runtime.

---
### 9. Possible Extensions (Roadmap)
- GPU / worker-thread baking.
- Polyline merging + contour simplification.
- ORCA / RVO advanced velocity obstacle model.
- Sector / spatial hashing for neighbor acceleration.
- Dynamic obstacle updates with partial re-bake tiles.

---
### 10. Troubleshooting
| Symptom | Cause | Mitigation |
|---------|-------|------------|
| Agent spins near straight barrier | Stuck without lateral bias | Detour logic already added; tweak `stuckTime` / `tangentialBoost`. |
| Large memory spike baking | Resolution too high | Reduce `resX/resY` or region size. |
| Jitter at obstacle edges | Oversample gradient noise | Slightly raise `velocitySmoothing` or decrease `avoidancePush`. |
| Crowd FPS drop | O(N²) neighbor checks | Lower `agentMaxCheck`, disable mutual avoidance, batch visualize. |

---
### 11. Folder Notes
`assets/sdf/` contains core scripts:
```
SDFObstacle.ts
SDFFieldBaker.ts
SDFAgent.ts
SDFAgentFast.ts
SDFBatchSpawner.ts
SDFFastAgentsVisualizer.ts
SDFDebugGlobal.ts
```

---
### 12. License
No explicit license file included yet. Add one (e.g., MIT) if distributing.

---
### 13. Contributions
Issues / PRs: add profiling traces, new SDF shapes, GPU path, or improved polygon editing tools.

---
### 14. Disclaimer
This is an experimental steering toolkit focusing on clarity + iteration speed, not a drop‑in AAA crowd engine (yet!). Optimize further for production needs.

---
<a id="中文说明"></a>
## 中文说明

### 1. 项目概述
本项目在 Cocos Creator (3.x) 中实现基于有向距离场 (Signed Distance Field, SDF) 的二维避障与群体移动系统，含：
- 支持多种障碍（矩形 / 椭圆 / 多边形），含旋转与缩放。
- SDF 网格烘培、采样与梯度查询（含快速 float 版本）。
- 可视化：栅格距离热力图、高度映射、障碍轮廓、等值线（Marching Squares，批量绘制）。
- 两类代理：功能完整型（`SDFAgent`）与高性能轻量型（`SDFAgentFast`）。
- 代理间互相避让（圆形近似，可开关）。
- 大规模（1万+) 性能测试与批量绘制支持。
- JSON 导出 / 导入保存烘培结果。
- 全局调试开关 (F9) 与运行时可选绘制。

### 2. 主要脚本
| 脚本 | 作用 |
|------|------|
| `SDFObstacle` | 定义障碍, 计算局部/世界 SDF。 |
| `SDFFieldBaker` | 烘培网格，存储与采样，绘制调试。 |
| `SDFAgent` | 完整代理：鼠标跟随、滑动、卡住绕行、互避、调试。 |
| `SDFAgentFast` | 高性能代理：适合海量。 |
| `SDFBatchSpawner` | 批量生成与性能统计。 |
| `SDFFastAgentsVisualizer` | 批量绘制快速代理。 |
| `SDFDebugGlobal` | 全局调试开关。 |

### 3. 快速使用
1. 创建节点挂 `SDFFieldBaker`，设置区域宽高与分辨率。
2. 添加子节点，挂 `SDFObstacle` 设置形状/尺寸/点集。
3. 执行烘培（编辑器或运行时）。
4. 添加 `SDFAgent`，指定 `field`，可启用 `followMouse` 并设置相机。
5. 大规模测试：放置 `SDFBatchSpawner` 并设定数量。
6. 加 `SDFFastAgentsVisualizer` 查看海量代理分布。
7. F9 切换全局调试显示。

### 4. 代理互相避让
属性：`avoidAgents / agentAvoidStrength / agentMaxCheck / agentRangeMultiplier`。性能敏感场景降低 `agentMaxCheck` 或关闭。

### 5. 卡住与绕障
通过记录目标距离变化判断是否进展不足，进入切向绕行（挑选更空侧）。参数：`stuckTime`、`tangentialBoost` 可微调。

### 6. 性能建议
- 降低分辨率或缩小烘培区域。
- 关闭等值线、减小绘制频率。
- 海量代理使用 `SDFAgentFast` 并关闭互避。
- 批量可视化设刷新间隔 > 0。

### 7. 序列化
`exportJSON()` 得到文本，可存文件或服务器；`importJSON(json)` 直接加载。

### 8. 可扩展方向
- GPU / Worker 并行烘培
- 轮廓线合并与简化
- ORCA / RVO 高级速度规划
- 空间网格 / 四叉树加速邻域
- 动态障碍增量更新

### 9. 常见问题
| 问题 | 原因 | 解决 |
|------|------|------|
| 原地转圈 | 缺乏侧向偏移 | 已有绕障逻辑，调参 stuckTime / tangentialBoost |
| 边缘抖动 | 法线跳动 | 增加 velocitySmoothing 或降低 avoidancePush |
| 大量掉帧 | 邻居检测过多 | 降低 agentMaxCheck / 关互避 |
| 烘培慢 | 分辨率或区域过大 | 降 resX/resY 或区域 |

### 10. 许可
暂未附带 LICENSE，可按需求添加（例如 MIT）。

### 11. 致谢 / 贡献
欢迎提交优化、更多形状、GPU 版本或改进多边形编辑功能的 PR。

---
### 结束语
该项目更偏原型 & 学习用途，生产环境可在此基础上再做并行化、缓存与更复杂行为模型扩展。

---
If you build interesting extensions, feel free to share!

