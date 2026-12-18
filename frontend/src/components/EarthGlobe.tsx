import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EARTH_BUMP_URI, EARTH_DAY_URI, EARTH_NIGHT_URI } from '../assets/earthTextures';
import { DispersionData, GlobalState, TippingElement } from '../types';

export type GlobeLayerMode = 'risk' | 'dispersion' | 'temperature' | 'dual';

interface EarthGlobeProps {
  globalState: GlobalState;
  selectedId: string | null;
  onSelectElement: (id: string) => void;
  layerMode: GlobeLayerMode;
  forecastQuarterIdx: number;   // 0..99 (2027-Q1 .. 2051-Q4)
  dispersionDayIdx: number;     // 0..7 (Days 3..365)
  impactYearIdx: number;        // 0..49 (Years 1..50)
  activeDispersion: DispersionData | null;
  autoRotate: boolean;
}

const EARTH_RADIUS = 1.0;

function latLonToVec3(latDeg: number, lonDeg: number, radius = EARTH_RADIUS): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - latDeg);
  const theta = THREE.MathUtils.degToRad(lonDeg + 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function tierColorHex(tier: string): number {
  switch (tier) {
    case 'CRITICAL':
      return 0xef4444;
    case 'WARNING':
      return 0xf97316;
    case 'ADVISORY':
      return 0xeab308;
    default:
      return 0x38bdf8;
  }
}

function infernoColor(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  if (x < 0.25) {
    const k = x / 0.25;
    return [Math.round(18 + 90 * k), Math.round(16 + 24 * k), Math.round(52 + 88 * k)];
  } else if (x < 0.55) {
    const k = (x - 0.25) / 0.3;
    return [Math.round(108 + 112 * k), Math.round(40 + 46 * k), Math.round(140 - 70 * k)];
  } else if (x < 0.82) {
    const k = (x - 0.55) / 0.27;
    return [Math.round(220 + 32 * k), Math.round(86 + 106 * k), Math.round(70 - 44 * k)];
  } else {
    const k = (x - 0.82) / 0.18;
    return [255, Math.round(192 + 58 * k), Math.round(26 + 158 * k)];
  }
}

function gasPlumeColor(t: number, gas: string): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  if (gas === 'CH4') {
    // Cyan-teal -> luminous amber-coral for methane plumes
    if (x < 0.45) {
      const k = x / 0.45;
      return [Math.round(14 + 42 * k), Math.round(165 + 48 * k), Math.round(233 - 40 * k)];
    }
    const k = (x - 0.45) / 0.55;
    return [Math.round(56 + 196 * k), Math.round(213 - 48 * k), Math.round(193 - 135 * k)];
  }
  if (gas === 'N2O') {
    // Emerald -> warm gold for N2O
    if (x < 0.5) {
      const k = x / 0.5;
      return [Math.round(16 + 104 * k), Math.round(185 + 35 * k), Math.round(129 - 60 * k)];
    }
    const k = (x - 0.5) / 0.5;
    return [Math.round(120 + 135 * k), Math.round(220 - 25 * k), Math.round(69 - 35 * k)];
  }
  // CO2: warm amber -> fiery vermilion
  return infernoColor(0.22 + 0.78 * x);
}

function makeSoftSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export const EarthGlobe: React.FC<EarthGlobeProps> = ({
  globalState,
  selectedId,
  onSelectElement,
  layerMode,
  forecastQuarterIdx,
  dispersionDayIdx,
  impactYearIdx,
  activeDispersion,
  autoRotate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectElement);
  onSelectRef.current = onSelectElement;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  // Refs to Three.js objects updated reactively without tearing down WebGL context
  const sceneObjsRef = useRef<{
    overlayCanvas: HTMLCanvasElement;
    overlayTex: THREE.CanvasTexture;
    overlayMesh: THREE.Mesh;
    puffsPoints: THREE.Points;
    puffsMat: THREE.PointsMaterial;
    markerMeshes: Map<string, { pin: THREE.Mesh; ring: THREE.Mesh; halo: THREE.Mesh; el: TippingElement }>;
    targetSpherical: { theta: number; phi: number; radius: number } | null;
    spherical: { theta: number; phi: number; radius: number };
  } | null>(null);

  // Initialize Three.js WebGL Scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Subtle deep-space starfield
    const starGeo = new THREE.BufferGeometry();
    const starCount = 1400;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 18 + Math.random() * 25;
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.055, transparent: true, opacity: 0.65 });
    scene.add(new THREE.Points(starGeo, starMat));

    // Load embedded NASA Blue Marble, Black Marble, and Elevation Bump textures
    const loader = new THREE.TextureLoader();
    const dayTex = loader.load(EARTH_DAY_URI);
    const nightTex = loader.load(EARTH_NIGHT_URI);
    const bumpTex = loader.load(EARTH_BUMP_URI);
    dayTex.colorSpace = THREE.SRGBColorSpace;
    nightTex.colorSpace = THREE.SRGBColorSpace;

    // Custom GLSL Earth Shader: Day/Night Terminator + City Lights + Relief + Specular Ocean
    const sunDir = new THREE.Vector3(0.85, 0.35, 0.55).normalize();
    const earthMat = new THREE.ShaderMaterial({
      uniforms: {
        dayTexture: { value: dayTex },
        nightTexture: { value: nightTex },
        bumpTexture: { value: bumpTex },
        sunDirection: { value: sunDir },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vPosWorld;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPosWorld = wp.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D dayTexture;
        uniform sampler2D nightTexture;
        uniform sampler2D bumpTexture;
        uniform vec3 sunDirection;
        varying vec2 vUv;
        varying vec3 vNormalWorld;
        varying vec3 vPosWorld;
        void main() {
          vec3 N = normalize(vNormalWorld);
          vec3 L = normalize(sunDirection);
          vec3 V = normalize(cameraPosition - vPosWorld);
          float ndotl = dot(N, L);
          float dayFactor = smoothstep(-0.22, 0.28, ndotl);
          vec3 dayCol = texture2D(dayTexture, vUv).rgb;
          vec3 nightCol = texture2D(nightTexture, vUv).rgb * vec3(1.15, 0.96, 0.72);
          float elev = texture2D(bumpTexture, vUv).r;
          // Subtle topographic shading & ocean specular highlight
          float diffuse = 0.24 + 0.88 * max(ndotl, 0.0);
          vec3 H = normalize(L + V);
          float isOcean = 1.0 - smoothstep(0.02, 0.14, elev);
          float spec = pow(max(dot(N, H), 0.0), 32.0) * 0.28 * isOcean * max(ndotl, 0.0);
          // Slight limb brightening for orbital realism
          float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          vec3 litDay = dayCol * diffuse + vec3(0.75, 0.88, 1.0) * spec;
          vec3 litNight = dayCol * 0.14 + nightCol * 0.85;
          vec3 color = mix(litNight, litDay, dayFactor) + vec3(0.16, 0.44, 0.78) * rim * 0.28;
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });

    const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 72, 72), earthMat);
    scene.add(earthMesh);

    // Subtle Lat/Lon Graticule Lines
    const gratGroup = new THREE.Group();
    const gratMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.09 });
    for (const lat of [-60, -30, 0, 30, 60]) {
      const pts: THREE.Vector3[] = [];
      for (let lon = -180; lon <= 180; lon += 4) pts.push(latLonToVec3(lat, lon, EARTH_RADIUS * 1.003));
      gratGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gratMat));
    }
    for (let lon = -150; lon <= 180; lon += 30) {
      const pts: THREE.Vector3[] = [];
      for (let lat = -85; lat <= 85; lat += 4) pts.push(latLonToVec3(lat, lon, EARTH_RADIUS * 1.003));
      gratGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gratMat));
    }
    scene.add(gratGroup);

    // Dynamic Scientific Data Overlay Sphere (Dispersion Heatmap / Temperature Anomaly)
    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.width = 360;
    overlayCanvas.height = 180;
    const overlayTex = new THREE.CanvasTexture(overlayCanvas);
    overlayTex.minFilter = THREE.LinearFilter;
    overlayTex.magFilter = THREE.LinearFilter;
    const overlayMat = new THREE.MeshBasicMaterial({
      map: overlayTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const overlayMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS * 1.007, 64, 64), overlayMat);
    scene.add(overlayMesh);

    // Rayleigh Atmospheric Limb Scattering Halo
    const atmoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vPos = mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        void main() {
          float intensity = pow(0.66 - dot(vNormal, normalize(-vPos)), 3.2);
          gl_FragColor = vec4(0.24, 0.62, 0.98, 1.0) * max(intensity, 0.0) * 0.9;
        }
      `,
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS * 1.085, 56, 56), atmoMat));

    // 3D Volumetric Atmospheric Gas Puffs Layer
    const puffsGeo = new THREE.BufferGeometry();
    puffsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    puffsGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3), 3));
    const spriteTex = makeSoftSpriteTexture();
    const puffsMat = new THREE.PointsMaterial({
      size: 0.085,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const puffsPoints = new THREE.Points(puffsGeo, puffsMat);
    puffsPoints.visible = false;
    scene.add(puffsPoints);

    // Build 11 Interactive 3D Tipping Hotspots on the Globe
    const markerMeshes = new Map<string, { pin: THREE.Mesh; ring: THREE.Mesh; halo: THREE.Mesh; el: TippingElement }>();
    const clickablePins: THREE.Object3D[] = [];
    const pinGeo = new THREE.SphereGeometry(0.022, 18, 18);
    const haloGeo = new THREE.SphereGeometry(0.036, 16, 16);

    for (const el of globalState.elements) {
      const pos = latLonToVec3(el.center_lat, el.center_lon, EARTH_RADIUS * 1.018);
      const col = tierColorHex(el.forecast.alert_tier);

      const pin = new THREE.Mesh(
        pinGeo,
        new THREE.MeshBasicMaterial({ color: col })
      );
      pin.position.copy(pos);
      pin.userData = { elementId: el.id };
      scene.add(pin);
      clickablePins.push(pin);

      const halo = new THREE.Mesh(
        haloGeo,
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.30, depthWrite: false })
      );
      halo.position.copy(pos);
      halo.userData = { elementId: el.id };
      scene.add(halo);
      clickablePins.push(halo);

      // Regional surface footprint ring oriented tangent to the sphere
      const angRad = Math.min(0.24, Math.max(0.055, el.radius_km / 6371.0));
      const ringGeo = new THREE.RingGeometry(angRad * 0.88, angRad, 40);
      const ringMat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      const surfPos = latLonToVec3(el.center_lat, el.center_lon, EARTH_RADIUS * 1.011);
      ring.position.copy(surfPos);
      ring.lookAt(surfPos.clone().multiplyScalar(2.0));
      scene.add(ring);

      // Vertical telemetry stem
      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        latLonToVec3(el.center_lat, el.center_lon, EARTH_RADIUS * 1.004),
        pos,
      ]);
      scene.add(new THREE.Line(stemGeo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.7 })));

      markerMeshes.set(el.id, { pin, ring, halo, el });
    }

    // Spherical Camera Controls (Desktop Drag + Wheel + Mobile 1-Finger Rotate & 2-Finger Pinch Zoom)
    const spherical = { theta: 1.95, phi: 1.15, radius: 2.85 };
    const velocity = { theta: 0, phi: 0 };
    const stateObj = {
      overlayCanvas,
      overlayTex,
      overlayMesh,
      puffsPoints,
      puffsMat,
      markerMeshes,
      targetSpherical: null as { theta: number; phi: number; radius: number } | null,
      spherical,
    };
    sceneObjsRef.current = stateObj;

    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };
    let lastPos = { x: 0, y: 0 };
    let pinchDist = 0;
    const activePointers = new Map<number, { x: number; y: number }>();

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      stateObj.targetSpherical = null;
      if (activePointers.size === 1) {
        isDragging = true;
        pointerDownPos = { x: e.clientX, y: e.clientY };
        lastPos = { x: e.clientX, y: e.clientY };
      } else if (activePointers.size === 2) {
        isDragging = false;
        const pts = Array.from(activePointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0) {
          const factor = pinchDist / Math.max(d, 1);
          spherical.radius = THREE.MathUtils.clamp(spherical.radius * factor, 1.48, 4.6);
        }
        pinchDist = d;
        return;
      }

      if (!isDragging) return;
      const dx = e.clientX - lastPos.x;
      const dy = e.clientY - lastPos.y;
      lastPos = { x: e.clientX, y: e.clientY };
      const speed = 0.0046 * (spherical.radius / 2.6);
      spherical.theta -= dx * speed;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - dy * speed, 0.14, Math.PI - 0.14);
      velocity.theta = -dx * speed * 0.35;
      velocity.phi = -dy * speed * 0.35;
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) pinchDist = 0;
      if (isDragging) {
        isDragging = false;
        const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (moved < 6) {
          // Raycast click/tap on tipping pins
          const rect = renderer.domElement.getBoundingClientRect();
          pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointerNDC, camera);
          const hits = raycaster.intersectObjects(clickablePins, false);
          if (hits.length > 0) {
            const hitId = hits[0].object.userData?.elementId;
            if (hitId) onSelectRef.current(hitId);
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stateObj.targetSpherical = null;
      spherical.radius = THREE.MathUtils.clamp(spherical.radius * (1 + e.deltaY * 0.0009), 1.48, 4.6);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Animation loop
    let animId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      if (stateObj.targetSpherical) {
        const tgt = stateObj.targetSpherical;
        let dTheta = ((tgt.theta - spherical.theta + Math.PI) % (2 * Math.PI)) - Math.PI;
        if (dTheta < -Math.PI) dTheta += 2 * Math.PI;
        spherical.theta += dTheta * 0.08;
        spherical.phi += (tgt.phi - spherical.phi) * 0.08;
        spherical.radius += (tgt.radius - spherical.radius) * 0.08;
        if (Math.abs(dTheta) < 0.004 && Math.abs(tgt.phi - spherical.phi) < 0.004 && Math.abs(tgt.radius - spherical.radius) < 0.01) {
          stateObj.targetSpherical = null;
        }
      } else if (!isDragging) {
        spherical.theta += velocity.theta + (autoRotateRef.current ? 0.0012 : 0);
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + velocity.phi, 0.14, Math.PI - 0.14);
        velocity.theta *= 0.92;
        velocity.phi *= 0.92;
      }

      camera.position.set(
        spherical.radius * Math.sin(spherical.phi) * Math.sin(spherical.theta),
        spherical.radius * Math.cos(spherical.phi),
        spherical.radius * Math.sin(spherical.phi) * Math.cos(spherical.theta)
      );
      camera.lookAt(0, 0, 0);

      // Gentle breathing pulse on tipping halos
      markerMeshes.forEach(({ halo, el }) => {
        const speed = el.forecast.alert_tier === 'CRITICAL' ? 3.8 : el.forecast.alert_tier === 'WARNING' ? 2.6 : 1.6;
        const scale = 1.0 + 0.32 * Math.sin(elapsed * speed + el.center_lon);
        halo.scale.setScalar(scale);
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, [globalState]);

  // Smooth Camera Fly-To when user selects a tipping element or clicks an alert
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs || !selectedId) return;
    const entry = objs.markerMeshes.get(selectedId);
    if (!entry) return;
    const { el } = entry;
    const v = latLonToVec3(el.center_lat, el.center_lon, 1.0);
    const phi = Math.acos(THREE.MathUtils.clamp(v.y, -1, 1));
    const theta = Math.atan2(v.x, v.z);
    objs.targetSpherical = {
      theta,
      phi: THREE.MathUtils.clamp(phi, 0.25, Math.PI - 0.25),
      radius: layerMode === 'dispersion' || layerMode === 'dual' ? 2.45 : 2.25,
    };

    // Highlight selected marker ring
    objs.markerMeshes.forEach(({ pin, ring }, id) => {
      const isSel = id === selectedId;
      pin.scale.setScalar(isSel ? 1.55 : 1.0);
      (ring.material as THREE.MeshBasicMaterial).opacity = isSel ? 0.92 : 0.38;
    });
  }, [selectedId, layerMode]);

  // Update Dynamic Overlay Texture (Risk / Gas Dispersion Heatmap / Polar-Amplified Temperature Anomaly) & 3D Puffs
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;

    const { overlayCanvas, overlayTex, overlayMesh, puffsPoints, puffsMat } = objs;
    const ctx = overlayCanvas.getContext('2d')!;
    const W = overlayCanvas.width;
    const H = overlayCanvas.height;
    ctx.clearRect(0, 0, W, H);

    // Update marker sizes dynamically according to cumulative tipping probability at forecastQuarterIdx
    objs.markerMeshes.forEach(({ halo, el }) => {
      const cdfVal = el.forecast.quarterly_forecast.cdf[Math.min(forecastQuarterIdx, el.forecast.quarterly_forecast.cdf.length - 1)] || 0;
      (halo.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.52 * cdfVal;
    });

    const selectedEl = globalState.elements.find((e) => e.id === selectedId) || globalState.elements[0];

    if (layerMode === 'risk') {
      puffsPoints.visible = false;
      overlayMesh.visible = true;
      // Draw soft glowing biome tipping risk blobs scaled by cumulative probability at scrubbed quarter
      for (const el of globalState.elements) {
        const cdfArr = el.forecast.quarterly_forecast.cdf;
        const prob = cdfArr[Math.min(forecastQuarterIdx, cdfArr.length - 1)] || 0;
        if (prob < 0.02) continue;
        const x = ((el.center_lon + 180) / 360) * W;
        const y = ((90 - el.center_lat) / 180) * H;
        const rPx = Math.max(10, (el.radius_km / 6371) * (H / Math.PI) * 1.35);
        const [r, g, b] = infernoColor(0.25 + 0.72 * prob);
        const alpha = 0.18 + 0.48 * Math.sqrt(prob);
        const grad = ctx.createRadialGradient(x, y, 1, x, y, rPx);
        grad.addColorStop(0, `rgba(${r},${g},${b},${alpha.toFixed(2)})`);
        grad.addColorStop(0.55, `rgba(${r},${g},${b},${(alpha * 0.45).toFixed(2)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, rPx, 0, Math.PI * 2);
        ctx.fill();
      }
      overlayTex.needsUpdate = true;
      return;
    }

    // Temperature Anomaly Heatmap Layer (temperature OR dual)
    if (layerMode === 'temperature' || layerMode === 'dual') {
      overlayMesh.visible = true;
      const pat = globalState.spatial_warming_pattern.pattern; // 36 x 72
      const nLat = pat.length;
      const nLon = pat[0].length;
      const baseT = globalState.manifest.latest_global_dT_pi_C;
      const marginalArr = selectedEl?.climate_impact.delta_T_global_C || [];
      const marginalT = marginalArr[Math.min(impactYearIdx, marginalArr.length - 1)] || 0;
      // Amplify marginal warming contrast visually when inspecting an alert impact
      const effGlobalT = baseT + marginalT * 6.0;

      const img = ctx.createImageData(W, H);
      for (let py = 0; py < H; py++) {
        // py=0 is North Pole (+90), pat row 0 is South Pole (-87.5)
        const latNorm = 1.0 - py / (H - 1);
        const rIdx = Math.min(nLat - 1, Math.max(0, Math.floor(latNorm * nLat)));
        for (let px = 0; px < W; px++) {
          const cIdx = Math.min(nLon - 1, Math.max(0, Math.floor((px / W) * nLon)));
          const localDT = effGlobalT * pat[rIdx][cIdx];
          // Map 0.5°C .. 5.5°C into rich thermal anomaly ramp
          const norm = Math.max(0, Math.min(1, (localDT - 0.6) / 4.8));
          const [r, g, b] = infernoColor(norm);
          const idx = (py * W + px) * 4;
          img.data[idx] = r;
          img.data[idx + 1] = g;
          img.data[idx + 2] = b;
          img.data[idx + 3] = Math.round((layerMode === 'dual' ? 95 : 155) * (0.25 + 0.75 * norm));
        }
      }
      ctx.putImageData(img, 0, 0);
      overlayTex.needsUpdate = true;
    }

    // 3D Atmospheric Gas Dispersion Plume (dispersion OR dual)
    const disp = activeDispersion || selectedEl?.dispersion;
    if ((layerMode === 'dispersion' || layerMode === 'dual') && disp && disp.snapshots.length > 0) {
      const snap = disp.snapshots[Math.min(dispersionDayIdx, disp.snapshots.length - 1)];

      if (layerMode === 'dispersion') {
        overlayMesh.visible = true;
        const grid = snap.col_grid; // 36 x 72
        const nLat = grid.length;
        const nLon = grid[0].length;
        const peak = Math.max(snap.peak_sfc * 0.55, snap.mean_col * 3.2, 1e-4);
        const img = ctx.createImageData(W, H);
        for (let py = 0; py < H; py++) {
          const latNorm = 1.0 - py / (H - 1);
          const rIdx = Math.min(nLat - 1, Math.max(0, Math.floor(latNorm * nLat)));
          for (let px = 0; px < W; px++) {
            const cIdx = Math.min(nLon - 1, Math.max(0, Math.floor((px / W) * nLon)));
            const val = grid[rIdx][cIdx];
            // Log-compressed dynamic range so both core plume and global hemispheric band are visible
            const norm = Math.min(1, Math.log1p((val / peak) * 14) / Math.log1p(14));
            if (norm > 0.03) {
              const [r, g, b] = gasPlumeColor(norm, disp.gas);
              const idx = (py * W + px) * 4;
              img.data[idx] = r;
              img.data[idx + 1] = g;
              img.data[idx + 2] = b;
              img.data[idx + 3] = Math.round(215 * Math.pow(norm, 0.85));
            }
          }
        }
        ctx.putImageData(img, 0, 0);
        overlayTex.needsUpdate = true;
      }

      // Render 3D altitude-elevated atmospheric gas puffs swirling above Earth's surface
      const puffs = snap.puffs;
      if (puffs.length > 0) {
        const positions = new Float32Array(puffs.length * 3);
        const colors = new Float32Array(puffs.length * 3);
        for (let i = 0; i < puffs.length; i++) {
          const [lat, lon, altKm] = puffs[i];
          const r = EARTH_RADIUS * (1.016 + Math.min(altKm, 18) * 0.0055);
          const vec = latLonToVec3(lat, lon, r);
          positions[i * 3] = vec.x;
          positions[i * 3 + 1] = vec.y;
          positions[i * 3 + 2] = vec.z;

          const altNorm = Math.min(1, altKm / 12);
          const [cr, cg, cb] = gasPlumeColor(0.35 + 0.65 * (1 - altNorm * 0.45), disp.gas);
          colors[i * 3] = cr / 255;
          colors[i * 3 + 1] = cg / 255;
          colors[i * 3 + 2] = cb / 255;
        }
        puffsPoints.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        puffsPoints.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        puffsPoints.geometry.computeBoundingSphere();
        puffsMat.size = Math.min(0.14, 0.065 + dispersionDayIdx * 0.009);
        puffsPoints.visible = true;
      } else {
        puffsPoints.visible = false;
      }
    } else {
      puffsPoints.visible = false;
    }
  }, [globalState, selectedId, layerMode, forecastQuarterIdx, dispersionDayIdx, impactYearIdx, activeDispersion]);

  return <div ref={mountRef} className="globe-viewport" aria-label="Interactive 3D Earth Greenhouse Gas Observatory" />;
};
