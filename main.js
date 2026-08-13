const { app, BrowserWindow } = require('electron');
const serve = require('electron-serve');
const path = require('path');

// CORREÇÃO CIRÚRGICA: 
// Verifica se a função está dentro de 'default' (módulos novos) ou na raiz (módulos antigos)
const serveApp = serve.default || serve;

// Configura o servidor interno para carregar a pasta 'out'
const appServe = app.isPackaged ? serveApp({ directory: 'out' }) : null;

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
    },
    // Oculta o menu padrão do Windows (Arquivo, Editar, etc)
    autoHideMenuBar: true, 
  });

  if (app.isPackaged) {
    // Se for o .exe em produção, carrega do servidor interno
    appServe(win).then(() => {
      win.loadURL('app://-');
    });
  } else {
    // Se for desenvolvimento, carrega do localhost
    win.loadURL('http://localhost:3000');
  }
};

app.on('ready', () => {
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});