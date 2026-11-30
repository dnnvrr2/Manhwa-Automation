const { app, BrowserWindow } = require('electron');
const { writeFileSync, readFileSync } = require('node:fs');
const path = require('node:path');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 256, height: 256, webPreferences: { sandbox: true, offscreen: true, backgroundThrottling: false } });
  const logo = readFileSync(path.join(__dirname, '../assets/icons/studio-logo-panels.svg'), 'utf8');
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:#191a1c">${logo}</body>`));
  await new Promise(resolve => setTimeout(resolve, 300));
  writeFileSync(path.join(__dirname, '../assets/icons/studio-logo-panels.png'), (await win.webContents.capturePage()).toPNG());
  app.exit();
}).catch(error => { console.error(error); app.exit(1); });
