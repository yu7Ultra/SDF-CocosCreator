import { _decorator, Component, Enum, Vec2, Vec3, math, Graphics, Color } from 'cc';
import { SDFDebugGlobal } from './SDFDebugGlobal';
const { ccclass, property, executeInEditMode } = _decorator;

export enum SDFObstacleType {
    RECT = 0,
    ELLIPSE = 1,
    POLYGON = 2,
}
Enum(SDFObstacleType);

/**
 * SDFObstacle component describes a simple 2D obstacle shape in local space (XZ plane).
 * NOTE: Rotation & non-uniform scale are currently ignored for simplicity; shapes are axis-aligned.
 */
@ccclass('SDFObstacle')
@executeInEditMode(true)
export class SDFObstacle extends Component {
    @property({ type: Enum(SDFObstacleType) })
    shape: SDFObstacleType = SDFObstacleType.RECT;

    // Rectangle half extents
    @property({ visible() { return this.shape === SDFObstacleType.RECT; } })
    halfWidth = 0.5;
    @property({ visible() { return this.shape === SDFObstacleType.RECT; } })
    halfHeight = 0.5;

    // Ellipse radii
    @property({ visible() { return this.shape === SDFObstacleType.ELLIPSE; } })
    radiusX = 0.5;
    @property({ visible() { return this.shape === SDFObstacleType.ELLIPSE; } })
    radiusY = 0.5;

    // Polygon points (local) - must be CCSerializable friendly (Vec2 array)
    @property({ visible() { return this.shape === SDFObstacleType.POLYGON; } ,type:[Vec2]})
    points: Vec2[] = [new Vec2(-0.5, -0.5), new Vec2(0.5, -0.5), new Vec2(0.5, 0.5), new Vec2(-0.5, 0.5)];

    @property({ tooltip:'用于高度映射/排序的高度值' })
    height = 0;

    @property({ tooltip: '在节点自身局部添加可视轮廓(需子节点 Graphics)。'})
    showOutline = true;
    @property
    outlineColor: Color = new Color(255, 128, 0, 255);
    private _gfx: Graphics | null = null;
    @property({ tooltip:'轮廓线宽(世界单位)' })
    lineWidth = 0.05;
    @property({ tooltip:'运行时(非编辑器)也绘制轮廓' })
    drawInRuntime_ = true;

    onEnable() {
        this._ensureGraphics();
    }

    update() {
    if (this.showOutline && (this.drawInRuntime_ || this._isEditor()) && SDFDebugGlobal.globalEnabled) this._draw();
        else if (this._gfx) this._gfx.clear();
    }

    private _isEditor(): boolean { return !!(globalThis as any).CC_EDITOR; }

    private _ensureGraphics() {
        if (!this.showOutline) return;
        if (!this._gfx) {
            const child = this.node.getChildByName('__ObOutline');
            if (child) this._gfx = child.getComponent(Graphics);
            if (!this._gfx) {
                const c = new (this.node.constructor as any)();
                c.name = '__ObOutline';
                this.node.addChild(c);
                this._gfx = c.addComponent(Graphics);
            }
        }
    }

    private _draw() {
        this._ensureGraphics();
        if (!this._gfx) return;
        const g = this._gfx;
        g.clear();
    g.lineWidth = this.lineWidth;
        g.strokeColor = this.outlineColor;
        switch (this.shape) {
            case SDFObstacleType.RECT: {
                const hw = this.halfWidth, hh = this.halfHeight;
                g.moveTo(-hw, -hh); g.lineTo(hw, -hh); g.lineTo(hw, hh); g.lineTo(-hw, hh); g.close(); g.stroke();
                break; }
            case SDFObstacleType.ELLIPSE: {
                const rx = this.radiusX, ry = this.radiusY;
                const segs = 40;
                for (let i = 0; i <= segs; i++) {
                    const t = i / segs * Math.PI * 2;
                    const x = Math.cos(t) * rx;
                    const y = Math.sin(t) * ry;
                    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
                }
                g.stroke();
                break; }
            case SDFObstacleType.POLYGON: {
                const pts = this.points;
                if (!pts.length) break;
                for (let i = 0; i < pts.length; i++) {
                    const p = pts[i];
                    if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
                }
                g.close(); g.stroke();
                break; }
        }
    }

    /** Signed distance in obstacle local 2D (x,z). Negative inside. */
    distanceLocal(p: Vec2): number {
        switch (this.shape) {
            case SDFObstacleType.RECT:
                return this._sdBox(p, new Vec2(this.halfWidth, this.halfHeight));
            case SDFObstacleType.ELLIPSE:
                return this._sdEllipse(p, this.radiusX, this.radiusY);
            case SDFObstacleType.POLYGON:
                return this._sdPolygon(p, this.points);
        }
        return 1e6;
    }

    /** World-space signed distance (XY plane) with rotation & scale. */
    distanceWorld(world: Vec3): number {
        const wpos = this.node.worldPosition;
        const dx = world.x - wpos.x;
        const dy = world.y - wpos.y;
        // inverse rotation around Z
        const euler = this.node.eulerAngles; // degrees
        const rad = euler.z * Math.PI / 180;
        const c = Math.cos(-rad);
        const s = Math.sin(-rad);
        // apply inverse rotation then inverse scale
        const sx = this.node.worldScale.x || 1;
        const sy = this.node.worldScale.y || 1;
        const lx = (c * dx - s * dy) / sx;
        const ly = (s * dx + c * dy) / sy;
        return this.distanceLocal(new Vec2(lx, ly));
    }

    private _sdBox(p: Vec2, h: Vec2): number {
        // Standard rectangle SDF (axis-aligned)
        const d = new Vec2(Math.abs(p.x) - h.x, Math.abs(p.y) - h.y);
        const outside = new Vec2(Math.max(d.x, 0), Math.max(d.y, 0));
        const outsideLen = outside.length();
        const inside = Math.min(Math.max(d.x, d.y), 0);
        return outsideLen + inside; // Negative inside
    }

    private _sdEllipse(p: Vec2, rx: number, ry: number): number {
        // Approximate ellipse SDF by normalizing and scaling by min radius
        if (rx <= 0 || ry <= 0) return 1e6;
        const nx = p.x / rx;
        const ny = p.y / ry;
        const k = Math.sqrt(nx * nx + ny * ny);
        const rmin = Math.min(rx, ry);
        return (k - 1) * rmin; // Negative inside
    }

    private _sdPolygon(p: Vec2, pts: Vec2[]): number {
        if (!pts.length) return 1e6;
        let minDist = 1e9;
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const a = pts[j];
            const b = pts[i];
            // Edge distance
            const e = new Vec2(b.x - a.x, b.y - a.y);
            const w = new Vec2(p.x - a.x, p.y - a.y);
            const t = math.clamp01((w.x * e.x + w.y * e.y) / (e.x * e.x + e.y * e.y));
            const proj = new Vec2(a.x + e.x * t, a.y + e.y * t);
            const dv = new Vec2(p.x - proj.x, p.y - proj.y);
            const d = dv.length();
            if (d < minDist) minDist = d;
            // Winding (ray casting) for inside test
            const cond = ((a.y > p.y) !== (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y + 1e-8) + a.x);
            if (cond) inside = !inside;
        }
        return inside ? -minDist : minDist;
    }
}
