import { _decorator, Component, Vec2, Color, Graphics, Node } from 'cc';
import { SDFFieldBaker } from './SDFFieldBaker';
import { SDFDebugGlobal } from './SDFDebugGlobal';
const { ccclass, property } = _decorator;

/** Lightweight high-performance agent (no per-frame allocations) for large-scale benchmarks. */
@ccclass('SDFAgentFast')
export class SDFAgentFast extends Component {
    @property(SDFFieldBaker) field: SDFFieldBaker | null = null;
    @property speed = 3;
    @property radius = 0.3;
    @property({ tooltip:'基础方向(无目标时)' }) dirX = 1;
    @property dirY = 0;
    @property({ tooltip:'滑动沿边保留切线，不强行对齐法线' }) avoidancePush = 0.6;
    @property({ tooltip:'速度平滑 0~0.9' }) smoothing = 0.1;
    @property({ tooltip:'显示调试(单个大量实例请关闭)' }) showDebug = false;
    @property debugColor: Color = new Color(255,255,0,255);

    @property({ tooltip:'是否启用代理之间互相避让'} ) avoidAgents = false;
    @property({ tooltip:'互相避让强度(0-2)'} ) agentAvoidStrength = 0.8;
    @property({ tooltip:'最多检查其它代理数量(性能限制)'} ) agentMaxCheck = 16;
    @property({ tooltip:'避让范围倍数, >1 提前转向'} ) agentRangeMultiplier = 1.1;

    vx = 0; vy = 0; // normalized velocity
    targetX: number | null = null;
    targetY: number | null = null;
    private _gfx: Graphics | null = null;
    private _tmpGrad = new Vec2();
    private static _instances: SDFAgentFast[] = [];

    /** 获取所有激活的快速代理实例(只读). */
    public static getInstances(): readonly SDFAgentFast[] { return SDFAgentFast._instances; }

    onEnable() { if (this.showDebug) this._ensureGfx(); if (this.vx === 0 && this.vy === 0){ const len = Math.hypot(this.dirX,this.dirY)||1; this.vx=this.dirX/len; this.vy=this.dirY/len; } SDFAgentFast._instances.push(this); }
    onDisable() { const arr = SDFAgentFast._instances; const i=arr.indexOf(this); if(i>=0) arr.splice(i,1); }

    private _ensureGfx(){ if(!this._gfx){ let c = this.node.getChildByName('__Dbg'); if(!c){ c = new Node('__Dbg'); this.node.addChild(c);} this._gfx = c.getComponent(Graphics)||c.addComponent(Graphics);} }

    step(dt: number){
        const f = this.field; if (!f) return;
        // desired direction
        let dx:number, dy:number;
        if (this.targetX!=null && this.targetY!=null){ dx = this.targetX - this.node.worldPosition.x; dy = this.targetY - this.node.worldPosition.y; }
        else { dx = this.dirX; dy = this.dirY; }
        let dl = Math.hypot(dx,dy); if (dl < 1e-6) { dx = this.vx; dy = this.vy; dl = 1; }
        dx/=dl; dy/=dl;
        // base velocity (normalized)
        let vx = dx, vy = dy;
        // Collision avoidance at current position
        const px = this.node.worldPosition.x;
        const py = this.node.worldPosition.y;
        const dist = f.sampleXY(px, py);
        if (dist < this.radius){
            const g = f.gradientXY(px, py, 0.1, this._tmpGrad); // outward normal
            const inward = vx * g.x + vy * g.y; // negative means pointing into obstacle
            if (inward < 0){ // remove inward comp for sliding
                vx -= g.x * inward; vy -= g.y * inward;
            }
            const pen = this.radius - dist;
            if (pen > 0){ vx += g.x * (pen/this.radius) * this.avoidancePush; vy += g.y * (pen/this.radius) * this.avoidancePush; }
        }

        // Agent-agent avoidance (circle separation)
        if (this.avoidAgents && SDFAgentFast._instances.length > 1){
            const maxChecks = this.agentMaxCheck;
            const rangeMul = this.agentRangeMultiplier;
            let checked = 0;
            for (const other of SDFAgentFast._instances){
                if (other === this) continue;
                const op = other.node.worldPosition; const dx0 = px - op.x; const dy0 = py - op.y; const dist2 = dx0*dx0 + dy0*dy0;
                const rSum = this.radius + other.radius; const range = rSum * rangeMul;
                if (dist2 > range*range) continue;
                const disto = Math.sqrt(dist2) || 1e-6; let nx = dx0 / disto; let ny = dy0 / disto;
                const pen = rSum - disto;
                if (pen > 0){
                    vx += nx * (pen / rSum) * this.agentAvoidStrength;
                    vy += ny * (pen / rSum) * this.agentAvoidStrength;
                } else {
                    const future = (range - disto) / range; if (future > 0){ vx += nx * future * 0.15 * this.agentAvoidStrength; vy += ny * future * 0.15 * this.agentAvoidStrength; }
                }
                checked++; if (checked >= maxChecks) break;
            }
        }
        const len = Math.hypot(vx,vy); if (len>1e-6){ vx/=len; vy/=len; }
        // smoothing
        if (this.smoothing>0){ vx = this.vx + (vx - this.vx)*(1 - this.smoothing); vy = this.vy + (vy - this.vy)*(1 - this.smoothing); const l2=Math.hypot(vx,vy); if(l2>1e-6){ vx/=l2; vy/=l2; } }
        this.vx = vx; this.vy = vy;
        this.node.setWorldPosition(px + vx * this.speed * dt, py + vy * this.speed * dt, this.node.worldPosition.z);
        if (this.showDebug && SDFDebugGlobal.globalEnabled){ this._draw(); }
    }

    private _draw(){ this._ensureGfx(); if(!this._gfx) return; const g=this._gfx; g.clear(); g.strokeColor=this.debugColor; g.lineWidth=1; const r=this.radius; for(let i=0;i<=16;i++){ const t=i/16*Math.PI*2; const x=Math.cos(t)*r; const y=Math.sin(t)*r; if(i===0) g.moveTo(x,y); else g.lineTo(x,y);} g.stroke(); g.moveTo(0,0); g.lineTo(this.vx*r,this.vy*r); g.stroke(); }
}
