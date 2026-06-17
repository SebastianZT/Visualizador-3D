/**
 * app.js — Main Application Logic
 * Coordinates UI transitions, Drag & Drop, File input, and interacts with loaders/viewer.
 */

import { ModelViewer } from './viewer.js';
import { isSupported, getFormatLabel, loadModelFromFile } from './loaders.js';

// ═══════════════════════════════════════════════
// STATE & DOM
// ═══════════════════════════════════════════════

const state = {
  viewer: null,
  isMobileToolbarOpen: false,
};

const dom = {
  // Screens
  screenUpload: document.getElementById('upload-screen'),
  screenLoading: document.getElementById('loading-screen'),
  screenViewer: document.getElementById('viewer-screen'),
  
  // Upload UI
  dropZone: document.getElementById('drop-zone'),
  dropActive: document.getElementById('drop-active'),
  btnBrowse: document.getElementById('btn-browse'),
  fileInput: document.getElementById('file-input'),
  
  // Loading UI
  loadingText: document.getElementById('loading-text'),
  loadingPercent: document.getElementById('loading-percent'),
  loadingBarFill: document.getElementById('loading-bar-fill'),
  
  // Viewer UI
  viewerCanvas: document.getElementById('viewer-canvas'),
  blendThumbnailContainer: document.getElementById('blend-thumbnail-container'),
  blendThumbnailImg: document.getElementById('blend-thumbnail-img'),
  viewerFilename: document.getElementById('viewer-filename'),
  toolbar: document.getElementById('toolbar'),
  btnWireframe: document.getElementById('btn-wireframe'),
  btnResetCamera: document.getElementById('btn-reset-camera'),
  btnGrid: document.getElementById('btn-grid'),
  btnClose: document.getElementById('btn-close'),
  bgSwatches: document.querySelectorAll('.bg-swatch'),
  btnToolbarToggle: document.getElementById('toolbar-toggle'),
  
  // Toast
  toastContainer: document.getElementById('toast-container'),
};

// ═══════════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════════

function init() {
  // Init Three.js viewer (canvas is always in DOM, but hidden by screen opacity)
  state.viewer = new ModelViewer('viewer-canvas');

  setupDragAndDrop();
  setupFileInput();
  setupToolbarControls();
}

// ═══════════════════════════════════════════════
// UI TRANSITIONS
// ═══════════════════════════════════════════════

function showScreen(screenId) {
  dom.screenUpload.classList.remove('active');
  dom.screenLoading.classList.remove('active');
  dom.screenViewer.classList.remove('active');

  const target = document.getElementById(screenId);
  if (target) {
    target.classList.add('active');
  }
}

// ═══════════════════════════════════════════════
// DRAG & DROP LOGIC
// ═══════════════════════════════════════════════

function setupDragAndDrop() {
  const { dropZone, dropActive } = dom;

  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, preventDefaults, false);
    document.body.addEventListener(eventName, preventDefaults, false);
  });

  function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  dropZone.addEventListener('dragenter', () => {
    dropActive.classList.add('visible');
  });

  dropZone.addEventListener('dragleave', (e) => {
    // If we leave to a child element, ignore
    if (dropZone.contains(e.relatedTarget)) return;
    dropActive.classList.remove('visible');
  });

  dropZone.addEventListener('drop', (e) => {
    dropActive.classList.remove('visible');
    
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFiles(Array.from(files));
    }
  });
  
  // Click on dropzone triggers file input
  dropZone.addEventListener('click', (e) => {
     // Prevent triggering if clicked directly on the button (handled separately)
     if (e.target !== dom.btnBrowse && !dom.btnBrowse.contains(e.target)) {
         dom.fileInput.click();
     }
  });
}

// ═══════════════════════════════════════════════
// FILE INPUT LOGIC
// ═══════════════════════════════════════════════

function setupFileInput() {
  dom.btnBrowse.addEventListener('click', () => {
    dom.fileInput.click();
  });

  dom.fileInput.addEventListener('change', (e) => {
    const files = e.target.files;
    if (files.length > 0) {
      handleFiles(Array.from(files));
    }
    // Reset value so same file can be selected again
    dom.fileInput.value = '';
  });
}

// ═══════════════════════════════════════════════
// FILE HANDLING & LOADING
// ═══════════════════════════════════════════════

async function handleFiles(files) {
  // Find first supported 3D file
  const mainFile = files.find(f => isSupported(f.name));

  if (!mainFile) {
    showToast('Archivo no soportado. Usa .glb, .gltf, .obj, .fbx o .stl', 'error');
    return;
  }

  // NOTE: In a pure client-side setup, multi-file formats (.obj+.mtl, .gltf+bin+textures) 
  // are tricky because loaders expect URLs. The easiest robust client-side approach 
  // without complex interceptors is to prioritize packed formats (.glb, .fbx).
  // For this viewer, we will load the main file directly. 
  if (mainFile.name.endsWith('.gltf') && files.length === 1) {
      showToast('Nota: Los archivos .gltf pueden requerir archivos adicionales (.bin, texturas). Se recomienda usar .glb.', 'warning');
  }

  if (mainFile.name.endsWith('.obj') && files.length === 1) {
      showToast('Nota: Archivo .obj cargado sin materiales. Para incluir texturas, debes exportar en formato empaquetado como .glb.', 'info');
  }

  try {
    // Show loading screen
    showScreen('loading-screen');
    dom.loadingText.textContent = `Cargando ${mainFile.name}...`;
    updateProgress(0);

    // Set UI filename early
    dom.viewerFilename.textContent = mainFile.name;

    // Load model
    const result = await loadModelFromFile(mainFile, (percent) => {
      updateProgress(percent);
    });

    // Handle thumbnail or 3D model
    if (result.isThumbnail) {
      dom.viewerCanvas.style.display = 'none';
      dom.blendThumbnailContainer.style.display = 'flex';
      dom.blendThumbnailImg.src = result.imageUrl;
      // Disable 3D specific toolbar buttons
      dom.btnWireframe.style.display = 'none';
      dom.btnResetCamera.style.display = 'none';
      dom.btnGrid.style.display = 'none';
    } else {
      dom.viewerCanvas.style.display = 'block';
      dom.blendThumbnailContainer.style.display = 'none';
      dom.btnWireframe.style.display = 'flex';
      dom.btnResetCamera.style.display = 'flex';
      dom.btnGrid.style.display = 'flex';
      
      // Pass to viewer
      state.viewer.setModel(result.scene, result.animations);
    }

    // Complete loading and show viewer
    updateProgress(100);
    setTimeout(() => {
      showScreen('viewer-screen');
      showToast(`Modelo cargado correctamente (${getFormatLabel(mainFile.name.substring(mainFile.name.lastIndexOf('.')))}).`, 'success');
    }, 400);

  } catch (error) {
    console.error('Model load error:', error);
    showScreen('upload-screen');
    showToast(error.message, 'error');
  }
}

function updateProgress(percent) {
  dom.loadingPercent.textContent = `${percent}%`;
  dom.loadingBarFill.style.width = `${percent}%`;
}

// ═══════════════════════════════════════════════
// TOOLBAR CONTROLS
// ═══════════════════════════════════════════════

function setupToolbarControls() {
  // Wireframe
  dom.btnWireframe.addEventListener('click', () => {
    const isWireframe = state.viewer.toggleWireframe();
    dom.btnWireframe.classList.toggle('active', isWireframe);
  });

  // Reset Camera
  dom.btnResetCamera.addEventListener('click', () => {
    state.viewer.resetCamera();
  });

  // Grid
  dom.btnGrid.addEventListener('click', () => {
    const isGridOn = state.viewer.toggleGrid();
    dom.btnGrid.classList.toggle('active', isGridOn);
  });

  // Background Swatches
  dom.bgSwatches.forEach(swatch => {
    swatch.addEventListener('click', (e) => {
      // Remove active from all
      dom.bgSwatches.forEach(s => s.classList.remove('active'));
      
      // Add active to clicked
      const btn = e.currentTarget;
      btn.classList.add('active');
      
      // Apply theme
      const theme = btn.dataset.bg;
      state.viewer.setBackground(theme);
    });
  });

  // Close / Return to upload
  dom.btnClose.addEventListener('click', () => {
    state.viewer.clearModel();
    showScreen('upload-screen');
    dom.btnWireframe.classList.remove('active');
    
    // Revoke object URL to free memory if it was a thumbnail
    if (dom.blendThumbnailImg.src && dom.blendThumbnailImg.src.startsWith('data:')) {
      dom.blendThumbnailImg.src = '';
    }
  });

  // Mobile Toolbar Toggle
  dom.btnToolbarToggle.addEventListener('click', () => {
    state.isMobileToolbarOpen = !state.isMobileToolbarOpen;
    if (state.isMobileToolbarOpen) {
      dom.toolbar.classList.remove('collapsed');
      dom.btnToolbarToggle.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
    } else {
      dom.toolbar.classList.add('collapsed');
      dom.btnToolbarToggle.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>`;
    }
  });

  // Initial mobile setup
  if (window.innerWidth <= 640) {
     dom.toolbar.classList.add('collapsed');
  }
}

// ═══════════════════════════════════════════════
// TOAST SYSTEM
// ═══════════════════════════════════════════════

/**
 * Show a toast notification
 * @param {string} message 
 * @param {'success'|'error'|'warning'|'info'} type 
 */
function showToast(message, type = 'info') {
  const icons = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`,
    error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
  };

  const titles = {
    success: 'Éxito',
    error: 'Error',
    warning: 'Atención',
    info: 'Información'
  };

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `
    <div class="toast__icon">${icons[type]}</div>
    <div class="toast__content">
      <div class="toast__title">${titles[type]}</div>
      <div class="toast__message">${message}</div>
    </div>
    <button class="toast__close" aria-label="Cerrar notificación">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  `;

  dom.toastContainer.appendChild(toast);

  // Close button
  const closeBtn = toast.querySelector('.toast__close');
  closeBtn.addEventListener('click', () => removeToast(toast));

  // Auto remove
  setTimeout(() => removeToast(toast), 5000);

  // Limit max toasts (keep only 3 newest)
  const toasts = dom.toastContainer.querySelectorAll('.toast:not(.removing)');
  if (toasts.length > 3) {
    removeToast(toasts[0]);
  }
}

function removeToast(toast) {
  if (toast.classList.contains('removing')) return;
  toast.classList.add('removing');
  toast.addEventListener('animationend', () => {
    toast.remove();
  });
}

// ═══════════════════════════════════════════════
// BOOTSTRAP
// ═══════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', init);
