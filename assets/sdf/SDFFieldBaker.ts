import { _decorator, Component, Vec2, Vec3, Color, Graphics, math, Node, UITransform } from 'cc';
import { SDFDebugGlobal } from './SDFDebugGlobal';
import { SDFObstacle } from './SDFObstacle';
const { ccclass, property, executeInEditMode } = _decorator;

/** Stores & bakes a signed distance field over a rectangular area on XZ plane. */
@ccclass('SDFFieldBaker')
@executeInEditMode(true)
export class SDFFieldBaker extends Component {
    @property
    width = 10;
    @property
    height = 10;
    @property({ tooltip: 'Grid resolution X (number of samples along width). >=2' })
    resX = 64;
    @property({ tooltip: 'Grid resolution Y (number of samples along height). >=2' })
    resY = 64;

    @property({ tooltip: 'Obstacles to include in SDF.',type:SDFObstacle })
    obstacles: SDFObstacle[] = [];

    @property({ tooltip: 'Trigger a bake when set true.' })
    set triggerBake(v: boolean) { if (v) { this._needsBake = true; } }
    get triggerBake() { return false; }

    @property({ tooltip: 'Show visualization (requires Graphics component child).'} )
    show = true;
    @property({ tooltip: '运行时(非编辑器)也绘制调试可视化' })
    drawInRuntime = true;
    @property({ tooltip:'触发性能压测 (自动重置为 false)'} )
    set triggerBenchmark(v: boolean) { if (v) { this._runBenchmark(); } }
    get triggerBenchmark() { return false; }
    @property({ tooltip:'压测循环次数' })
    benchmarkIterations = 5;

    @property({ tooltip: 'Max absolute distance clamped for color mapping.' })
    maxVizDistance = 2.0;

    @property({ tooltip: 'Draw every nth cell (1 = all).'})
    sampleStep = 4;

    @property({ tooltip: 'Draw obstacle boundary outlines.' })
    drawObstacles = true;
    @property({ tooltip: 'Outline color for obstacles.' })
    obstacleOutlineColor: Color = new Color(0, 255, 0, 255);
    @property({ tooltip: 'Ellipse outline segments.' })
    ellipseSegments = 32;
    @property({ tooltip: 'Obstacle outline line width (world units).' })
    obstacleOutlineWidth = 0.05;

    @property({ tooltip: '最大可视化格子数 (自动抽样限制)。' })
    maxDrawCells = 10000;
    @property({ tooltip: '等值线批量描边段数量（达到后立即 stroke 并重新开始路径，避免缓冲过大）' })
    isoStrokeBatch = 800;

    // Serialized SDF data (row-major: y * resX + x)
    @property
    private _sdfData: number[] = [];
    @property({ tooltip:'是否序列化结果以便保存' })
    allowSerialize = true;

    private _needsBake = false;
    private _gfx: Graphics | null = null;

    onEnable() {
        this._ensureGraphics();
    }

    update(dt: number) {
        if (this._needsBake) {
            this._needsBake = false;
            this.bake();
        }
    if (this.show && (this.drawInRuntime || this._isEditor()) && SDFDebugGlobal.globalEnabled) {
            this._draw();
        } else if (this._gfx) {
            this._gfx.clear();
        }
    }

    private _isEditor(): boolean { return !!(globalThis as any).CC_EDITOR; }

    private _ensureGraphics() {
        if (!this._gfx) {
            let gnode = this.node.getChildByName('__SDFViz');
            if (!gnode) {
                gnode = new Node('__SDFViz');
                this.node.addChild(gnode);
                const ui = gnode.addComponent(UITransform);
                ui.setContentSize(this.width, this.height);
            }
            const ui = gnode.getComponent(UITransform);
            if (ui) ui.setContentSize(this.width, this.height);
            this._gfx = gnode.getComponent(Graphics) || gnode.addComponent(Graphics);
            gnode.layer = this.node.layer;
        }
    }

    private _runBenchmark() {
        if (!this._sdfData.length) this.bake();
        const it = Math.max(1, this.benchmarkIterations | 0);
        const start = performance.now();
        for (let i=0;i<it;i++) this.bake();
        const total = performance.now() - start;
        const cells = this.resX * this.resY;
        const perBake = total / it;
        const mcps = cells / (perBake/1000) / 1_000_000; // million cells per second
        // eslint-disable-next-line no-console
        console.log(`[SDFFieldBaker][Benchmark] iterations=${it} res=${this.resX}x${this.resY} cells=${cells} total=${total.toFixed(2)}ms avg=${perBake.toFixed(2)}ms throughput=${mcps.toFixed(2)}Mcells/s`);
    }

    bake() {
        const n = this.resX * this.resY;
        this._sdfData = new Array(n);
    // Plane now XY; keep node.z as constant depth
    const center = this.node.worldPosition;
    const origin = new Vec3(center.x - this.width * 0.5, center.y - this.height * 0.5, center.z);
        const stepX = this.width / (this.resX - 1);
        const stepY = this.height / (this.resY - 1);
        for (let iy = 0; iy < this.resY; iy++) {
            for (let ix = 0; ix < this.resX; ix++) {
                const wx = origin.x + ix * stepX;
        const wy = origin.y + iy * stepY;
        const pos = new Vec3(wx, wy, origin.z);
                let d = 1e6;
                for (const ob of this.obstacles) {
                    if (!ob) continue;
                    const od = ob.distanceWorld(pos);
                    if (Math.abs(od) < Math.abs(d)) d = od; // choose smallest magnitude signed distance
                }
                this._sdfData[iy * this.resX + ix] = d;
            }
        }
    }

    /** 导出当前 SDF 数据为 JSON 字符串 */
    exportJSON(): string {
        if (!this.allowSerialize || !this._sdfData.length) return '{}';
        const data = {
            version:1,
            width:this.width,
            height:this.height,
            resX:this.resX,
            resY:this.resY,
            origin:[this.node.worldPosition.x - this.width*0.5, this.node.worldPosition.y - this.height*0.5],
            sdf:this._sdfData,
        };
        return JSON.stringify(data);
    }

    /** 载入 JSON 字符串（需匹配导出结构） */
    importJSON(json: string) {
        try {
            const obj = JSON.parse(json);
            if (obj && obj.sdf && obj.resX === this.resX && obj.resY === this.resY) {
                this._sdfData = obj.sdf;
            }
        } catch(e) { /* ignore */ }
    }

    // Sample signed distance at world position (bilinear)
    sample(world: Vec3): number {
        if (!this._sdfData.length) return 1e6;
    const ox = this.node.worldPosition.x - this.width * 0.5;
    const oy = this.node.worldPosition.y - this.height * 0.5;
    const u = (world.x - ox) / this.width;
    const v = (world.y - oy) / this.height;
        if (u < 0 || u > 1 || v < 0 || v > 1) return 1e6; // outside
        const x = u * (this.resX - 1);
        const y = v * (this.resY - 1);
        const x0 = Math.floor(x); const x1 = Math.min(x0 + 1, this.resX - 1);
        const y0 = Math.floor(y); const y1 = Math.min(y0 + 1, this.resY - 1);
        const sx = x - x0; const sy = y - y0;
        const i = (ix: number, iy: number) => this._sdfData[iy * this.resX + ix];
        const d00 = i(x0, y0);
        const d10 = i(x1, y0);
        const d01 = i(x0, y1);
        const d11 = i(x1, y1);
        const d0 = d00 + (d10 - d00) * sx;
        const d1 = d01 + (d11 - d01) * sx;
        return d0 + (d1 - d0) * sy;
    }

    // Approximate gradient from samples
    gradient(world: Vec3, eps = 0.1): Vec2 {
    const dx = this.sample(new Vec3(world.x + eps, world.y, world.z)) - this.sample(new Vec3(world.x - eps, world.y, world.z));
    const dy = this.sample(new Vec3(world.x, world.y + eps, world.z)) - this.sample(new Vec3(world.x, world.y - eps, world.z));
    const g = new Vec2(dx, dy);
        if (g.lengthSqr() > 1e-6) g.multiplyScalar(1 / g.length());
        return g;
    }

    // ---- Fast numeric sampling helpers (avoid alloc for mass agent updates) ----
    sampleXY(wx: number, wy: number): number {
        const data = this._sdfData;
        if (!data.length) return 1e6;
        const ox = this.node.worldPosition.x - this.width * 0.5;
        const oy = this.node.worldPosition.y - this.height * 0.5;
        const u = (wx - ox) / this.width; if (u < 0 || u > 1) return 1e6;
        const v = (wy - oy) / this.height; if (v < 0 || v > 1) return 1e6;
        const fx = u * (this.resX - 1);
        const fy = v * (this.resY - 1);
        let x0 = fx | 0; let y0 = fy | 0;
        const x1 = x0 + 1 < this.resX ? x0 + 1 : x0;
        const y1 = y0 + 1 < this.resY ? y0 + 1 : y0;
        const sx = fx - x0; const sy = fy - y0;
        const i00 = data[y0 * this.resX + x0];
        const i10 = data[y0 * this.resX + x1];
        const i01 = data[y1 * this.resX + x0];
        const i11 = data[y1 * this.resX + x1];
        const d0 = i00 + (i10 - i00) * sx;
        const d1 = i01 + (i11 - i01) * sx;
        return d0 + (d1 - d0) * sy;
    }

    gradientXY(wx: number, wy: number, eps = 0.1, out?: Vec2): Vec2 {
        const dx = this.sampleXY(wx + eps, wy) - this.sampleXY(wx - eps, wy);
        const dy = this.sampleXY(wx, wy + eps) - this.sampleXY(wx, wy - eps);
        if (!out) out = new Vec2();
        out.x = dx; out.y = dy;
        const len2 = out.x * out.x + out.y * out.y;
        if (len2 > 1e-6) {
            const inv = 1 / Math.sqrt(len2); out.x *= inv; out.y *= inv;
        }
        return out;
    }

    private _draw() {
        this._ensureGraphics();
        if (!this._gfx) return;
        const g = this._gfx;
        g.clear();
        if (!this._sdfData.length) return;
    const originX = -this.width * 0.5;
    const originY = -this.height * 0.5;
        const stepX = this.width / (this.resX - 1);
        const stepY = this.height / (this.resY - 1);
        const maxD = this.maxVizDistance;

        // 动态限制绘制数量，避免大量 g.rect 调用导致底层 TypedArray 过大
        const cellsPerRow = Math.ceil(this.resX / this.sampleStep);
        const rows = Math.ceil(this.resY / this.sampleStep);
        let drawCells = cellsPerRow * rows;
        if (drawCells > this.maxDrawCells) {
            const scale = Math.sqrt(drawCells / this.maxDrawCells);
            const newStep = Math.max(1, Math.round(this.sampleStep * scale));
            if (newStep !== this.sampleStep) {
                // 不直接改属性（避免序列化污染），使用局部变量
                for (let iy = 0; iy < this.resY; iy += newStep) {
                    for (let ix = 0; ix < this.resX; ix += newStep) {
                        const d = this._sdfData[iy * this.resX + ix];
                        const norm = math.clamp(d / maxD, -1, 1);
                        const r = norm < 0 ? 1 : 1 - norm;
                        const b = norm > 0 ? 1 : 1 + norm;
                        const c = new Color(Math.floor(255 * r), 0, Math.floor(255 * b), 255);
                        g.strokeColor = c; g.fillColor = c;
                        const px = originX + ix * stepX;
                        const py = originY + iy * stepY;
                        const s = (stepX + stepY) * 0.1;
                        g.rect(px - s * 0.5, py - s * 0.5, s, s);
                        g.fill();
                    }
                }
            } else {
                // fallback 正常路径
                this._drawCells(g, originX, originY, stepX, stepY, maxD);
            }
        } else {
            this._drawCells(g, originX, originY, stepX, stepY, maxD);
        }
    // Outline
        g.strokeColor = new Color(255, 255, 0, 255);
        g.lineWidth = 2;
        g.rect(-this.width * 0.5, -this.height * 0.5, this.width, this.height);
        g.stroke();

        if (this.drawObstacles) {
            this._drawObstacleOutlines(g);
        }
        if (this.drawIsoContours) {
            this._drawIsoContours(g, originX, originY, stepX, stepY);
        }
    }

    private _drawCells(g: Graphics, originX: number, originY: number, stepX: number, stepY: number, maxD: number) {
        for (let iy = 0; iy < this.resY; iy += this.sampleStep) {
            for (let ix = 0; ix < this.resX; ix += this.sampleStep) {
                const d = this._sdfData[iy * this.resX + ix];
                let c: Color;
                if (this.heightMapping) {
                    const wx = this.node.worldPosition.x + originX + ix * stepX;
                    const wy = this.node.worldPosition.y + originY + iy * stepY;
                    const hVal = this._sampleHeight(wx, wy);
                    const t = math.clamp01((hVal - this.heightMin) / Math.max(1e-6, this.heightMax - this.heightMin));
                    c = new Color(
                        this.heightColorLow.r + (this.heightColorHigh.r - this.heightColorLow.r) * t,
                        this.heightColorLow.g + (this.heightColorHigh.g - this.heightColorLow.g) * t,
                        this.heightColorLow.b + (this.heightColorHigh.b - this.heightColorLow.b) * t,
                        255
                    );
                } else {
                    const norm = math.clamp(d / maxD, -1, 1);
                    const r = norm < 0 ? 1 : 1 - norm;
                    const b = norm > 0 ? 1 : 1 + norm;
                    c = new Color(Math.floor(255 * r), 0, Math.floor(255 * b), 255);
                }
                g.strokeColor = c; g.fillColor = c;
                const px = originX + ix * stepX;
                const py = originY + iy * stepY;
                const s = (stepX + stepY) * 0.1;
                g.rect(px - s * 0.5, py - s * 0.5, s, s);
                g.fill();
            }
        }
    }

    // ---------- Height Mapping ----------
    @property({ tooltip:'开启高度映射着色' })
    heightMapping = false;
    @property({ tooltip:'高度最小值' })
    heightMin = 0;
    @property({ tooltip:'高度最大值' })
    heightMax = 10;
    @property
    heightColorLow: Color = new Color(0, 64, 255, 255);
    @property
    heightColorHigh: Color = new Color(255, 128, 0, 255);

    private _sampleHeight(wx: number, wy: number): number {
        if (!this.obstacles.length) return this.heightMin;
        let best = Infinity; let h = this.heightMin;
        const tmp = new Vec3(wx, wy, this.node.worldPosition.z);
        for (const ob of this.obstacles) {
            if (!ob) continue;
            const d = Math.abs(ob.distanceWorld(tmp));
            if (d < best) { best = d; h = ob.height; }
        }
        return h;
    }

    // ---------- Iso Contours ----------
    @property({ tooltip:'绘制等值线 (Marching Squares)' })
    drawIsoContours = false;
    @property({ tooltip:'等值线级别，逗号分隔，如 0,0.5,1' })
    isoLevelList = '0';
    @property({ tooltip:'最大绘制 line 段数防止卡顿' })
    maxIsoSegments = 5000;
    @property({ tooltip:'等值线颜色' })
    isoColor: Color = new Color(0,255,0,255);
    @property({ tooltip:'等值线线宽' })
    isoLineWidth = 1;

    private _parseIsoLevels(): number[] { return this.isoLevelList.split(',').map(s=>parseFloat(s.trim())).filter(n=>!isNaN(n)); }

    private _drawIsoContours(g: Graphics, originX: number, originY: number, stepX: number, stepY: number) {
        const levels = this._parseIsoLevels();
        if (!levels.length) return;
        const w = this.resX; const h = this.resY;
    const maxSegments = this.maxIsoSegments;
    g.strokeColor = this.isoColor; g.lineWidth = this.isoLineWidth;
    let drawn = 0;
    let batchCount = 0;
        for (const level of levels) {
            for (let iy = 0; iy < h - 1; iy++) {
                for (let ix = 0; ix < w - 1; ix++) {
                    if (drawn >= maxSegments) break;
                    const i00 = iy * w + ix;
                    const i10 = i00 + 1;
                    const i01 = i00 + w;
                    const i11 = i01 + 1;
                    const f00 = this._sdfData[i00] - level;
                    const f10 = this._sdfData[i10] - level;
                    const f11 = this._sdfData[i11] - level;
                    const f01 = this._sdfData[i01] - level;
                    const caseId = (f00 < 0 ? 1 : 0) | (f10 < 0 ? 2 : 0) | (f11 < 0 ? 4 : 0) | (f01 < 0 ? 8 : 0);
                    if (caseId === 0 || caseId === 15) continue;
                    const x0 = originX + ix * stepX; const y0 = originY + iy * stepY;
                    const x1 = x0 + stepX; const y1 = y0 + stepY;
                    const interp = (a: number,b: number,t0: number,t1: number)=> {
                        const denom = (t0 - t1);
                        if (Math.abs(denom) < 1e-6) return (a + b) * 0.5; // avoid division by zero
                        return a + (b - a) * (t0 / denom);
                    };
                    // Edge points lazy compute
                    let p: any[] = [];
                    const addSeg = (ax:number,ay:number,bx:number,by:number)=>{ g.moveTo(ax,ay); g.lineTo(bx,by); drawn++; batchCount++; if (batchCount >= this.isoStrokeBatch) { g.stroke(); batchCount=0; } };
                    const e0 = ()=>{ const t = interp(x0,x1,f00,f10); return [t,y0]; }; // top
                    const e1 = ()=>{ const t = interp(y0,y1,f10,f11); return [x1,t]; }; // right
                    const e2 = ()=>{ const t = interp(x0,x1,f01,f11); return [t,y1]; }; // bottom
                    const e3 = ()=>{ const t = interp(y0,y1,f00,f01); return [x0,t]; }; // left
                    switch (caseId) {
                        case 1: case 14: p = [e3(), e0()]; break;
                        case 2: case 13: p = [e0(), e1()]; break;
                        case 3: case 12: p = [e3(), e1()]; break;
                        case 4: case 11: p = [e1(), e2()]; break;
                        case 5: p = [e3(), e0(), e1(), e2()]; break; // two segments
                        case 6: case 9: p = [e0(), e2()]; break;
                        case 7: case 8: p = [e3(), e2()]; break;
                        case 10: p = [e0(), e1(), e3(), e2()]; break; // two segments
                    }
                    for (let k = 0; k < p.length; k += 2) {
                        const a = p[k]; const b = p[k+1]; if (!a||!b) continue; addSeg(a[0],a[1],b[0],b[1]); if (drawn>=maxSegments) break; }
                }
                if (drawn >= maxSegments) break;
            }
        }
    if (batchCount > 0) g.stroke();
    }

    private _drawObstacleOutlines(g: Graphics) {
        const fieldPos = this.node.worldPosition;
        g.strokeColor = this.obstacleOutlineColor;
        g.lineWidth = this.obstacleOutlineWidth;
        for (const ob of this.obstacles) {
            if (!ob) continue;
            const opos = ob.node.worldPosition;
            const ox = opos.x - fieldPos.x; // local X
            const oy = opos.y - fieldPos.y; // local Y for 2D draw plane
            switch (ob.shape) {
                case 0: { // RECT
                    const hw = ob.halfWidth;
                    const hh = ob.halfHeight;
                    g.moveTo(ox - hw, oy - hh);
                    g.lineTo(ox + hw, oy - hh);
                    g.lineTo(ox + hw, oy + hh);
                    g.lineTo(ox - hw, oy + hh);
                    g.close();
                    g.stroke();
                    break;
                }
                case 1: { // ELLIPSE
                    const rx = ob.radiusX;
                    const ry = ob.radiusY;
                    const segs = Math.max(6, this.ellipseSegments | 0);
                    for (let i = 0; i <= segs; i++) {
                        const t = i / segs * Math.PI * 2;
                        const x = ox + Math.cos(t) * rx;
                        const y = oy + Math.sin(t) * ry;
                        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
                    }
                    g.stroke();
                    break;
                }
                case 2: { // POLYGON
                    const pts = ob.points;
                    if (!pts.length) break;
                    for (let i = 0; i < pts.length; i++) {
                        const p = pts[i];
                        const x = ox + p.x;
                        const y = oy + p.y;
                        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
                    }
                    g.close();
                    g.stroke();
                    break;
                }
            }
        }
    }

}
