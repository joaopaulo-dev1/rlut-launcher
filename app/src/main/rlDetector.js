'use strict';
const fs = require('fs');
const path = require('path');

const EPIC_MANIFESTS_DIR = path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
const EPIC_LAUNCHER_CANDIDATES = [
  'C:\\Program Files\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe',
  'C:\\Program Files (x86)\\Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe',
];
const STEAM_DEFAULT_ROOTS = [
  'C:\\Program Files (x86)\\Steam',
  'C:\\Program Files\\Steam',
];

const CRITICAL_LOCAL_OR_SYSTEM_DLLS = [
  'MSVCP140.dll',
  'VCRUNTIME140.dll',
  'VCRUNTIME140_1.dll',
  'ucrtbase.dll',
  'd3d11.dll',
  'dxgi.dll',
  'XINPUT1_3.dll',
  'XAudio2_9Redist.dll',
];

function fileExists(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function dirExists(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function inspectPeHeader(exePath) {
  const fd = fs.openSync(exePath, 'r');
  try {
    const dos = Buffer.alloc(64);
    if (fs.readSync(fd, dos, 0, 64, 0) < 64) return { valid: false, reason: 'Arquivo truncado (< 64 bytes)' };
    if (dos[0] !== 0x4d || dos[1] !== 0x5a) return { valid: false, reason: 'Assinatura MZ ausente' };
    const peOff = dos.readUInt32LE(0x3c);
    const pe = Buffer.alloc(26);
    if (fs.readSync(fd, pe, 0, 26, peOff) < 26) return { valid: false, reason: 'Cabeçalho PE truncado' };
    if (pe.toString('ascii', 0, 4) !== 'PE\0\0') return { valid: false, reason: 'Assinatura PE inválida' };
    const machine = pe.readUInt16LE(4);
    const optMagic = pe.readUInt16LE(24);
    const archMap = { 0x8664: 'x64', 0x014c: 'x86', 0xaa64: 'ARM64' };
    return {
      valid: true,
      architecture: archMap[machine] || `0x${machine.toString(16)}`,
      is64Bit: optMagic === 0x20b,
    };
  } finally {
    fs.closeSync(fd);
  }
}

function detectEpicManifest() {
  if (!dirExists(EPIC_MANIFESTS_DIR)) return null;
  let files = [];
  try {
    files = fs.readdirSync(EPIC_MANIFESTS_DIR).filter(f => f.endsWith('.item'));
  } catch {
    return null;
  }

  for (const f of files) {
    try {
      const full = path.join(EPIC_MANIFESTS_DIR, f);
      const data = JSON.parse(fs.readFileSync(full, 'utf8'));
      const isRL =
        data.AppName === 'Sugar' ||
        (typeof data.DisplayName === 'string' && /rocket\s*league/i.test(data.DisplayName));
      if (!isRL || !data.InstallLocation) continue;

      const installDir = path.normalize(data.InstallLocation);
      const exePath = path.join(installDir, 'Binaries', 'Win64', 'RocketLeague.exe');
      const launcherExePath = data.LaunchExecutable
        ? path.join(installDir, data.LaunchExecutable.replace(/\//g, path.sep))
        : path.join(installDir, 'Binaries', 'Win64', 'Launcher.exe');
      const eacExePath = path.join(installDir, 'Binaries', 'Win64', 'RocketLeague_EAC.exe');

      const appIdParts = [data.CatalogNamespace, data.CatalogItemId, data.AppName].filter(Boolean);
      const epicUri = appIdParts.length === 3
        ? `com.epicgames.launcher://apps/${encodeURIComponent(appIdParts.join(':'))}?action=launch&silent=true`
        : `com.epicgames.launcher://apps/${encodeURIComponent(data.AppName || 'Sugar')}?action=launch&silent=true`;

      return {
        source: 'epic',
        displayName: data.DisplayName || 'Rocket League',
        installDir,
        binDir: path.join(installDir, 'Binaries', 'Win64'),
        exePath,
        launcherExePath: fileExists(launcherExePath) ? launcherExePath : null,
        hasEac: fileExists(eacExePath),
        appName: data.AppName || 'Sugar',
        version: data.AppVersionString || data.CompleteVersion || '',
        epicUri,
        epicLauncherPath: EPIC_LAUNCHER_CANDIDATES.find(fileExists) || null,
        manifestPath: full,
        incompleteInstall: Boolean(data.bIsIncompleteInstall),
      };
    } catch {
      // skip unreadable/corrupt unrelated manifest
    }
  }
  return null;
}

function detectSteamInstallation() {
  const libs = new Set();
  for (const root of STEAM_DEFAULT_ROOTS) {
    if (!dirExists(root)) continue;
    libs.add(root);
    const vdfPath = path.join(root, 'steamapps', 'libraryfolders.vdf');
    if (fileExists(vdfPath)) {
      try {
        const text = fs.readFileSync(vdfPath, 'utf8');
        for (const m of text.matchAll(/"path"\s+"([^"]+)"/gi)) {
          libs.add(m[1].replace(/\\\\/g, '\\'));
        }
      } catch {
        // ignore vdf parse errors
      }
    }
  }

  for (const lib of libs) {
    const installDir = path.join(lib, 'steamapps', 'common', 'rocketleague');
    const exePath = path.join(installDir, 'Binaries', 'Win64', 'RocketLeague.exe');
    if (fileExists(exePath)) {
      return {
        source: 'steam',
        displayName: 'Rocket League (Steam)',
        installDir,
        binDir: path.join(installDir, 'Binaries', 'Win64'),
        exePath,
        launcherExePath: fileExists(path.join(installDir, 'Binaries', 'Win64', 'Launcher.exe'))
          ? path.join(installDir, 'Binaries', 'Win64', 'Launcher.exe')
          : null,
        hasEac: fileExists(path.join(installDir, 'Binaries', 'Win64', 'RocketLeague_EAC.exe')),
        steamUri: 'steam://rungameid/252950',
        version: '',
      };
    }
  }
  return null;
}

function detectFallbackPaths() {
  const drives = ['C:', 'D:', 'E:', 'F:', 'G:'];
  const rels = [
    'Program Files\\Epic Games\\rocketleague',
    'Program Files (x86)\\Epic Games\\rocketleague',
    'Epic Games\\rocketleague',
    'Games\\rocketleague',
    'Games\\Epic Games\\rocketleague',
  ];
  for (const dr of drives) {
    for (const rel of rels) {
      const installDir = path.join(dr + '\\', rel);
      const exePath = path.join(installDir, 'Binaries', 'Win64', 'RocketLeague.exe');
      if (fileExists(exePath)) {
        return {
          source: 'detected_folder',
          displayName: 'Rocket League',
          installDir,
          binDir: path.join(installDir, 'Binaries', 'Win64'),
          exePath,
          launcherExePath: fileExists(path.join(installDir, 'Binaries', 'Win64', 'Launcher.exe'))
            ? path.join(installDir, 'Binaries', 'Win64', 'Launcher.exe')
            : null,
          hasEac: fileExists(path.join(installDir, 'Binaries', 'Win64', 'RocketLeague_EAC.exe')),
          epicLauncherPath: EPIC_LAUNCHER_CANDIDATES.find(fileExists) || null,
          version: '',
        };
      }
    }
  }
  return null;
}

function resolveInstallation(rlConfig = {}) {
  const custom = (rlConfig.customExecutablePath || '').trim();
  const autoEpic = detectEpicManifest();
  const autoSteam = detectSteamInstallation();

  if (custom) {
    const norm = path.normalize(custom);
    const isExe = /\.exe$/i.test(norm);
    const exePath = isExe ? norm : path.join(norm, 'Binaries', 'Win64', 'RocketLeague.exe');
    const binDir = path.dirname(exePath);
    const installDir = isExe
      ? (path.basename(binDir).toLowerCase() === 'win64' ? path.resolve(binDir, '..', '..') : binDir)
      : norm;
    const matchesEpic = autoEpic && path.normalize(autoEpic.exePath).toLowerCase() === path.normalize(exePath).toLowerCase();
    const matchesSteam = autoSteam && path.normalize(autoSteam.exePath).toLowerCase() === path.normalize(exePath).toLowerCase();

    return {
      source: matchesEpic ? 'epic' : matchesSteam ? 'steam' : 'custom',
      isCustomPath: true,
      displayName: matchesEpic ? autoEpic.displayName : matchesSteam ? autoSteam.displayName : 'Rocket League (Caminho manual)',
      installDir,
      binDir,
      exePath,
      launcherExePath: fileExists(path.join(binDir, 'Launcher.exe')) ? path.join(binDir, 'Launcher.exe') : null,
      hasEac: fileExists(path.join(binDir, 'RocketLeague_EAC.exe')),
      epicUri: matchesEpic ? autoEpic.epicUri : null,
      epicLauncherPath: matchesEpic ? autoEpic.epicLauncherPath : (EPIC_LAUNCHER_CANDIDATES.find(fileExists) || null),
      steamUri: matchesSteam ? autoSteam.steamUri : null,
      version: matchesEpic ? autoEpic.version : '',
      incompleteInstall: matchesEpic ? autoEpic.incompleteInstall : false,
    };
  }

  return autoEpic || autoSteam || detectFallbackPaths() || null;
}

function validateInstallation(rlConfig = {}) {
  const installation = resolveInstallation(rlConfig);
  const errors = [];
  const warnings = [];
  const checks = {
    installDirExists: false,
    executableExists: false,
    executableReadable: false,
    peHeaderValid: false,
    architecture: null,
    gameFoldersValid: false,
    missingDependencies: [],
    epicLauncherAvailable: false,
    effectiveMethod: null,
  };

  if (!installation) {
    errors.push({
      code: 'EXECUTABLE_NOT_FOUND',
      message: 'Rocket League não foi encontrado automaticamente neste computador.',
      detail: 'Nenhuma instalação foi localizada nos manifestos da Epic Games, bibliotecas Steam ou pastas padrão.',
      suggestion: 'Abra Opções › Rocket League e selecione manualmente o arquivo RocketLeague.exe.',
    });
    return { ok: false, installation: null, errors, warnings, checks };
  }

  // 1. Diretório de instalação
  checks.installDirExists = dirExists(installation.installDir);
  if (!checks.installDirExists) {
    errors.push({
      code: 'INVALID_INSTALL_PATH',
      message: 'O diretório de instalação do Rocket League é inválido ou não existe.',
      detail: `Caminho verificado: ${installation.installDir}`,
      suggestion: 'Verifique se o jogo foi movido ou desinstalado e atualize o caminho em Opções › Rocket League.',
    });
  }

  // 2. Existência do executável
  checks.executableExists = fileExists(installation.exePath);
  if (!checks.executableExists) {
    errors.push({
      code: 'EXECUTABLE_NOT_FOUND',
      message: 'Executável RocketLeague.exe não encontrado no caminho configurado.',
      detail: `Esperado em: ${installation.exePath}`,
      suggestion: 'Selecione o arquivo RocketLeague.exe correto em Opções › Rocket League ou verifique a integridade do jogo.',
    });
  }

  // 3. Permissão de leitura e validação PE
  if (checks.executableExists) {
    try {
      fs.accessSync(installation.exePath, fs.constants.R_OK);
      checks.executableReadable = true;
    } catch (err) {
      errors.push({
        code: 'PERMISSION_DENIED',
        message: 'Sem permissão para acessar o executável do Rocket League.',
        detail: `${installation.exePath} (${err.code || err.message})`,
        suggestion: 'Verifique as permissões da pasta do jogo ou execute com uma conta autorizada.',
      });
    }

    if (checks.executableReadable) {
      try {
        const pe = inspectPeHeader(installation.exePath);
        checks.peHeaderValid = pe.valid;
        checks.architecture = pe.architecture || null;
        if (!pe.valid) {
          errors.push({
            code: 'INVALID_INSTALL_PATH',
            message: 'O arquivo selecionado não é um executável Windows (PE) válido.',
            detail: `${installation.exePath}: ${pe.reason}`,
            suggestion: 'Selecione o executável RocketLeague.exe original na pasta Binaries\\Win64.',
          });
        } else if (!pe.is64Bit) {
          warnings.push(`Executável detectado como ${pe.architecture} (esperado x64).`);
        }
      } catch (err) {
        errors.push({
          code: 'PERMISSION_DENIED',
          message: 'Não foi possível ler o cabeçalho do executável do Rocket League.',
          detail: err.message,
          suggestion: 'Verifique se o antivírus ou permissões do Windows estão bloqueando o arquivo.',
        });
      }
    }
  }

  // 4. Estrutura básica do jogo (TAGame / Engine)
  const hasTAGame = dirExists(path.join(installation.installDir, 'TAGame'));
  const hasEngine = dirExists(path.join(installation.installDir, 'Engine'));
  checks.gameFoldersValid = hasTAGame && hasEngine;
  if (checks.installDirExists && !checks.gameFoldersValid) {
    warnings.push('Estrutura padrão (TAGame/Engine) não localizada no diretório pai; verifique se o caminho está completo.');
  }
  if (installation.incompleteInstall) {
    warnings.push('O manifesto da Epic Games indica instalação incompleta ou atualização pendente.');
  }

  // 5. Dependências críticas (DLLs na pasta Win64 ou System32)
  if (checks.executableExists) {
    const sys32 = path.join(process.env.WINDIR || 'C:\\Windows', 'System32');
    const missing = [];
    for (const dll of CRITICAL_LOCAL_OR_SYSTEM_DLLS) {
      const inBin = fileExists(path.join(installation.binDir, dll));
      const inSys = fileExists(path.join(sys32, dll));
      if (!inBin && !inSys) missing.push(dll);
    }
    if (installation.source === 'epic' && !fileExists(path.join(installation.binDir, 'EOSSDK-Win64-Shipping.dll'))) {
      missing.push('EOSSDK-Win64-Shipping.dll');
    }
    checks.missingDependencies = missing;
    if (missing.length > 0) {
      errors.push({
        code: 'MISSING_DEPENDENCY',
        message: `Dependências críticas do Rocket League estão ausentes (${missing.join(', ')}).`,
        detail: `DLLs não encontradas em ${installation.binDir} nem em ${sys32}: ${missing.join(', ')}`,
        suggestion: 'Verifique os arquivos do jogo na Epic/Steam e reinstale o Visual C++ Redistributable x64 / DirectX.',
      });
    }
  }

  // 6. Método efetivo e dependência de launcher externo (Launcher oficial / Epic / Steam)
  const requestedMethod = rlConfig.launchMethod || 'auto';
  checks.epicLauncherAvailable = Boolean(installation.epicLauncherPath && fileExists(installation.epicLauncherPath));
  checks.officialLauncherAvailable = Boolean(installation.launcherExePath && fileExists(installation.launcherExePath));

  if (requestedMethod === 'official_launcher') {
    checks.effectiveMethod = 'official_launcher';
    if (!checks.officialLauncherAvailable) {
      errors.push({
        code: 'MISSING_DEPENDENCY',
        message: 'Inicializador oficial (Binaries\\Win64\\Launcher.exe) não encontrado nesta instalação.',
        detail: `Esperado em: ${path.join(installation.binDir, 'Launcher.exe')}`,
        suggestion: 'Altere o método de inicialização para Automático ou Executável direto em Opções › Rocket League.',
      });
    }
  } else if (requestedMethod === 'epic_uri') {
    checks.effectiveMethod = 'epic_uri';
    if (!installation.epicUri) {
      errors.push({
        code: 'MISSING_DEPENDENCY',
        message: 'Integração via Epic Games indisponível para o caminho atual.',
        detail: 'Nenhum manifesto da Epic Games corresponde a esta instalação do Rocket League.',
        suggestion: 'Altere o método de inicialização para Automático ou Executável direto em Opções › Rocket League.',
      });
    } else if (!checks.epicLauncherAvailable) {
      errors.push({
        code: 'MISSING_DEPENDENCY',
        message: 'Epic Games Launcher não foi encontrado para iniciar o jogo autenticado.',
        detail: 'EpicGamesLauncher.exe ausente nos caminhos padrão.',
        suggestion: 'Instale/repare o Epic Games Launcher ou altere o método para Automático.',
      });
    }
  } else if (requestedMethod === 'steam_uri') {
    checks.effectiveMethod = 'steam_uri';
    if (!installation.steamUri) {
      errors.push({
        code: 'MISSING_DEPENDENCY',
        message: 'Instalação Steam do Rocket League não detectada.',
        detail: 'Não há instalação Steam vinculada.',
        suggestion: 'Altere o método de inicialização para Automático em Opções › Rocket League.',
      });
    }
  } else if (requestedMethod === 'direct_exe') {
    checks.effectiveMethod = 'direct_exe';
    if (installation.source === 'epic' && installation.hasEac) {
      warnings.push('No modo Executável direto, o jogo inicia fora do wrapper Launcher.exe / EAC. Para compatibilidade completa, use Automático.');
    }
  } else {
    // auto: prioriza Launcher.exe oficial da instalação (aciona EAC + RocketLeague.exe sem depender do Epic Portal estar aberto)
    if (checks.officialLauncherAvailable) {
      checks.effectiveMethod = 'official_launcher';
    } else if (installation.source === 'steam' && installation.steamUri) {
      checks.effectiveMethod = 'steam_uri';
    } else if (installation.source === 'epic' && installation.epicUri && checks.epicLauncherAvailable) {
      checks.effectiveMethod = 'epic_uri';
    } else {
      checks.effectiveMethod = 'direct_exe';
    }
  }

  return {
    ok: errors.length === 0,
    installation,
    errors,
    warnings,
    checks,
  };
}

module.exports = {
  resolveInstallation,
  validateInstallation,
  inspectPeHeader,
};
