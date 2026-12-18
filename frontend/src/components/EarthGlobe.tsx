import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EARTH_BUMP_URI, EARTH_DAY_URI, EARTH_NIGHT_URI } from '../assets/earthTextures';
import { DispersionData, GlobalState, TippingElement } from '../types';

export type GlobeLayerMode = 'risk' | 'dispersion' | 'temperature' | 'dual';

interface EarthGlobeProps {
  globalState: GlobalState;
  selectedId: string | null;
  onSelectElement: (id: string) => void;
  layerMode: GlobeLayerMode;
  forecastQuarterIdx: number;
  dispersionDayIdx: number;
  impactYearIdx: number;
  activeDispersion: DispersionData | null;
  autoRotate: boolean;
  showClouds: boolean;
  realSunTime: boolean;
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

/** Real-time astronomical solar subpoint vector from current UTC clock. */
function getRealSolarDirection(useRealUtc: boolean): THREE.Vector3 {
  if (!useRealUtc) {
    return new THREE.Vector3(0.82, 0.34, 0.46).normalize();
  }
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), 0, 1);
  const dayOfYear = (now.getTime() - start) / 86_400_000 + 1;
  // Solar declination (deg)
  const declDeg = -23.44 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365.2422);
  // Subsolar longitude: 12:00 UTC -> 0° lon, 18:00 UTC -> -90° lon
  const utcHours = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  const subLonDeg = (12 - utcHours) * 15;
  return latLonToVec3(declDeg, subLonDeg, 1.0).normalize();
}

function tierColorHex(tier: string): number {
  switch (tier) {
    case 'CRITICAL':
      return 0xf87171;
    case 'WARNING':
      return 0xfb923c;
    case 'ADVISORY':
      return 0xfbbf24;
    default:
      return 0x5ec2e8;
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
    if (x < 0.45) {
      const k = x / 0.45;
      return [Math.round(14 + 42 * k), Math.round(165 + 48 * k), Math.round(233 - 40 * k)];
    }
    const k = (x - 0.45) / 0.55;
    return [Math.round(56 + 196 * k), Math.round(213 - 48 * k), Math.round(193 - 135 * k)];
  }
  if (gas === 'N2O') {
    if (x < 0.5) {
      const k = x / 0.5;
      return [Math.round(16 + 104 * k), Math.round(185 + 35 * k), Math.round(129 - 60 * k)];
    }
    const k = (x - 0.5) / 0.5;
    return [Math.round(120 + 135 * k), Math.round(220 - 25 * k), Math.round(69 - 35 * k)];
  }
  return infernoColor(0.22 + 0.78 * x);
}

/** Smooth bilinear sampling of a [nLat x nLon] scientific grid with zonal longitude wrap. */
function sampleBilinear(grid: number[][], latFrac: number, lonFrac: number): number {
  const nLat = grid.length;
  const nLon = grid[0].length;
  const fy = Math.max(0, Math.min(nLat - 1.0001, latFrac * (nLat - 1)));
  const fx = ((lonFrac * nLon) % nLon + nLon) % nLon;
  const r0 = Math.floor(fy);
  const r1 = Math.min(nLat - 1, r0 + 1);
  const c0 = Math.floor(fx);
  const c1 = (c0 + 1) % nLon;
  const ty = fy - r0;
  const tx = fx - c0;
  const v00 = grid[r0][c0];
  const v01 = grid[r0][c1];
  const v10 = grid[r1][c0];
  const v11 = grid[r1][c1];
  return (v00 * (1 - tx) + v01 * tx) * (1 - ty) + (v10 * (1 - tx) + v11 * tx) * ty;
}

function makeSoftSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.74)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

interface FlyAnim {
  startTheta: number;
  startPhi: number;
  startRadius: number;
  endTheta: number;
  endPhi: number;
  endRadius: number;
  arcApex: number;
  progress: number;
  duration: number;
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
  showClouds,
  realSunTime,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const calloutRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectElement);
  onSelectRef.current = onSelectElement;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const [calloutEl, setCalloutEl] = useState<TippingElement | null>(null);

  const sceneObjsRef = useRef<{
    overlayCanvas: HTMLCanvasElement;
    overlayTex: THREE.CanvasTexture;
    overlayMesh: THREE.Mesh;
    cloudMesh: THREE.Mesh;
    earthMat: THREE.ShaderMaterial;
    cloudMat: THREE.ShaderMaterial;
    atmoMat: THREE.ShaderMaterial;
    puffsPoints: THREE.Points;
    puffsMat: THREE.PointsMaterial;
    markerMeshes: Map<string, { pin: THREE.Mesh; ring: THREE.Mesh; halo: THREE.Mesh; el: TippingElement }>;
    flyAnim: FlyAnim | null;
    spherical: { theta: number; phi: number; radius: number };
  } | null>(null);

  // Initialize Three.js WebGL Scene once per globalState load
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.04, 120);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    container.appendChild(renderer.domElement);

    // 1. Color-Temperature Deep-Space Starfield (O/B/A/F/G/K/M spectral tints)
    const starGeo = new THREE.BufferGeometry();
    const starCount = 2200;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const palette: Array<[number, number, number]> = [
      [0.72, 0.84, 1.0],  // B-type blue-white
      [0.92, 0.95, 1.0],  // A-type white
      [1.0, 0.97, 0.90],  // F/G solar warm
      [1.0, 0.86, 0.68],  // K amber-gold
      [1.0, 0.76, 0.62],  // M soft coral
    ];
    for (let i = 0; i < starCount; i++) {
      const r = 20 + Math.random() * 34;
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const tint = palette[Math.floor(Math.random() * palette.length)];
      const bright = 0.45 + 0.55 * Math.pow(Math.random(), 2.0);
      starCol[i * 3] = tint[0] * bright;
      starCol[i * 3 + 1] = tint[1] * bright;
      starCol[i * 3 + 2] = tint[2] * bright;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.068,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Load embedded NASA Blue Marble, Black Marble, and Elevation Bump textures
    const loader = new THREE.TextureLoader();
    const dayTex = loader.load(EARTH_DAY_URI);
    const nightTex = loader.load(EARTH_NIGHT_URI);
    const bumpTex = loader.load(EARTH_BUMP_URI);
    dayTex.colorSpace = THREE.SRGBColorSpace;
    nightTex.colorSpace = THREE.SRGBColorSpace;
    dayTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    nightTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const initSunDir = getRealSolarDirection(realSunTime);

    // 2. Google-Earth-Grade GLSL Earth Surface Shader:
    //    Procedural normal-map relief perturbation + copper twilight terminator + Fresnel ocean specular
    const earthMat = new THREE.ShaderMaterial({
      uniforms: {
        dayTexture: { value: dayTex },
        nightTexture: { value: nightTex },
        bumpTexture: { value: bumpTex },
        sunDirection: { value: initSunDir.clone() },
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
          vec3 N0 = normalize(vNormalWorld);
          vec3 L = normalize(sunDirection);
          vec3 V = normalize(cameraPosition - vPosWorld);

          // Procedural tangent-space normal perturbation from elevation bump texture
          vec2 texel = vec2(1.0 / 2048.0, 1.0 / 1024.0);
          float hC = texture2D(bumpTexture, vUv).r;
          float hR = texture2D(bumpTexture, vUv + vec2(texel.x, 0.0)).r;
          float hU = texture2D(bumpTexture, vUv + vec2(0.0, texel.y)).r;
          vec3 up = abs(N0.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 T = normalize(cross(up, N0));
          vec3 B = cross(N0, T);
          float reliefScale = 2.6;
          vec3 N = normalize(N0 + (hC - hR) * reliefScale * T + (hC - hU) * reliefScale * B);

          float ndotlGeom = dot(N0, L);
          float ndotl = dot(N, L);
          float dayFactor = smoothstep(-0.18, 0.24, ndotlGeom);

          // Warm copper-gold twilight scattering band along the solar terminator
          float twilight = smoothstep(-0.22, -0.01, ndotlGeom) * (1.0 - smoothstep(0.01, 0.24, ndotlGeom));

          vec3 dayCol = texture2D(dayTexture, vUv).rgb;
          vec3 nightCol = texture2D(nightTexture, vUv).rgb * vec3(1.22, 0.94, 0.64);

          // Ocean mask + Fresnel specular sunlight glint
          float isOcean = 1.0 - smoothstep(0.015, 0.11, hC);
          float fresnel = pow(1.0 - max(dot(N0, V), 0.0), 3.6);
          vec3 H = normalize(L + V);
          float specBroad = pow(max(dot(N0, H), 0.0), 22.0) * 0.22;
          float specSharp = pow(max(dot(N0, H), 0.0), 96.0) * 0.42;
          float sunMask = smoothstep(0.0, 0.18, ndotlGeom);
          vec3 oceanSpec = vec3(0.86, 0.93, 1.0) * (specBroad + specSharp + fresnel * 0.16) * isOcean * sunMask;

          float diffuse = 0.20 + 0.90 * max(ndotl, 0.0);
          vec3 litDay = dayCol * diffuse + oceanSpec;
          vec3 litNight = dayCol * 0.11 + nightCol * 0.95;

          // Subtle Rayleigh limb brightening scaled by sunlight
          float rim = pow(1.0 - max(dot(N0, V), 0.0), 3.2);
          vec3 limbCol = mix(vec3(0.08, 0.16, 0.34), vec3(0.24, 0.58, 0.96), dayFactor);
          vec3 twilightCol = vec3(0.95, 0.42, 0.18) * twilight * (0.30 + 0.35 * rim);

          vec3 color = mix(litNight, litDay, dayFactor) + twilightCol + limbCol * rim * 0.34;
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });

    const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 96, 96), earthMat);
    scene.add(earthMesh);

    // 3. Procedural Drifting FBM Cloud Deck Sphere
    const cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        sunDirection: { value: initSunDir.clone() },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vNormalWorld;
        varying vec3 vPosLocal;
        void main() {
          vPosLocal = normalize(position);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 sunDirection;
        uniform float uTime;
        varying vec3 vNormalWorld;
        varying vec3 vPosLocal;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z
          );
        }

        float fbm(vec3 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.08 + vec3(1.7, 9.2, 4.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          // Subtle zonal wind drift + cyclonic domain warp
          vec3 p = vPosLocal * 3.4 + vec3(uTime * 0.009, 0.0, -uTime * 0.005);
          float q = fbm(p);
          float c = fbm(p + vec3(q * 1.4, -q * 0.9, q * 0.6));
          // Band cloud prevalence along ITCZ & mid-latitude storm tracks
          float lat = abs(vPosLocal.y);
          float bandBias = 0.06 * exp(-pow((lat - 0.05) / 0.18, 2.0)) + 0.08 * exp(-pow((lat - 0.65) / 0.22, 2.0));
          float alpha = smoothstep(0.54, 0.78, c + bandBias) * 0.42;
          if (alpha < 0.01) discard;

          float ndotl = dot(normalize(vNormalWorld), normalize(sunDirection));
          float dayLight = smoothstep(-0.20, 0.28, ndotl);
          float twi = smoothstep(-0.20, 0.0, ndotl) * (1.0 - smoothstep(0.0, 0.22, ndotl));
          vec3 cloudCol = mix(vec3(0.10, 0.15, 0.24), vec3(0.95, 0.97, 1.0), dayLight)
                        + vec3(0.92, 0.48, 0.22) * twi * 0.35;
          gl_FragColor = vec4(cloudCol, alpha * (0.28 + 0.72 * dayLight));
        }
      `,
    });
    const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS * 1.0055, 64, 64), cloudMat);
    cloudMesh.visible = showClouds;
    scene.add(cloudMesh);

    // Subtle Lat/Lon Graticule Lines
    const gratGroup = new THREE.Group();
    const gratMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.075 });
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

    // Dynamic Scientific Data Overlay Sphere (Bilinear-Smoothed Dispersion / Warming)
    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.width = 512;
    overlayCanvas.height = 256;
    const overlayTex = new THREE.CanvasTexture(overlayCanvas);
    overlayTex.minFilter = THREE.LinearFilter;
    overlayTex.magFilter = THREE.LinearFilter;
    const overlayMat = new THREE.MeshBasicMaterial({
      map: overlayTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const overlayMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS * 1.009, 72, 72), overlayMat);
    scene.add(overlayMesh);

    // 4. Sun-Aware Rayleigh Atmospheric Limb Scattering Halo
    const atmoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms: {
        sunDirection: { value: initSunDir.clone() },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vNormalWorld;
        varying vec3 vPosView;
        void main() {
          vNormalView = normalize(normalMatrix * normal);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vPosView = mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 sunDirection;
        varying vec3 vNormalView;
        varying vec3 vNormalWorld;
        varying vec3 vPosView;
        void main() {
          float rim = pow(max(0.67 - dot(vNormalView, normalize(-vPosView)), 0.0), 3.3);
          float ndotl = dot(normalize(vNormalWorld), normalize(sunDirection));
          float dayWeight = smoothstep(-0.32, 0.35, ndotl);
          float twiWeight = smoothstep(-0.26, 0.0, ndotl) * (1.0 - smoothstep(0.0, 0.28, ndotl));
          vec3 dayGlow = vec3(0.26, 0.66, 1.0);
          vec3 nightGlow = vec3(0.07, 0.18, 0.38);
          vec3 twiGlow = vec3(0.98, 0.46, 0.22);
          vec3 col = mix(nightGlow, dayGlow, dayWeight) + twiGlow * twiWeight * 0.42;
          gl_FragColor = vec4(col, 1.0) * rim * (0.38 + 0.72 * dayWeight);
        }
      `,
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS * 1.088, 64, 64), atmoMat));

    // 3D Volumetric Atmospheric Gas Puffs Layer
    const puffsGeo = new THREE.BufferGeometry();
    puffsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    puffsGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3), 3));
    const spriteTex = makeSoftSpriteTexture();
    const puffsMat = new THREE.PointsMaterial({
      size: 0.088,
      map: spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const puffsPoints = new THREE.Points(puffsGeo, puffsMat);
    puffsPoints.visible = false;
    scene.add(puffsPoints);

    // 11 Interactive 3D Tipping Hotspots on the Globe
    const markerMeshes = new Map<string, { pin: THREE.Mesh; ring: THREE.Mesh; halo: THREE.Mesh; el: TippingElement }>();
    const clickablePins: THREE.Object3D[] = [];
    const pinGeo = new THREE.SphereGeometry(0.021, 18, 18);
    const haloGeo = new THREE.SphereGeometry(0.036, 16, 16);

    for (const el of globalState.elements) {
      const pos = latLonToVec3(el.center_lat, el.center_lon, EARTH_RADIUS * 1.022);
      const col = tierColorHex(el.forecast.alert_tier);

      const pin = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: col }));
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

      const angRad = Math.min(0.24, Math.max(0.055, el.radius_km / 6371.0));
      const ringGeo = new THREE.RingGeometry(angRad * 0.89, angRad, 44);
      const ringMat = new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      const surfPos = latLonToVec3(el.center_lat, el.center_lon, EARTH_RADIUS * 1.013);
      ring.position.copy(surfPos);
      ring.lookAt(surfPos.clone().multiplyScalar(2.0));
      scene.add(ring);

      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        latLonToVec3(el.center_lat, el.center_lon, EARTH_RADIUS * 1.005),
        pos,
      ]);
      scene.add(new THREE.Line(stemGeo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.72 })));

      markerMeshes.set(el.id, { pin, ring, halo, el });
    }

    const spherical = { theta: 1.95, phi: 1.15, radius: 2.75 };
    const velocity = { theta: 0, phi: 0 };
    const stateObj = {
      overlayCanvas,
      overlayTex,
      overlayMesh,
      cloudMesh,
      earthMat,
      cloudMat,
      atmoMat,
      puffsPoints,
      puffsMat,
      markerMeshes,
      flyAnim: null as FlyAnim | null,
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
      stateObj.flyAnim = null;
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
          spherical.radius = THREE.MathUtils.clamp(spherical.radius * factor, 1.42, 4.6);
        }
        pinchDist = d;
        return;
      }

      if (!isDragging) return;
      const dx = e.clientX - lastPos.x;
      const dy = e.clientY - lastPos.y;
      lastPos = { x: e.clientX, y: e.clientY };
      const speed = 0.0044 * (spherical.radius / 2.6);
      spherical.theta -= dx * speed;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - dy * speed, 0.14, Math.PI - 0.14);
      velocity.theta = -dx * speed * 0.34;
      velocity.phi = -dy * speed * 0.34;
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) pinchDist = 0;
      if (isDragging) {
        isDragging = false;
        const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (moved < 6) {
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
      stateObj.flyAnim = null;
      spherical.radius = THREE.MathUtils.clamp(spherical.radius * (1 + e.deltaY * 0.00085), 1.42, 4.6);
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

    // Animation loop with cubic altitude-arc fly-to & 2D horizon-culled callout projection
    let animId = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const camDir = new THREE.Vector3();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      cloudMat.uniforms.uTime.value = elapsed;

      if (stateObj.flyAnim) {
        const anim = stateObj.flyAnim;
        anim.progress = Math.min(1, anim.progress + dt / anim.duration);
        // Smooth cubic easeInOut
        const t = anim.progress;
        const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        spherical.theta = anim.startTheta + (anim.endTheta - anim.startTheta) * ease;
        spherical.phi = anim.startPhi + (anim.endPhi - anim.startPhi) * ease;
        // Ballistic altitude arc mid-flight like Google Earth
        const arcLift = Math.sin(Math.PI * t) * anim.arcApex;
        spherical.radius = anim.startRadius + (anim.endRadius - anim.startRadius) * ease + arcLift;
        if (anim.progress >= 1) stateObj.flyAnim = null;
      } else if (!isDragging) {
        spherical.theta += velocity.theta + (autoRotateRef.current ? 0.0011 : 0);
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
        const speed = el.forecast.alert_tier === 'CRITICAL' ? 3.8 : el.forecast.alert_tier === 'WARNING' ? 2.6 : 1.7;
        const scale = 1.0 + 0.30 * Math.sin(elapsed * speed + el.center_lon);
        halo.scale.setScalar(scale);
      });

      // Project selected marker into 2D viewport coordinates with horizon culling
      const pill = calloutRef.current;
      const curSelId = selectedIdRef.current;
      if (pill && curSelId && markerMeshes.has(curSelId)) {
        const { pin } = markerMeshes.get(curSelId)!;
        projVec.copy(pin.position);
        camDir.copy(camera.position).normalize();
        const frontDot = projVec.clone().normalize().dot(camDir);
        if (frontDot > 0.12) {
          projVec.project(camera);
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          const rawSx = (projVec.x * 0.5 + 0.5) * w;
          const sx = Math.max(96, Math.min(w - 96, rawSx));
          const sy = Math.max(76, (-projVec.y * 0.5 + 0.5) * h);
          pill.style.left = `${sx.toFixed(1)}px`;
          pill.style.top = `${sy.toFixed(1)}px`;
          pill.style.opacity = Math.min(1, (frontDot - 0.12) * 3.5).toFixed(2);
        } else {
          pill.style.opacity = '0';
        }
      } else if (pill) {
        pill.style.opacity = '0';
      }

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

  // Toggle Cloud Deck & Real-Time Solar Ephemeris dynamically
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;
    objs.cloudMesh.visible = showClouds;
    const sun = getRealSolarDirection(realSunTime);
    objs.earthMat.uniforms.sunDirection.value.copy(sun);
    objs.cloudMat.uniforms.sunDirection.value.copy(sun);
    objs.atmoMat.uniforms.sunDirection.value.copy(sun);
  }, [showClouds, realSunTime]);

  // Cubic Altitude-Arc Fly-To when selected element changes
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs || !selectedId) return;
    const entry = objs.markerMeshes.get(selectedId);
    if (!entry) return;
    const { el } = entry;
    setCalloutEl(el);

    const v = latLonToVec3(el.center_lat, el.center_lon, 1.0);
    const endPhi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(v.y, -1, 1)), 0.25, Math.PI - 0.25);
    const rawEndTheta = Math.atan2(v.x, v.z);
    // Shortest angular path around azimuth
    let dTheta = ((rawEndTheta - objs.spherical.theta + Math.PI) % (2 * Math.PI)) - Math.PI;
    if (dTheta < -Math.PI) dTheta += 2 * Math.PI;
    const endTheta = objs.spherical.theta + dTheta;
    const endRadius = layerMode === 'dispersion' || layerMode === 'dual' ? 2.42 : 2.18;
    const angularDist = Math.hypot(dTheta, endPhi - objs.spherical.phi);

    objs.flyAnim = {
      startTheta: objs.spherical.theta,
      startPhi: objs.spherical.phi,
      startRadius: objs.spherical.radius,
      endTheta,
      endPhi,
      endRadius,
      arcApex: Math.min(0.65, angularDist * 0.24),
      progress: 0,
      duration: Math.max(0.65, Math.min(1.25, 0.55 + angularDist * 0.30)),
    };

    objs.markerMeshes.forEach(({ pin, ring }, id) => {
      const isSel = id === selectedId;
      pin.scale.setScalar(isSel ? 1.55 : 1.0);
      (ring.material as THREE.MeshBasicMaterial).opacity = isSel ? 0.94 : 0.36;
    });
  }, [selectedId, layerMode]);

  // Update Bilinear-Smoothed Overlay Texture & 3D Atmospheric Puffs
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;

    const { overlayCanvas, overlayTex, overlayMesh, puffsPoints, puffsMat } = objs;
    const ctx = overlayCanvas.getContext('2d')!;
    const W = overlayCanvas.width;
    const H = overlayCanvas.height;
    ctx.clearRect(0, 0, W, H);

    objs.markerMeshes.forEach(({ halo, el }) => {
      const cdfVal = el.forecast.quarterly_forecast.cdf[Math.min(forecastQuarterIdx, el.forecast.quarterly_forecast.cdf.length - 1)] || 0;
      (halo.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.52 * cdfVal;
    });

    const selectedEl = globalState.elements.find((e) => e.id === selectedId) || globalState.elements[0];

    if (layerMode === 'risk') {
      puffsPoints.visible = false;
      overlayMesh.visible = true;
      for (const el of globalState.elements) {
        const cdfArr = el.forecast.quarterly_forecast.cdf;
        const prob = cdfArr[Math.min(forecastQuarterIdx, cdfArr.length - 1)] || 0;
        if (prob < 0.02) continue;
        const x = ((el.center_lon + 180) / 360) * W;
        const y = ((90 - el.center_lat) / 180) * H;
        const rPx = Math.max(14, (el.radius_km / 6371) * (H / Math.PI) * 1.4);
        const [r, g, b] = infernoColor(0.25 + 0.72 * prob);
        const alpha = 0.18 + 0.46 * Math.sqrt(prob);
        const grad = ctx.createRadialGradient(x, y, 1, x, y, rPx);
        grad.addColorStop(0, `rgba(${r},${g},${b},${alpha.toFixed(2)})`);
        grad.addColorStop(0.55, `rgba(${r},${g},${b},${(alpha * 0.42).toFixed(2)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, rPx, 0, Math.PI * 2);
        ctx.fill();
      }
      overlayTex.needsUpdate = true;
      return;
    }

    if (layerMode === 'temperature' || layerMode === 'dual') {
      overlayMesh.visible = true;
      const pat = globalState.spatial_warming_pattern.pattern;
      const baseT = globalState.manifest.trailing_5yr_global_dT_pi_C ?? globalState.manifest.latest_global_dT_pi_C;
      const marginalArr = selectedEl?.climate_impact.delta_T_global_C || [];
      const marginalT = marginalArr[Math.min(impactYearIdx, marginalArr.length - 1)] || 0;
      const effGlobalT = baseT + marginalT * 6.0;

      const img = ctx.createImageData(W, H);
      for (let py = 0; py < H; py++) {
        const latNorm = 1.0 - py / (H - 1);
        for (let px = 0; px < W; px++) {
          const pVal = sampleBilinear(pat, latNorm, px / W);
          const localDT = effGlobalT * pVal;
          const norm = Math.max(0, Math.min(1, (localDT - 0.6) / 4.8));
          const [r, g, b] = infernoColor(norm);
          const idx = (py * W + px) * 4;
          img.data[idx] = r;
          img.data[idx + 1] = g;
          img.data[idx + 2] = b;
          img.data[idx + 3] = Math.round((layerMode === 'dual' ? 92 : 150) * (0.24 + 0.76 * norm));
        }
      }
      ctx.putImageData(img, 0, 0);
      overlayTex.needsUpdate = true;
    }

    const disp = activeDispersion || selectedEl?.dispersion;
    if ((layerMode === 'dispersion' || layerMode === 'dual') && disp && disp.snapshots.length > 0) {
      const snap = disp.snapshots[Math.min(dispersionDayIdx, disp.snapshots.length - 1)];

      if (layerMode === 'dispersion') {
        overlayMesh.visible = true;
        const grid = snap.col_grid;
        const peak = Math.max(snap.peak_sfc * 0.55, snap.mean_col * 3.2, 1e-4);
        const img = ctx.createImageData(W, H);
        for (let py = 0; py < H; py++) {
          const latNorm = 1.0 - py / (H - 1);
          for (let px = 0; px < W; px++) {
            const val = sampleBilinear(grid, latNorm, px / W);
            const norm = Math.min(1, Math.log1p((val / peak) * 14) / Math.log1p(14));
            if (norm > 0.025) {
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

      const puffs = snap.puffs;
      if (puffs.length > 0) {
        const positions = new Float32Array(puffs.length * 3);
        const colors = new Float32Array(puffs.length * 3);
        for (let i = 0; i < puffs.length; i++) {
          const [lat, lon, altKm] = puffs[i];
          const r = EARTH_RADIUS * (1.018 + Math.min(altKm, 18) * 0.0056);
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
        puffsMat.size = Math.min(0.14, 0.068 + dispersionDayIdx * 0.009);
        puffsPoints.visible = true;
      } else {
        puffsPoints.visible = false;
      }
    } else {
      puffsPoints.visible = false;
    }
  }, [globalState, selectedId, layerMode, forecastQuarterIdx, dispersionDayIdx, impactYearIdx, activeDispersion]);

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div ref={mountRef} className="globe-viewport" aria-label="Interactive 3D Earth Greenhouse Gas Observatory" />
      <div ref={calloutRef} className="globe-callout-pill" style={{ opacity: 0 }} aria-hidden="true">
        {calloutEl && (
          <>
            <div className="globe-callout-name">{calloutEl.short_name}</div>
            <div className="globe-callout-meta">
              {calloutEl.forecast.alert_tier} &bull; BMA 10y {(calloutEl.forecast.prob_10yr * 100).toFixed(1)}% &bull; {calloutEl.primary_gas}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
