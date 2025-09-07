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

    @property({ tooltip:'是否启用代理之间互相避让(互为圆形SDF)'} )
    avoidAgents = true;
    @property({ tooltip:'代理之间推开强度(0-2)'} )
    agentAvoidStrength = 1.0;
    @property({ tooltip:'检测的最大其它代理数量(性能限制)'} )
    agentMaxCheck = 32;
    @property({ tooltip:'额外检测范围倍数, >1 提前转向'} )
    agentRangeMultiplier = 1.2;

    @property({ tooltip:'判定卡住的最小无进展时间(秒)' })
    stuckTime = 0.5;
    @property({ tooltip:'进展判定最小距离/秒 (过低会误判, 过高难触发)' })
    minProgressPerSec = 0.15;
    @property({ tooltip:'绕障时沿切线附加速度比例(0-2)' })
    tangentialBoost = 0.8;
    @property({ tooltip:'一次绕障最长保持时间(秒)' })
    maxDetourTime = 3.0;

    private _gfx: Graphics | null = null;
    private _lastVel = new Vec2(0,0);
    private _stuckTimer = 0;
    private _lastTargetDist = Number.POSITIVE_INFINITY;
    private _detourSide = 0; // -1 / +1 选择哪侧绕行, 0 未选择
    private _detourTimer = 0;

    private static _instances: SDFAgent[] = [];

    onEnable() { this._ensureGfx(); if (this.followMouse) this._bindInput(); SDFAgent._instances.push(this); }
    onDisable() { if (this.followMouse) this._unbindInput(); const arr = SDFAgent._instances; const i = arr.indexOf(this); if (i>=0) arr.splice(i,1); }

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
        // Desired linear velocity (未受避障修正)
        let vel = dir.clone().multiplyScalar(this.speed);

        // 目标距离(用于卡住检测). followMouse 情况下使用鼠标点; 否则无法判定进展.
        let targetDist = Number.POSITIVE_INFINITY;
        if (this._followMouse && this._mouseWorld) {
            targetDist = Math.hypot(this._mouseWorld.x - wp.x, this._mouseWorld.y - wp.y);
        }
        // Sample at current position (avoid overshoot jitter)
        const d = this.field.sample(wp);
        let usedNormal: Vec2 | null = null;
        if (d < this.radius) {
            const n = this.field.gradient(wp); // outward normal
            usedNormal = n.clone();
            // Remove inward normal component only (sliding)
            const inward = vel.x * n.x + vel.y * n.y;
            if (inward < 0) {
                vel.x -= n.x * inward;
                vel.y -= n.y * inward;
            }
            // Outward push proportional to penetration
            const pen = this.radius - d;
            if (pen > 0) {
                vel.x += n.x * pen / this.radius * this.avoidancePush * this.speed;
                vel.y += n.y * pen / this.radius * this.avoidancePush * this.speed;
            }
        }

    // ---- 卡住检测 & 绕障策略 ----
        if (targetDist !== Number.POSITIVE_INFINITY) {
            const progress = this._lastTargetDist - targetDist; // 正值表示接近
            const minNeeded = this.minProgressPerSec * dt;
            if (progress < minNeeded * 0.5) {
                this._stuckTimer += dt;
            } else {
                this._stuckTimer = 0;
            }
            this._lastTargetDist = targetDist;

            const wantDetour = (this._stuckTimer >= this.stuckTime) || (d < this.radius * 0.95 && targetDist > this.radius * 1.5);
            if (wantDetour) {
                // 需要一个稳定法线; 若未采样过则取一次
                if (!usedNormal) {
                    usedNormal = this.field.gradient(wp).clone();
                }
                const n = usedNormal!; // outward
                // 计算切线 (逆时针旋转 90°)
                const t = new Vec2(-n.y, n.x);
                const tl = t.length();
                if (tl > 1e-5) { t.x /= tl; t.y /= tl; }
                // 缓存/选择绕行侧: 通过比较左右侧更远的距离
                if (this._detourSide === 0) {
                    let leftClear = 0, rightClear = 0;
                    const sampleFn = (x: number, y: number): number => {
                        const baker: any = this.field as any;
                        if (baker.sampleXY) return baker.sampleXY(x, y);
                        // Fallback 3D sample
                        return this.field!.sample(new Vec3(x, y, wp.z));
                    };
                    leftClear = sampleFn(wp.x + t.x * this.radius, wp.y + t.y * this.radius);
                    rightClear = sampleFn(wp.x - t.x * this.radius, wp.y - t.y * this.radius);
                    this._detourSide = leftClear >= rightClear ? 1 : -1; // 选更空旷的一侧
                    this._detourTimer = 0;
                }
                // 添加切向速度提升
                vel.x += t.x * this.tangentialBoost * this.speed * this._detourSide;
                vel.y += t.y * this.tangentialBoost * this.speed * this._detourSide;
                this._detourTimer += dt;
            } else {
                // 进展良好或无须绕行, 逐步清除 detour
                if (this._detourSide !== 0) {
                    if (d > this.radius * 1.2 || progress > 0) {
                        this._detourSide = 0; this._detourTimer = 0;
                    }
                }
                this._stuckTimer = 0;
            }
            // 超时放弃当前绕行侧, 重新评估
            if (this._detourSide !== 0 && this._detourTimer > this.maxDetourTime) {
                this._detourSide = 0; this._detourTimer = 0; this._stuckTimer = 0;
            }
        }

        // ---- 代理之间互相避让 (简化圆形SDF) ----
        if (this.avoidAgents && SDFAgent._instances.length > 1) {
            const px = wp.x; const py = wp.y;
            const desiredRange = this.radius * this.agentRangeMultiplier;
            const maxChecks = this.agentMaxCheck;
            let checked = 0;
            for (const other of SDFAgent._instances) {
                if (other === this) continue;
                const op = other.node.worldPosition;
                let dx = px - op.x; let dy = py - op.y;
                const dist2 = dx*dx + dy*dy;
                const rSum = this.radius + other.radius;
                const range = rSum * this.agentRangeMultiplier;
                if (dist2 > range*range) continue; // too far
                const dist = Math.sqrt(dist2) || 1e-6;
                const pen = rSum - dist; // penetration if >0
                if (pen > 0) {
                    dx /= dist; dy /= dist; // normal from other -> this
                    // 推开 (与 SDF 推开一致, 并且只改变当前 vel)
                    vel.x += dx * (pen / rSum) * this.agentAvoidStrength * this.speed;
                    vel.y += dy * (pen / rSum) * this.agentAvoidStrength * this.speed;
                } else {
                    // 还没接触但接近, 做轻微提前修正
                    const future = (range - dist) / range; // 0~1
                    if (future > 0) {
                        dx /= dist; dy /= dist;
                        vel.x += dx * future * 0.2 * this.agentAvoidStrength * this.speed;
                        vel.y += dy * future * 0.2 * this.agentAvoidStrength * this.speed;
                    }
                }
                checked++; if (checked >= maxChecks) break;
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
