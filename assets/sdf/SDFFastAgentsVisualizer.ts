import { _decorator, Component, Graphics, Color, Node, UITransform } from 'cc';
import { SDFAgentFast } from './SDFAgentFast';
const { ccclass, property } = _decorator;

/**
 * 批量绘制 SDFAgentFast（仅限调试）。
 * 原理：遍历所有快速代理，在一个 Graphics 中画点/小圆，避免成千上万节点。
 * 使用：放到场景一个空节点上，代理运行时可见；大量 (>5k) 时建议降低 refreshInterval。
 */
@ccclass('SDFFastAgentsVisualizer')
export class SDFFastAgentsVisualizer extends Component {
    @property({ tooltip:'是否启用绘制(全局调试关闭仍会隐藏)' }) enabledDraw = true;
    @property({ tooltip:'圆点半径(像素)' }) pointRadius = 3;
    @property({ tooltip:'刷新间隔(秒)。为0则每帧绘制' }) refreshInterval = 0.05;
    @property({ tooltip:'颜色' }) color: Color = new Color(0,255,0,255);
    @property({ tooltip:'是否绘制速度方向(成本更高)' }) drawVelocity = false;
    @property({ tooltip:'速度线长度系数' }) velocityLen = 12;

    private _gfx: Graphics | null = null;
    private _acc = 0;

    onEnable(){ this._ensureGfx(); }

    private _ensureGfx(){
        if (!this._gfx){
            let child = this.node.getChildByName('__FastAgentsViz');
            if(!child){ child = new Node('__FastAgentsViz'); this.node.addChild(child); }
            if(!child.getComponent(UITransform)) child.addComponent(UITransform);
            this._gfx = child.getComponent(Graphics) || child.addComponent(Graphics);
            child.layer = this.node.layer;
        }
    }

    update(dt: number){
        if (!this.enabledDraw){ if (this._gfx) this._gfx.clear(); return; }
        this._acc += dt;
        if (this.refreshInterval > 0 && this._acc < this.refreshInterval) return;
        this._acc = 0;
        this._ensureGfx();
        const g = this._gfx!; g.clear(); g.strokeColor = this.color; g.fillColor = this.color; g.lineWidth = 1;
        const r = this.pointRadius;
        const list = SDFAgentFast.getInstances();
        for (let i=0;i<list.length;i++){
            const a = list[i];
            const wp = a.node.worldPosition;
            g.circle(wp.x - this.node.worldPosition.x, wp.y - this.node.worldPosition.y, r);
            if (this.drawVelocity){
                g.moveTo(wp.x - this.node.worldPosition.x, wp.y - this.node.worldPosition.y);
                g.lineTo(wp.x - this.node.worldPosition.x + a.vx * this.velocityLen, wp.y - this.node.worldPosition.y + a.vy * this.velocityLen);
            }
        }
        if (this.drawVelocity) g.stroke();
        g.fill();
    }
}
