import { _decorator, Component, input, Input, EventKeyboard, KeyCode } from 'cc';
const { ccclass, property, executeInEditMode } = _decorator;

/** Global debug toggle manager for SDF visualization (press F9 to toggle). */
@ccclass('SDFDebugGlobal')
@executeInEditMode(true)
export class SDFDebugGlobal extends Component {
    /** Static flag consumed by SDF components. */
    static globalEnabled = true;

    @property({ tooltip: '全局调试可视化开关(代码引用静态变量)。' })
    set enabledFlag(v: boolean) { SDFDebugGlobal.globalEnabled = v; }
    get enabledFlag() { return SDFDebugGlobal.globalEnabled; }

    @property({ tooltip: '允许使用 F9 快捷键切换全局调试显示。' })
    hotkeyEnable = true;

    onEnable() {
        input.on(Input.EventType.KEY_DOWN, this._onKey, this);
    }
    onDisable() {
        input.off(Input.EventType.KEY_DOWN, this._onKey, this);
    }
    private _onKey(e: EventKeyboard) {
        if (!this.hotkeyEnable) return;
        if (e.keyCode === KeyCode.F9) {
            SDFDebugGlobal.globalEnabled = !SDFDebugGlobal.globalEnabled;
            // eslint-disable-next-line no-console
            console.log('[SDFDebugGlobal] toggle =>', SDFDebugGlobal.globalEnabled);
        }
    }
}
