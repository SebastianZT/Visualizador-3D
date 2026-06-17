/**
 * viewer.js — Three.js Model Viewer Class
 * Encapsulates all 3D rendering, lighting, camera controls, and scene management.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class ModelViewer {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) throw new Error(`Canvas con id "${canvasId}" no encontrado.`);

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.currentModel = null;
    this.mixers = [];
    this.clock = new THREE.Clock();
    this.animationId = null;
    this.gridHelper = null;
    this.resizeObserver = null;
    this.currentTheme = 'dark';
    this.isWireframe = false;

    // Theme backgrounds
    this.themes = {
      dark: new THREE.Color(0x0a0e1a),
      light: new THREE.Color(0xf1f5f9),
      studio: new THREE.Color(0x3b3b3b)
    };

    this._init();
  }

  _init() {
    // 1. Scene
    this.scene = new THREE.Scene();
    this.scene.background = this.themes.dark;

    // 2. Camera
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.position.set(5, 3, 5);

    // 3. Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // 4. Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.minDistance = 0.1;
    this.controls.maxDistance = 100;
    // Touch controls (OrbitControls native)
    // 1 finger: rotate
    // 2 fingers: pan & zoom

    // 5. Lighting
    this._setupLighting();

    // 6. Grid (Floor)
    this._setupGrid();

    // 7. Auto-resize
    this.resizeObserver = new ResizeObserver(() => this._onWindowResize());
    this.resizeObserver.observe(document.body);

    // Start loop
    this._animate();
  }

  _setupLighting() {
    // Ambient
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambientLight);

    // Hemisphere (sky/ground)
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
    hemiLight.position.set(0, 20, 0);
    this.scene.add(hemiLight);

    // Main Directional Light (linked to camera later)
    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    this.dirLight.position.set(10, 10, 10);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 2048;
    this.dirLight.shadow.mapSize.height = 2048;
    this.dirLight.shadow.camera.near = 0.5;
    this.dirLight.shadow.camera.far = 50;
    this.dirLight.shadow.bias = -0.0001;

    // Expand shadow camera frustum
    const d = 10;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.scene.add(this.dirLight);

    // Accent Light (Warm Blender Orange)
    const accentLight = new THREE.PointLight(0xEA7600, 0.8, 20);
    accentLight.position.set(-5, 3, -5);
    this.scene.add(accentLight);
  }

  _setupGrid() {
    this.gridHelper = new THREE.GridHelper(20, 20, 0x888888, 0x444444);
    this.gridHelper.material.opacity = 0.2;
    this.gridHelper.material.transparent = true;
    this.gridHelper.position.y = -0.01; // slightly below 0 to avoid z-fighting
    this.scene.add(this.gridHelper);
  }

  _onWindowResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  _animate() {
    this.animationId = requestAnimationFrame(() => this._animate());

    const delta = this.clock.getDelta();

    // Update animations
    for (const mixer of this.mixers) {
      mixer.update(delta);
    }

    // Update controls
    if (this.controls) this.controls.update();

    // Make directional light follow camera slightly for good specular highlights
    if (this.dirLight && this.camera) {
      this.dirLight.position.copy(this.camera.position);
      this.dirLight.position.y += 5; // offset above camera
      this.dirLight.position.x += 5;
    }

    this.renderer.render(this.scene, this.camera);
  }

  // ═══════════════════════════════════════════════
  // PUBLIC API
  // ═══════════════════════════════════════════════

  /**
   * Set a new model in the scene
   * @param {THREE.Object3D} model
   * @param {THREE.AnimationClip[]} animations
   */
  setModel(model, animations = []) {
    this.clearModel();

    this.currentModel = model;

    // Enable shadows
    this.currentModel.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        
        // Preserve original material type, but ensure it receives light
        if (child.material) {
           child.material.needsUpdate = true;
        }
      }
    });

    this.scene.add(this.currentModel);

    // Setup animations
    if (animations && animations.length > 0) {
      const mixer = new THREE.AnimationMixer(this.currentModel);
      animations.forEach((clip) => {
        mixer.clipAction(clip).play();
      });
      this.mixers.push(mixer);
    }

    // Auto-frame camera
    this.resetCamera();
  }

  /**
   * Remove current model and free memory
   */
  clearModel() {
    if (this.currentModel) {
      this.scene.remove(this.currentModel);

      // Deep dispose geometries and materials
      this.currentModel.traverse((child) => {
        if (child.isMesh) {
          if (child.geometry) child.geometry.dispose();
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of materials) {
            if (mat) {
              if (mat.map) mat.map.dispose();
              if (mat.normalMap) mat.normalMap.dispose();
              if (mat.roughnessMap) mat.roughnessMap.dispose();
              if (mat.metalnessMap) mat.metalnessMap.dispose();
              mat.dispose();
            }
          }
        }
      });
      this.currentModel = null;
    }

    // Stop animations
    for (const mixer of this.mixers) {
      mixer.stopAllAction();
    }
    this.mixers = [];
    
    // Reset wireframe state
    this.isWireframe = false;
  }

  /**
   * Frame the camera to fit the current model bounding box
   */
  resetCamera() {
    if (!this.currentModel) return;

    // Calculate bounding box
    const box = new THREE.Box3().setFromObject(this.currentModel);
    
    // Handle empty box (e.g. model has no geometry)
    if (box.isEmpty()) {
       this.camera.position.set(5, 3, 5);
       this.controls.target.set(0, 0, 0);
       this.controls.update();
       return;
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z);
    const fov = this.camera.fov * (Math.PI / 180);
    // Add 1.5x margin
    let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.5;
    
    // Min distance safeguard
    cameraZ = Math.max(cameraZ, 0.5);

    // Set camera position offset from center
    const dir = new THREE.Vector3(1, 0.5, 1).normalize();
    this.camera.position.copy(center).add(dir.multiplyScalar(cameraZ));
    
    // Set near/far dynamically based on model size to avoid z-fighting or clipping
    this.camera.near = maxDim / 100;
    this.camera.far = maxDim * 100;
    this.camera.updateProjectionMatrix();

    // Adjust shadow camera dynamically
    if (this.dirLight) {
        const d = maxDim * 1.5;
        this.dirLight.shadow.camera.left = -d;
        this.dirLight.shadow.camera.right = d;
        this.dirLight.shadow.camera.top = d;
        this.dirLight.shadow.camera.bottom = -d;
        this.dirLight.shadow.camera.updateProjectionMatrix();
    }

    // Set orbit target to center
    this.controls.target.copy(center);
    this.controls.update();

    // Align grid with model bottom
    if (this.gridHelper) {
      this.gridHelper.position.y = box.min.y;
    }
  }

  /**
   * Toggle wireframe mode for all meshes
   * @returns {boolean} New state
   */
  toggleWireframe() {
    this.isWireframe = !this.isWireframe;
    
    if (this.currentModel) {
      this.currentModel.traverse((child) => {
        if (child.isMesh && child.material) {
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of materials) {
            mat.wireframe = this.isWireframe;
          }
        }
      });
    }
    return this.isWireframe;
  }

  /**
   * Toggle grid visibility
   * @returns {boolean} New state
   */
  toggleGrid() {
    if (this.gridHelper) {
      this.gridHelper.visible = !this.gridHelper.visible;
      return this.gridHelper.visible;
    }
    return false;
  }

  /**
   * Change background color
   * @param {'dark'|'light'|'studio'} themeName 
   */
  setBackground(themeName) {
    if (this.themes[themeName]) {
      this.scene.background = this.themes[themeName];
      this.currentTheme = themeName;
      
      // Adjust grid color based on theme
      if (this.gridHelper) {
          if (themeName === 'light') {
              this.gridHelper.material.color.setHex(0xaaaaaa);
          } else {
              this.gridHelper.material.color.setHex(0x888888);
          }
      }
    }
  }
}
