'use strict';
// Depois de montar o gEdition.exe, cria ao lado um executável por programa.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MODULES } = require('../electron/launch.cjs');

module.exports = async ({ appOutDir, electronPlatformName, packager }) => {
  if (electronPlatformName !== 'win32') return;
  // O compilador de C# já vem no Windows
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe');
  if (!fs.existsSync(csc)) throw new Error(`Compilador não encontrado: ${csc}. Gere o instalador num Windows com .NET Framework 4.`);
  const source = fs.readFileSync(path.join(__dirname, 'launcher/Launcher.cs'), 'utf8');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gedition-launcher-'));
  try {
    for (const [id, { name }] of Object.entries(MODULES)) {
      const file = path.join(temp, `${id}.cs`);
      const text = source.replaceAll('@NAME@', name).replaceAll('@MODULE@', id).replaceAll('@VERSION@', packager.appInfo.version);
      fs.writeFileSync(file, `\uFEFF${text}`);
      execFileSync(csc, [
        '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+',
        '/reference:System.Windows.Forms.dll',
        `/win32icon:${path.join(__dirname, 'icons', `${id}.ico`)}`,
        `/out:${path.join(appOutDir, `${name}.exe`)}`,
        file,
      ], { stdio: ['ignore', 'pipe', 'inherit'] });
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
};
