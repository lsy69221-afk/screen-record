"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const shared_types_1 = require("@screen-record/shared-types");
electron_1.contextBridge.exposeInMainWorld('api', {
    // 录制
    recordStart: (options) => electron_1.ipcRenderer.invoke(shared_types_1.IPC.RECORD_START, options),
    recordStop: () => electron_1.ipcRenderer.invoke(shared_types_1.IPC.RECORD_STOP),
    recordStatus: () => electron_1.ipcRenderer.invoke(shared_types_1.IPC.RECORD_STATUS),
    // 渲染
    renderStart: (job) => electron_1.ipcRenderer.invoke(shared_types_1.IPC.RENDER_START, job),
    onRenderProgress: (cb) => {
        electron_1.ipcRenderer.on(shared_types_1.IPC.RENDER_PROGRESS, (_e, progress) => cb(progress));
        return () => electron_1.ipcRenderer.removeAllListeners(shared_types_1.IPC.RENDER_PROGRESS);
    },
    onRenderDone: (cb) => {
        electron_1.ipcRenderer.once(shared_types_1.IPC.RENDER_DONE, (_e, result) => cb(result));
    },
    // Session
    sessionList: () => electron_1.ipcRenderer.invoke(shared_types_1.IPC.SESSION_LIST),
    sessionGet: (id) => electron_1.ipcRenderer.invoke(shared_types_1.IPC.SESSION_GET, id),
});
//# sourceMappingURL=index.js.map