// Pretend AndroidBridge for the simulator: every call goes to the simulator's main process.
const { ipcRenderer } = require('electron');
const names = ['readFile', 'writeFile', 'exists', 'deleteFile', 'listMedia', 'readMedia', 'writeMedia', 'setKey', 'secretGet', 'secretPut',
  'httpResult', 'oauthListen', 'oauthResult', 'openUrl', 'setBarColor', 'appVersion', 'ready', 'print', 'setReminders', 'testNotification', 'shareText', 'copyText', 'saveFileAs',
  'voiceAvailable', 'voiceListen', 'voiceStop', 'voiceSpeak', 'voiceQuiet', 'calmOn', 'calmOff'];
const bridge = {};
for (const n of names) bridge[n] = (...args) => { const r = ipcRenderer.sendSync('bridge', n, args); if (r.err) throw new Error(r.err); return r.v; };
bridge.http = (id, method, url, headers, body) => ipcRenderer.send('bridge-http', id, method, url, headers, body);
window.AndroidBridge = bridge;
