import { _decorator, Component, Vec3, Vec2, Graphics, Color, Node, UITransform, input, Input, EventMouse, Camera, view, math, Node as CCNode } from 'cc';
import { SDFDebugGlobal } from './SDFDebugGlobal';
import { SDFFieldBaker } from './SDFFieldBaker';
const { ccclass, property } = _decorator;

/** Simple agent that adjusts velocity direction to avoid obstacles using SDF gradient. */
@ccclass('SDFAgent')
export class SDFAgent extends Component {
    @property(SDFFieldBaker)
    field: SDFFieldBaker | null = null;

    @property
    speed = 2;

    @property({ tooltip: 'Desired movement direction on XZ plane (will be normalized).'} )
    desiredDir = new Vec2(1, 0);

    @property
    radius = 0.3; // personal radius

    @property
    avoidanceStrength = 1.5;

    @property({ tooltip:'显示半径与速度方向(需要子节点 Graphics)'} )
    showDebug = true;
    @property({ tooltip:'运行时也显示调试'} )
    debugInRuntime = false;
    @property
    debugColor: Color = new Color(255,0,0,255);
    @property({ tooltip:'跟随鼠标(需要 Camera)'} )
    private _followMouse = false;
    @property({ tooltip:'跟随鼠标(需要 Camera)' })
    get followMouse() { return this._followMouse; }
    set followMouse(v: boolean) { if (this._followMouse === v) return; this._followMouse = v; v ? this._bindInput() : this._unbindInput(); }
    @property(Camera)
    followCamera: Camera | null = null;

    private _mouseWorld: Vec3 | null = null;
    @property({ tooltip:'可选: Canvas 节点用于 UI 2D 转换' })
    canvasNode: CCNode | null = null;
    @property({ tooltip:'避免抖动: 0=无平滑, 0.5=中等, 0.9=很平滑' })
    velocitySmoothing = 0.15;
    @property({ tooltip:'法线轻推强度(0-2)' })
    avoidancePush = 0.6;

    private _gfx: Graphics | null = null;
    private _lastVel = new Vec2(0,0);

    onEnable() { this._ensureGfx(); if (this.followMouse) this._bindInput(); }
    onDisable() { if (this.followMouse) this._unbindInput(); }

    private _bindInput() {
    input.on(Input.EventType.MOUSE_MOVE, this._onMouseMove, this);
    }
    private _unbindInput() {
        input.off(Input.EventType.MOUSE_MOVE, this._onMouseMove, this);
    }
    private _onMouseMove(e: EventMouse) {
        if (!this.followCamera) return;
        const p = e.getLocation();
        const out = new Vec3();
        // Primary: use camera screenToWorld (orthographic 2D)
        try {
            this.followCamera.screenToWorld(new Vec3(p.x, p.y, 0), out);
        } catch { /* fallback below */ }
        if (Number.isNaN(out.x) || Math.abs(out.x) > 1e9) {
            // Fallback approximate center-origin conversion for UI 2D
            const vs = view.getVisibleSize();
            out.set(p.x - vs.width * 0.5, p.y - vs.height * 0.5, this.node.worldPosition.z);
            if (this.canvasNode) {
                const cpos = this.canvasNode.worldPosition;
                out.x += cpos.x; out.y += cpos.y;
            }
        } else {
            out.z = this.node.worldPosition.z; // keep plane
        }
        this._mouseWorld = out;
    }

    private _ensureGfx() {
        if (!this.showDebug) return;
        if (!this._gfx) {
            let child = this.node.getChildByName('__AgentDebug');
            if (!child) { child = new Node('__AgentDebug'); this.node.addChild(child); }
            if (!child.getComponent(UITransform)) child.addComponent(UITransform);
            this._gfx = child.getComponent(Graphics) || child.addComponent(Graphics);
            child.layer = this.node.layer;
        }
    }

    update(dt: number) {
        if (!this.field) return;
        const wp = this.node.worldPosition.clone();
        let dir = this.desiredDir.clone();
        if (this._followMouse && this._mouseWorld) {
            const wp2 = this.node.worldPosition;
            dir.set(this._mouseWorld.x - wp2.x, this._mouseWorld.y - wp2.y);
        }
        if (dir.lengthSqr() < 1e-6) return;
        dir.normalize();
        // Desired linear velocity
        let vel = dir.clone().multiplyScalar(this.speed);
        // Sample at current position (avoid overshoot jitter)
        const d = this.field.sample(wp);
        if (d < this.radius) {
            const n = this.field.gradient(wp); // outward normal
            // Remove inward normal component only (sliding)
            const inward = vel.x * n.x + vel.y * n.y;
            if (inward < 0) {
                vel.x -= n.x * inward; // subtract inward (inward negative => add magnitude)
                vel.y -= n.y * inward;
            }
            // Small outward push proportional to penetration
            const pen = this.radius - d;
            if (pen > 0) {
                vel.x += n.x * pen / this.radius * this.avoidancePush * this.speed;
                vel.y += n.y * pen / this.radius * this.avoidancePush * this.speed;
            }
        }
        // Smoothing
        if (this.velocitySmoothing > 0 && this._lastVel.lengthSqr() > 0) {
            vel.x = math.lerp(this._lastVel.x * this.speed, vel.x, 1 - this.velocitySmoothing);
            vel.y = math.lerp(this._lastVel.y * this.speed, vel.y, 1 - this.velocitySmoothing);
        }
        // Clamp speed
        const len = Math.sqrt(vel.x * vel.x + vel.y * vel.y);
        if (len > 1e-5) {
            vel.x /= len; vel.y /= len;
            this._lastVel.set(vel.x, vel.y);
            this.node.setWorldPosition(new Vec3(wp.x + vel.x * this.speed * dt, wp.y + vel.y * this.speed * dt, wp.z));
        }
    this._drawDebug();
    }

    private _isEditor(): boolean { return !!(globalThis as any).CC_EDITOR; }

    private _drawDebug() {
    if (!this.showDebug || (!this.debugInRuntime && !this._isEditor()) || !SDFDebugGlobal.globalEnabled) return;
        this._ensureGfx();
        if (!this._gfx) return;
        const g = this._gfx; g.clear();
        g.strokeColor = this.debugColor; g.lineWidth = 2;
        const r = this.radius;
        const segs = 32;
        for (let i=0;i<=segs;i++) {
            const t = i/segs*Math.PI*2; const x=Math.cos(t)*r; const y=Math.sin(t)*r;
            if (i===0) g.moveTo(x,y); else g.lineTo(x,y);
        }
        g.stroke();
        // velocity arrow
        const vx = this._lastVel.x * r;
        const vy = this._lastVel.y * r;
        g.moveTo(0,0); g.lineTo(vx,vy);
        const head = 0.3*r;
        g.moveTo(vx,vy); g.lineTo(vx - this._lastVel.x*head + -this._lastVel.y*head*0.5, vy - this._lastVel.y*head + this._lastVel.x*head*0.5);
        g.moveTo(vx,vy); g.lineTo(vx - this._lastVel.x*head + this._lastVel.y*head*0.5, vy - this._lastVel.y*head - this._lastVel.x*head*0.5);
        g.stroke();
    }
}
