/**
 * loaders.js — Multi-format 3D Model Loader
 * Detects file extension and dispatches to the correct Three.js loader.
 * Works entirely client-side using File objects → Object URLs.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { extractBlendThumbnail } from './blend-parser.js';

// ═══════════════════════════════════════════════
// SUPPORTED FORMATS
// ═══════════════════════════════════════════════

const SUPPORTED_EXTENSIONS = new Set([
  '.glb', '.gltf', '.obj', '.fbx', '.stl', '.blend'
]);

/**
 * Check if a file extension is supported
 * @param {string} filename
 * @returns {boolean}
 */
export function isSupported(filename) {
  const ext = getExtension(filename);
  return SUPPORTED_EXTENSIONS.has(ext);
}

/**
 * Get the lowercase extension from a filename
 * @param {string} filename
 * @returns {string} e.g. '.glb'
 */
export function getExtension(filename) {
  const dot = filename.lastIndexOf('.');
  if (dot === -1) return '';
  return filename.slice(dot).toLowerCase();
}

/**
 * Get a human-readable format label
 * @param {string} ext
 * @returns {string}
 */
export function getFormatLabel(ext) {
  const labels = {
    '.blend': 'Blender Project Preview',
    '.glb': 'GLB (glTF Binary)',
    '.gltf': 'glTF',
    '.obj': 'Wavefront OBJ',
    '.fbx': 'Autodesk FBX',
    '.stl': 'STL Mesh',
  };
  return labels[ext] || ext;
}

// ═══════════════════════════════════════════════
// MAIN LOAD FUNCTION
// ═══════════════════════════════════════════════

/**
 * Load a 3D model from a File object
 * @param {File} file - The file to load
 * @param {Function} onProgress - Progress callback (0-100)
 * @returns {Promise<{scene: THREE.Object3D, animations: THREE.AnimationClip[]}>}
 */
export async function loadModelFromFile(file, onProgress = () => {}) {
  const ext = getExtension(file.name);

  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Formato no soportado: "${ext}"\n` +
      `Formatos válidos: .glb, .gltf, .obj, .fbx, .stl`
    );
  }

  const objectURL = URL.createObjectURL(file);

  try {
    let result;

    switch (ext) {
      case '.blend':
        const imageUrl = await extractBlendThumbnail(file);
        result = { isThumbnail: true, imageUrl };
        break;
      case '.glb':
      case '.gltf':
        result = await loadGLTF(objectURL, onProgress);
        break;
      case '.obj':
        result = await loadOBJ(objectURL, onProgress);
        break;
      case '.fbx':
        result = await loadFBX(objectURL, onProgress);
        break;
      case '.stl':
        result = await loadSTL(objectURL, onProgress);
        break;
      default:
        throw new Error(`No loader available for ${ext}`);
    }

    return result;
  } finally {
    // Clean up the object URL after loading
    URL.revokeObjectURL(objectURL);
  }
}


// ═══════════════════════════════════════════════
// FORMAT-SPECIFIC LOADERS
// ═══════════════════════════════════════════════

/**
 * Load GLTF/GLB model
 */
function loadGLTF(url, onProgress) {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();

    loader.load(
      url,
      (gltf) => {
        resolve({
          scene: gltf.scene,
          animations: gltf.animations || [],
        });
      },
      (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      },
      (error) => {
        reject(new Error(
          'Error al cargar archivo GLTF/GLB.\n' +
          'Asegúrate de que el archivo no esté corrupto.\n' +
          (error.message || '')
        ));
      }
    );
  });
}

/**
 * Load OBJ model
 */
function loadOBJ(url, onProgress) {
  return new Promise((resolve, reject) => {
    const loader = new OBJLoader();

    loader.load(
      url,
      (object) => {
        // Apply default PBR material if meshes have no proper material
        object.traverse((child) => {
          if (child.isMesh) {
            if (!child.material || child.material.type === 'MeshPhongMaterial') {
              child.material = new THREE.MeshStandardMaterial({
                color: 0xb8b8b8,
                roughness: 0.55,
                metalness: 0.15,
              });
            }
          }
        });

        resolve({
          scene: object,
          animations: [],
        });
      },
      (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      },
      (error) => {
        reject(new Error(
          'Error al cargar archivo OBJ.\n' +
          (error.message || '')
        ));
      }
    );
  });
}

/**
 * Load FBX model
 */
function loadFBX(url, onProgress) {
  return new Promise((resolve, reject) => {
    const loader = new FBXLoader();

    loader.load(
      url,
      (object) => {
        resolve({
          scene: object,
          animations: object.animations || [],
        });
      },
      (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      },
      (error) => {
        reject(new Error(
          'Error al cargar archivo FBX.\n' +
          (error.message || '')
        ));
      }
    );
  });
}

/**
 * Load STL model
 */
function loadSTL(url, onProgress) {
  return new Promise((resolve, reject) => {
    const loader = new STLLoader();

    loader.load(
      url,
      (geometry) => {
        geometry.computeVertexNormals();

        // Premium copper/clay material for STL
        const material = new THREE.MeshStandardMaterial({
          color: 0xCCA480,
          roughness: 0.35,
          metalness: 0.25,
          flatShading: false,
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'STL_Model';

        // Wrap in a group for consistency
        const group = new THREE.Group();
        group.add(mesh);

        resolve({
          scene: group,
          animations: [],
        });
      },
      (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      },
      (error) => {
        reject(new Error(
          'Error al cargar archivo STL.\n' +
          (error.message || '')
        ));
      }
    );
  });
}
