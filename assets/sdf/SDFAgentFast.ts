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

    vx = 0; vy = 0; // normalized velocity
    targetX: number | null = null;
    targetY: number | null = null;
    private _gfx: Graphics | null = null;
    private _tmpGrad = new Vec2();

    onEnable() { if (this.showDebug) this._ensureGfx(); if (this.vx === 0 && this.vy === 0){ const len = Math.hypot(this.dirX,this.dirY)||1; this.vx=this.dirX/len; this.vy=this.dirY/len; } }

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
        const len = Math.hypot(vx,vy); if (len>1e-6){ vx/=len; vy/=len; }
        // smoothing
        if (this.smoothing>0){ vx = this.vx + (vx - this.vx)*(1 - this.smoothing); vy = this.vy + (vy - this.vy)*(1 - this.smoothing); const l2=Math.hypot(vx,vy); if(l2>1e-6){ vx/=l2; vy/=l2; } }
        this.vx = vx; this.vy = vy;
        this.node.setWorldPosition(px + vx * this.speed * dt, py + vy * this.speed * dt, this.node.worldPosition.z);
        if (this.showDebug && SDFDebugGlobal.globalEnabled){ this._draw(); }
    }

    private _draw(){ this._ensureGfx(); if(!this._gfx) return; const g=this._gfx; g.clear(); g.strokeColor=this.debugColor; g.lineWidth=1; const r=this.radius; for(let i=0;i<=16;i++){ const t=i/16*Math.PI*2; const x=Math.cos(t)*r; const y=Math.sin(t)*r; if(i===0) g.moveTo(x,y); else g.lineTo(x,y);} g.stroke(); g.moveTo(0,0); g.lineTo(this.vx*r,this.vy*r); g.stroke(); }
}
