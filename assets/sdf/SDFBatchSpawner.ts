import { _decorator, Component, Prefab, instantiate, Node, Color, Label, Vec3 } from 'cc';
import { SDFAgentFast } from './SDFAgentFast';
import { SDFFieldBaker } from './SDFFieldBaker';
const { ccclass, property } = _decorator;

@ccclass('SDFBatchSpawner')
export class SDFBatchSpawner extends Component {
    @property(SDFFieldBaker) field: SDFFieldBaker | null = null;
    @property({ tooltip:'使用自定义预制，如果为空则创建空节点挂脚本' }) agentPrefab: Prefab | null = null;
    @property({ tooltip:'生成数量' }) count = 10000;
    @property spawnWidth = 10;
    @property spawnHeight = 10;
    @property seed = 1;
    @property({ tooltip:'随机初始方向' }) randomDir = true;
    @property({ tooltip:'禁用调试渲染' }) forceDisableDebug = true;
    @property({ tooltip:'在 start 自动生成' }) autoSpawn = true;
    @property({ tooltip:'统计日志间隔(秒)' }) logInterval = 2;
    @property({ tooltip:'是否运行压测(关闭则普通运行)' }) benchmark = true;
    @property({ tooltip:'限制最大统计帧(0=无限)' }) maxLogFrames = 0;

    private _agents: SDFAgentFast[] = [];
    private _timeAcc = 0; private _frameCounter = 0; private _accUpdateMS = 0; private _lastLog = 0;
    private _rnd = 1;

    onLoad(){ this._rnd = this.seed || 1; }
    start(){ if (this.autoSpawn) this.spawn(); }

    private _rand(){ // xorshift32 simple
        let x = this._rnd | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this._rnd = x; return (x >>> 0)/4294967296; }

    spawn(){
        if (!this.field) { console.warn('[SDFBatchSpawner] field missing'); return; }
        this._agents.length = 0;
        for (let i=0;i<this.count;i++) {
            let node: Node;
            if (this.agentPrefab) node = instantiate(this.agentPrefab);
            else { node = new Node('agent_'+i); }
            this.node.addChild(node);
            const a = node.getComponent(SDFAgentFast) || node.addComponent(SDFAgentFast);
            a.field = this.field;
            if (this.forceDisableDebug) a.showDebug = false;
            const rx = (this._rand()-0.5) * this.spawnWidth;
            const ry = (this._rand()-0.5) * this.spawnHeight;
            node.setWorldPosition(this.node.worldPosition.x + rx, this.node.worldPosition.y + ry, this.node.worldPosition.z);
            if (this.randomDir){
                const ang = this._rand()*Math.PI*2; a.vx = Math.cos(ang); a.vy = Math.sin(ang); a.dirX = a.vx; a.dirY = a.vy;
            }
            this._agents.push(a);
        }
        console.log(`[SDFBatchSpawner] Spawned ${this._agents.length} agents.`);
    }

    update(dt: number){
        if (!this._agents.length) return;
        const t0 = performance.now();
        // Manual stepping avoids per-component update overhead aggregation in Cocos
        for (let i=0;i<this._agents.length;i++) this._agents[i].step(dt);
        const elapsed = performance.now() - t0;
        this._frameCounter++; this._accUpdateMS += elapsed; this._timeAcc += dt;
        if (this._timeAcc - this._lastLog >= this.logInterval){
            const avg = this._accUpdateMS / this._frameCounter;
            const perAgent = avg / (this._agents.length || 1);
            console.log(`[SDFBatchSpawner] frames=${this._frameCounter} avgFrameUpdate=${avg.toFixed(3)}ms perAgent=${(perAgent*1000).toFixed(3)}us agents=${this._agents.length}`);
            this._lastLog = this._timeAcc;
            if (this.maxLogFrames>0 && this._frameCounter>=this.maxLogFrames) {
                console.log('[SDFBatchSpawner] reached maxLogFrames, stopping benchmark logs.');
                this.enabled = !this.benchmark; // disable if pure benchmark run
            }
        }
    }
}
