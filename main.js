const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 900,
    height: 600,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.setMenu(null);

  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('select-input-paths', async () => {
  const win = BrowserWindow.getFocusedWindow();
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Seleccionar imágenes',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Imágenes', extensions: ['jpg', 'jpeg', 'png', 'webp'] },
    ],
  });

  return canceled ? null : filePaths;
});

ipcMain.handle('select-input-folder', async () => {
  const win = BrowserWindow.getFocusedWindow();
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Seleccionar carpeta de imágenes',
    properties: ['openDirectory'],
  });

  return canceled ? null : filePaths[0] || null;
});

ipcMain.handle('select-output-folder', async () => {
  const win = BrowserWindow.getFocusedWindow();
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Seleccionar carpeta de salida',
    properties: ['openDirectory', 'createDirectory'],
  });

  return canceled ? null : filePaths[0] || null;
});

ipcMain.handle('open-path', async (_event, target) => {
  if (!target) return;
  await shell.openPath(target);
});

const fs = require('fs').promises;
const sharp = require('sharp');

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

async function collectImageFiles(paths, root = null) {
  const results = [];

  for (const entry of paths) {
    try {
      const stats = await fs.stat(entry);

      if (stats.isDirectory()) {
        const children = await fs.readdir(entry);
        const childPaths = children.map((name) => path.join(entry, name));
        const nested = await collectImageFiles(childPaths, root || entry);
        results.push(...nested);
        continue;
      }

      if (stats.isFile()) {
        const ext = path.extname(entry).toLowerCase();
        if (!IMAGE_EXTENSIONS.has(ext)) continue;

        const actualRoot = root || path.dirname(entry);
        const relativePath = path.relative(actualRoot, entry);

        results.push({
          inputPath: entry,
          relativePath,
          root: actualRoot,
        });
      }
    } catch (err) {
      // Ignore paths that cannot be read (permissions, broken symlinks, etc.)
      console.warn(`Skipping path \"${entry}\": ${err.message}`);
    }
  }

  return results;
}

function getOutputPath({ inputPath, relativePath }, format, outputDir) {
  if (!outputDir) {
    const directory = path.dirname(inputPath);
    const basename = path.basename(inputPath, path.extname(inputPath));
    return path.join(directory, `${basename}.${format}`);
  }

  const targetRelative = relativePath || path.basename(inputPath);
  const baseName = path.basename(targetRelative, path.extname(targetRelative));
  const relativeDir = path.dirname(targetRelative);
  const outDir = path.join(outputDir, relativeDir);
  return path.join(outDir, `${baseName}.${format}`);
}

async function convertImages(
  { paths, format = 'webp', quality = 80, outputDir = null },
  sender
) {
  const fileList = await collectImageFiles(paths);
  const total = fileList.length;

  if (!total) {
    sender.send('conversion-progress', {
      message: 'No se encontraron imágenes para convertir.',
      progress: 0,
      processed: 0,
      total: 0,
    });

    return { success: false, error: 'No se encontraron imágenes.' };
  }

  const errors = [];
  let processed = 0;

  for (const fileInfo of fileList) {
    processed += 1;
    const outputPath = getOutputPath(fileInfo, format, outputDir);

    let errorMessage = null;
    try {
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      await sharp(fileInfo.inputPath).toFormat(format, { quality }).toFile(outputPath);

    } catch (err) {
      errorMessage = err.message;
      errors.push({ file: fileInfo.inputPath, message: err.message });
    }

    const progress = Math.round((processed / total) * 100);
    sender.send('conversion-progress', {
      message: errorMessage
        ? `Error procesando ${fileInfo.inputPath}: ${errorMessage}`
        : `Procesando ${processed} de ${total}...`,
      progress,
      processed,
      total,
      file: fileInfo.inputPath,
      outputPath,
      error: errorMessage,
    });

    // Yield to event loop to keep UI responsive
    await new Promise((resolve) => setImmediate(resolve));
  }

  return {
    success: errors.length === 0,
    total,
    processed,
    errors,
  };
}

ipcMain.handle('convert-images', async (event, payload) => {
  const params = Array.isArray(payload)
    ? { paths: payload, format: 'webp', quality: 80, outputDir: null }
    : {
        paths: payload.paths || [],
        format: payload.format ?? 'webp',
        quality: payload.quality ?? 80,
        outputDir: payload.outputDir || null,
      };

  return convertImages(params, event.sender);
});
