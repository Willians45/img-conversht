const dropZone = document.getElementById('drop-zone');
const statusEl = document.getElementById('status');
const progressInner = document.querySelector('#progress-bar > .progress-inner');
const logContainer = document.getElementById('log');

const selectImagesBtn = document.getElementById('select-images');
const selectFolderBtn = document.getElementById('select-folder');
const selectOutputFolderBtn = document.getElementById('select-output-folder');
const openOutputFolderBtn = document.getElementById('open-output-folder');
const convertBtn = document.getElementById('convert-now');
const selectedFolderLabel = document.getElementById('selected-folder');
const selectedOutputFolderLabel = document.getElementById('selected-output-folder');
const toastContainer = document.getElementById('toast-container');

const qualityInput = document.getElementById('quality');
const qualityValue = document.getElementById('quality-value');
const qualityNumber = document.getElementById('quality-number');
const formatSelect = document.getElementById('format');

let selectedFolder = null;
let selectedOutputFolder = null;
let selectedPaths = [];

const setStatus = (text) => {
  statusEl.textContent = text;
};

const setProgress = (percent) => {
  progressInner.style.width = `${percent}%`;
};

const showToast = (message, type = 'info') => {
  const toast = document.createElement('div');
  toast.className =
    'pointer-events-auto rounded-xl border px-4 py-3 text-sm shadow-lg transition-all duration-300';

  if (type === 'error') {
    toast.classList.add('border-rose-500/60', 'bg-rose-500/20', 'text-rose-100');
  } else if (type === 'success') {
    toast.classList.add('border-emerald-500/60', 'bg-emerald-500/20', 'text-emerald-100');
  } else {
    toast.classList.add('border-slate-500/60', 'bg-slate-900/70', 'text-slate-100');
  }

  toast.textContent = message;
  toast.style.opacity = '0';
  toast.style.transform = 'translateY(12px)';

  toastContainer.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
  });

  const timeout = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(12px)';

    toast.addEventListener(
      'transitionend',
      () => {
        toast.remove();
      },
      { once: true }
    );
  }, 4000);

  toast.addEventListener('click', () => {
    clearTimeout(timeout);
    toast.remove();
  });
};

const addLogLine = (text, type = 'info') => {
  const line = document.createElement('div');
  line.className = 'text-xs leading-relaxed';

  if (type === 'error') {
    line.classList.add('text-rose-200');
  } else {
    line.classList.add('text-slate-200');
  }

  line.textContent = text;
  logContainer.appendChild(line);
  logContainer.scrollTop = logContainer.scrollHeight;
};

const syncQuality = (value) => {
  const clamped = Math.min(100, Math.max(1, Number(value) || 1));
  qualityInput.value = clamped;
  qualityValue.textContent = clamped;
  qualityNumber.value = clamped;
};

qualityInput.addEventListener('input', () => {
  syncQuality(qualityInput.value);
});

qualityNumber.addEventListener('dblclick', () => {
  qualityNumber.readOnly = false;
  qualityNumber.focus();
  qualityNumber.select();
});

qualityNumber.addEventListener('blur', () => {
  syncQuality(qualityNumber.value);
  qualityNumber.readOnly = true;
});

qualityNumber.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    qualityNumber.blur();
  }
});

const preventDefault = (event) => {
  event.preventDefault();
  event.stopPropagation();
};

['dragenter', 'dragover', 'dragleave', 'drop'].forEach((eventName) => {
  dropZone.addEventListener(eventName, preventDefault);
});

dropZone.addEventListener('dragover', () => {
  dropZone.classList.add('border-indigo-400', 'bg-indigo-500/10');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('border-indigo-400', 'bg-indigo-500/10');
});

const formatPath = (p) => {
  if (!p) return 'No seleccionada';
  return p.length > 40 ? `...${p.slice(-37)}` : p;
};

const updateSelectedFolderLabel = () => {
  selectedFolderLabel.textContent = formatPath(selectedFolder);
};

const updateSelectedOutputFolderLabel = () => {
  selectedOutputFolderLabel.textContent = formatPath(selectedOutputFolder);
};

const startConversion = async (paths) => {
  console.log('startConversion called with paths:', paths);
  if (!paths?.length) {
    setStatus('No se detectaron archivos.');
    showToast('No se detectaron archivos para convertir.', 'error');
    return;
  }

  if (!selectedOutputFolder) {
    setStatus('Selecciona una carpeta de salida.');
    showToast('Debes seleccionar una carpeta de salida antes de convertir.', 'error');
    return;
  }

  // Check for same format
  const format = formatSelect.value;
  const getExtension = (filePath) => {
    const lastDot = filePath.lastIndexOf('.');
    return lastDot !== -1 ? filePath.substring(lastDot + 1).toLowerCase() : '';
  };
  const conflictingFiles = paths.filter(path => {
    const ext = getExtension(path);
    return ext === format;
  });
  if (conflictingFiles.length > 0) {
    setStatus('Formato de salida igual al de entrada.');
    showToast(`Los siguientes archivos ya tienen el formato ${format.toUpperCase()}: ${conflictingFiles.map(p => p.split('\\').pop() || p.split('/').pop()).join(', ')}`, 'error');
    return;
  }

  const options = {
    format: formatSelect.value,
    quality: Number(qualityInput.value),
    outputDir: selectedOutputFolder,
  };

  setStatus('Iniciando conversión...');
  setProgress(0);
  logContainer.innerHTML = '';
  addLogLine('Iniciando conversión...');

  const removeProgressListener = window.electronAPI.onProgress((progress) => {
    if (progress.error) {
      addLogLine(`${progress.file}: ${progress.error}`, 'error');
    } else if (progress.file) {
      const outputInfo = progress.outputPath ? ` → ${progress.outputPath}` : '';
      addLogLine(`${progress.file} → ${progress.progress ?? 0}%${outputInfo}`);
    }

    setStatus(progress.message ?? `Procesando ${progress.processed ?? 0} de ${progress.total ?? 0}`);
    setProgress(progress.progress ?? 0);
  });

  try {
    const result = await window.electronAPI.convertImages(paths, options);

    if (result?.success) {
      setStatus('Conversión completada ✅');
      setProgress(100);
      addLogLine(`Finalizado: ${result.processed ?? 0} de ${result.total ?? 0} archivos.`);
      showToast('Conversión completada correctamente', 'success');

      if (selectedOutputFolder) {
        showToast(`Archivos guardados en: ${selectedOutputFolder}`, 'info');
      }
    } else {
      setStatus('Error en la conversión ☠️');
      showToast('Se produjeron errores durante la conversión', 'error');
      if (Array.isArray(result?.errors)) {
        result.errors.forEach((err) => addLogLine(`${err.file}: ${err.message}`, 'error'));
      }
    }
  } catch (err) {
    setStatus('Error inesperado');
    addLogLine(err?.message ?? String(err), 'error');
    showToast('Error inesperado: ' + (err?.message ?? String(err)), 'error');
  } finally {
    removeProgressListener();
  }
};

dropZone.addEventListener('drop', async (event) => {
  dropZone.classList.remove('border-indigo-400', 'bg-indigo-500/10');
  const files = Array.from(event.dataTransfer.files || []);
  selectedPaths = files.map((f) => f.path);
  setStatus(`${selectedPaths.length} archivo(s) listos para convertir.`);
  showToast(`${selectedPaths.length} archivo(s) seleccionados`, 'info');
});

selectImagesBtn.addEventListener('click', async () => {
  const paths = await window.electronAPI.selectInputPaths();
  if (!paths?.length) return;
  selectedPaths = paths;
  setStatus(`${paths.length} archivo(s) listos para convertir.`);
  showToast(`${paths.length} archivo(s) seleccionados`, 'info');
});

selectFolderBtn.addEventListener('click', async () => {
  const folder = await window.electronAPI.selectInputFolder();
  if (!folder) return;
  selectedFolder = folder;
  selectedPaths = [folder];
  updateSelectedFolderLabel();
  setStatus('Carpeta lista para convertir.');
  showToast('Carpeta seleccionada: ' + folder, 'info');
});

selectOutputFolderBtn.addEventListener('click', async () => {
  const folder = await window.electronAPI.selectOutputFolder();
  if (!folder) return;
  selectedOutputFolder = folder;
  updateSelectedOutputFolderLabel();
  showToast('Carpeta de salida seleccionada: ' + folder, 'info');
});

openOutputFolderBtn.addEventListener('click', async () => {
  if (!selectedOutputFolder) {
    showToast('Primero selecciona una carpeta de salida', 'error');
    return;
  }
  await window.electronAPI.openPath(selectedOutputFolder);
});

convertBtn.addEventListener('click', async () => {
  console.log('Convert button clicked');
  if (selectedPaths.length === 0) {
    console.log('No paths selected');
    showToast('Selecciona archivos o una carpeta primero', 'error');
    return;
  }
  console.log('Starting conversion with paths:', selectedPaths);
  await startConversion(selectedPaths);
});

updateSelectedFolderLabel();
updateSelectedOutputFolderLabel();
