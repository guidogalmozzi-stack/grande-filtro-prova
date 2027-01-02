// Progetto Mech - disegno della scena con three.js (WebGL).
import * as THREE from '../vendor/three.module.js';
import { N, CHASSIS, BUILDINGS, HARV, HIGH_RANGE, WEAPONS, design, lookOf, gunOf, isTurret } from './sim.js';
import { HQ_CLOAK } from './albero.js';
import * as GFX from './gfx.js';
import { Terrain, MARGIN, FLY, SEA_Y } from './terrain.js';

const REACH_N = 180; // spicchi della zona di tiro
const TILT = (52 * Math.PI) / 180; // inclinazione della visuale
const FWD = new THREE.Vector3(1, 0, -1).normalize(); // "in alto" sullo schermo
const RIGHT = new THREE.Vector3(1, 0, 1).normalize(); // "a destra" sullo schermo
const _m1 = new THREE.Matrix4(),
  _m2 = new THREE.Matrix4(),
  _m3 = new THREE.Matrix4(),
  _m4 = new THREE.Matrix4();
const _v1 = new THREE.Vector3(),
  _v2 = new THREE.Vector3(),
  _v3 = new THREE.Vector3(),
  _q1 = new THREE.Quaternion(),
  _e1 = new THREE.Euler(),
  _one = new THREE.Vector3(1, 1, 1);
const hex3 = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const TEAM_LIN = GFX.TEAM_COLORS.map((h) => {
  const c = new THREE.Color(h);
  return [c.r, c.g, c.b];
});
const WHITE_LIN = [1, 1, 1];
export function setTeamColor(t, hex) {
  GFX.setTeamColor(t, hex);
  const c = new THREE.Color(hex);
  TEAM_LIN[t] = [c.r, c.g, c.b];
}

// ---- piccoli aiuti per le matrici (senza creare oggetti a ogni fotogramma)
function mBase(out, x, y, z, ry) {
  out.makeRotationY(ry);
  out.elements[12] = x;
  out.elements[13] = y;
  out.elements[14] = z;
  return out;
}
function mLocal(out, base, x, y, z, rz, s) {
  // base * T(x,y,z) * Rz(rz) * S(s)
  _m4.makeRotationZ(rz);
  const e = _m4.elements;
  if (s !== 1) {
    for (let i = 0; i < 12; i++) e[i] *= s;
  }
  e[12] = x;
  e[13] = y;
  e[14] = z;
  return out.multiplyMatrices(base, _m4);
}

// gruppo di copie dello stesso pezzo, disegnate in una sola chiamata
class Inst {
  constructor(scene, geo, mat, cap, shadow = true, colored = true) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.cap = cap;
    this.n = 0;
    if (colored) {
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }
  begin() {
    this.n = 0;
  }
  add(m, col) {
    if (this.n >= this.cap) return;
    this.mesh.instanceMatrix.array.set(m.elements, this.n * 16);
    if (col && this.mesh.instanceColor) {
      const a = this.mesh.instanceColor.array,
        i = this.n * 3;
      a[i] = col[0];
      a[i + 1] = col[1];
      a[i + 2] = col[2];
    }
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}


const MINE_S = new THREE.Vector3(1.3, 1.3, 1.3);
const PIECES = [[-0.3, 0.5, 0], [0.05, 0.42, 0.42], [0.05, 0.42, -0.42], [0, 0.85, 0]];
const MECH_M = Array.from({ length: 16 }, () => new THREE.Matrix4());
const _mL = new THREE.Matrix4(),
  _mK = new THREE.Matrix4();
// Zampa a due segmenti: attaccata al corpo, piede a terra che avanza e si alza seguendo il passo.
function spiderLeg(base, a, d, phase, mv, H, out, o) {
  const s = d.s,
    L1 = GFX.LEG_L1 * s,
    L2 = GFX.LEG_L2 * s * 1.15,
    S = 0.42 * s,
    q = (phase - 0.5) * 2,
    fx = (phase < 0.5 ? S * (0.5 - 2 * phase) : S * (q - 0.5)) * mv,
    fy = (phase < 0.5 ? 0 : Math.sin(q * Math.PI) * 0.18 * s) * mv,
    ax = Math.cos(a) * 0.26 * s,
    az = Math.sin(a) * 0.26 * s,
    dx = Math.cos(a) * 0.78 * s + fx - ax,
    dz = Math.sin(a) * 0.78 * s - az;
  _mL.makeRotationY(-Math.atan2(dz, dx)).setPosition(ax, H, az);
  _mK.multiplyMatrices(base, _mL);
  const h = fy + 0.03 - H,
    dist = Math.hypot(dx, dz),
    D = Math.min(Math.hypot(dist, h), (L1 + L2) * 0.985),
    al = Math.atan2(dist, -h),
    A = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)))),
    p1 = al + A,
    kx = Math.sin(p1) * L1,
    ky = -Math.cos(p1) * L1;
  mLocal(out[o], _mK, 0, 0, 0, p1, s);
  mLocal(out[o + 1], _mK, kx, ky, 0, Math.atan2(dist - kx, -(h - ky)), s * 1.12);
}
const LEG_A = [0.75, -0.75, 2.4, -2.4];
// Posizioni dei pezzi: 0 parte sotto, 7 busto con le armi, da 8 in poi ruote oppure zampe (coscia e stinco).
function mechMatrices(out, x, z, dir, aim, ch, phase, mv, recoil, bob, y0 = 0) {
  const d = GFX.MECH_DIM[ch];
  mBase(_m1, x, y0, z, -dir);
  mBase(_m2, x, y0, z, -aim);
  if (ch === 'volante') {
    // si inclina in avanti quando avanza
    mLocal(out[0], _m1, 0, d.hipY + bob * 5, 0, -0.16 * mv, 1);
    mLocal(out[7], _m2, -recoil * 0.09, d.hipY + 0.07 + bob * 5, 0, recoil * 0.05, 1);
    return;
  }
  const H = d.hipY + (d.legs ? Math.abs(Math.sin(phase * Math.PI * 2)) * 0.035 * mv + bob : Math.sin(phase * Math.PI * 4) * 0.012 * mv);
  mLocal(out[0], _m1, 0, H, 0, 0, 1);
  if (d.legs) LEG_A.forEach((a, i) => spiderLeg(_m1, a, d, (phase + (i === 0 || i === 3 ? 0 : 0.5)) % 1, mv, H, out, 8 + i * 2));
  else if (d.wh) {
    let o = 8;
    for (const [wx, wz, r] of d.wh) for (const sd of [-1, 1]) mLocal(out[o++], _m1, wx, r, wz * sd, -phase * Math.PI * 2, r);
  }
  mLocal(out[7], _m2, -recoil * 0.09, H + 0.1 * d.s, 0, recoil * 0.05, 1);
}
const wheelsOf = (ch) => (GFX.MECH_DIM[ch].wh ? GFX.MECH_DIM[ch].wh.length * 2 : 0);

export class Renderer {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    const r = (this.r = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(0x1f6f66);
    this.quality = 0;
    this.dpr = 1;
    this.w = 1;
    this.h = 1;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 2, 1, 300);
    this.cam = { x: 14, z: 14, dist: 27, shake: 0 };
    this.time = 0;
    this.lost = false;
    canvasEl.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      if (this.onContext) this.onContext(false);
    });
    canvasEl.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      if (this.onContext) this.onContext(true);
    });

    // luci: sole caldo con ombre + luce diffusa del cielo
    this.hemi = new THREE.HemisphereLight(0xe2ebff, 0xc08a58, 1.0);
    this.scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(0xffeccb, 3.9));
    this.sunDir = new THREE.Vector3(-0.42, 1.0, -0.62).normalize();
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    this.scene.add(sun);
    this.scene.add(sun.target);

    // ---- nebbia di guerra: una piccola immagine N x N letta da tutti i materiali
    this.shared = {
      uFog: { value: null },
      uN: { value: N },
      uG: { value: N + MARGIN * 2 },
      uT: { value: 0 },
      uFogOn: { value: 1 },
      uMacro: { value: null },
      uMask: { value: null },
      uMaskOn: { value: 0 },
    };

    this._gridTextures();
    this.matFx = this._material('fx'); // pezzi con colore di squadra e parti luminose
    // vetro azzurro del quartier generale nascosto: prima si segna la profondità, poi si disegna solo la faccia davanti
    this.shared.uCloak = { value: 0 };
    this.matCloak = this._material('cloak');
    this.matCloak.transparent = true;
    this.matCloak.depthWrite = false;
    this.matCloak.depthFunc = THREE.LessEqualDepth;
    this.matCloakZ = this._material('cloak');
    this.matCloakZ.transparent = true;
    this.matCloakZ.colorWrite = false;
    this.matPlain = this._material('plain'); // detriti
    this.matRock = this._material('plain'); // rocce (prendono la tinta della mappa)
    this.matWater = this._material('water');
    this._buildWorld();
    this._buildPools();
    this._buildOverlays();
    this._buildPreview();
    this.units = new Map(); // stato grafico per unità (passo, rinculo...)
    this.selection = new Set();
    this.ghost = null;
    this.markers = [];
    this.scorch = [];
    this.bFx = new Map();
    this.sim = null;
    this.player = 0;
    this.fogEnabled = true;
    this.mapId = '';
    this.focus = [];
    this.guideRing = null;
    this.onSound = null;
    this.onPopup = null;
  }

  // immagini N x N della nebbia e della zona edificabile: si rifanno quando cambia la grandezza della mappa
  _gridTextures() {
    if (this.gridN === N) return;
    this.gridN = N;
    if (this.fogTex) {
      this.fogTex.dispose();
      this.maskTex.dispose();
    }
    const tex = (data) => {
      const t = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    };
    this.fogData = new Uint8Array(N * N).fill(255);
    this.fogCur = new Float32Array(N * N).fill(255);
    this.fogTex = tex(this.fogData);
    this.maskData = new Uint8Array(N * N);
    this.maskTex = tex(this.maskData);
    const S = this.shared;
    S.uFog.value = this.fogTex;
    S.uMask.value = this.maskTex;
    S.uN.value = N;
    S.uG.value = N + MARGIN * 2;
  }

  _material(kind) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this._patch(m, kind);
    return m;
  }
  _patch(m, kind) {
    const shared = this.shared,
      cloak = kind === 'cloak',
      fx = kind === 'fx' || cloak,
      ground = kind === 'ground',
      water = kind === 'water';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFog = shared.uFog;
      sh.uniforms.uFogOn = shared.uFogOn;
      sh.uniforms.uN = shared.uN;
      sh.uniforms.uG = shared.uG;
      if (water || cloak) sh.uniforms.uT = shared.uT;
      if (cloak) sh.uniforms.uCloak = shared.uCloak;
      if (ground) {
        sh.uniforms.uMacro = shared.uMacro;
        sh.uniforms.uMask = shared.uMask;
        sh.uniforms.uMaskOn = shared.uMaskOn;
      }
      let v =
        'uniform float uN;\nuniform float uG;\nuniform sampler2D uFog;\nuniform float uFogOn;\nvarying vec2 vFogUv;\n' +
        (fx ? 'attribute vec2 aFx;\nvarying float vGlow;\n' : '') +
        (cloak ? 'varying float vHigh;\n' : '') +
        (ground ? 'varying vec2 vMacroUv;\n' : '') +
        sh.vertexShader;
      if (fx)
        v = v.replace(
          '#include <color_vertex>',
          'vColor = vec4(color.rgb, 1.0);\n#ifdef USE_INSTANCING_COLOR\n vColor.rgb = mix(color.rgb, instanceColor.rgb, aFx.x);\n#endif\n vGlow = aFx.y;',
        );
      v = v.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n vec4 fwp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n fwp = instanceMatrix * fwp;\n#endif\n fwp = modelMatrix * fwp;\n vFogUv = fwp.xz / uN;' +
          (cloak ? '\n vHigh = fwp.y;' : '') +
          // dove non si è mai stati tutto è piatto: rocce e alture non devono spuntare dal nero
          '\n if (uFogOn > 0.5) { fwp.y *= smoothstep(0.02, 0.35, textureLod(uFog, vFogUv, 0.0).r);\n gl_Position = projectionMatrix * viewMatrix * fwp; }' +
          (ground
            ? '\n vMacroUv = (fwp.xz + ' + MARGIN.toFixed(1) + ') / uG;'
            : ''),
      );
      let f =
        'uniform float uN;\nuniform float uT;\nuniform sampler2D uFog;\nuniform float uFogOn;\nvarying vec2 vFogUv;\n' +
        (fx ? 'varying float vGlow;\n' : '') +
        (cloak ? 'uniform float uCloak;\nvarying float vHigh;\n' : '') +
        (ground
          ? 'uniform sampler2D uMacro;\nuniform sampler2D uMask;\nuniform float uMaskOn;\nvarying vec2 vMacroUv;\n'
          : '') +
        sh.fragmentShader;
      if (fx)
        f = f.replace(
          '#include <opaque_fragment>',
          'outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.2, vGlow);\n#include <opaque_fragment>',
        );
      if (ground)
        f = f.replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n diffuseColor.rgb *= texture2D(uMacro, vMacroUv).rgb * 2.0;',
        );
      if (water)
        // increspature che scorrono, con creste chiare
        f = f.replace(
          '#include <map_fragment>',
          [
            '#include <map_fragment>',
            '{ vec2 w = vFogUv * uN;',
            '  float r = sin(w.x * 1.3 + uT * 0.9 + sin(w.y * 0.9 + uT * 0.6) * 1.4) * sin(w.y * 1.6 - uT * 0.7 + sin(w.x * 0.7) * 1.3);',
            '  diffuseColor.rgb *= 0.84 + 0.3 * smoothstep(-0.3, 0.9, r);',
            '  diffuseColor.rgb += smoothstep(0.86, 0.93, r) * 0.22; }',
          ].join('\n'),
        );
      f = f.replace(
        '#include <dithering_fragment>',
        [
          '{ float fv = max(texture2D(uFog, vFogUv).r, 1.0 - uFogOn);',
          '  vec3 cV = gl_FragColor.rgb; float lum = dot(cV, vec3(0.3, 0.5, 0.2));',
          '  vec3 cE = mix(cV, vec3(lum) * vec3(0.86, 0.9, 1.0), 0.45) * 0.72;',
          // mai esplorato: nero pieno, non si intuisce nemmeno la forma del terreno
          '  vec3 cU = vec3(0.0);',
          '  gl_FragColor.rgb = fv < 0.5 ? mix(cU, cE, fv * 2.0) : mix(cE, cV, fv * 2.0 - 1.0); }',
          // nascosto: quasi trasparente e azzurro, con una riga di luce che sale
          cloak
            ? [
                '{ float l = dot(gl_FragColor.rgb, vec3(0.3, 0.5, 0.2));',
                '  float band = smoothstep(0.86, 1.0, 1.0 - abs(fract(vHigh * 0.28 - uT * 0.35) - 0.5) * 2.0);',
                '  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.0, 0.24, 0.4) + l * vec3(0.8, 1.25, 1.35) + band * 0.5, uCloak);',
                '  gl_FragColor.a = mix(1.0, 0.42 + band * 0.35, uCloak); }',
              ].join('\n')
            : '',
          // mentre si costruisce: verde tenue dove si può, il resto in penombra
          ground
            ? [
                'if (uMaskOn > 0.5) { float mk = smoothstep(0.35, 0.65, texture2D(uMask, vFogUv).r);',
                '  vec2 gr = abs(fract(vFogUv * uN) - 0.5); float line = smoothstep(0.44, 0.5, max(gr.x, gr.y));',
                '  vec3 okC = gl_FragColor.rgb * vec3(0.62, 1.0, 0.68) + vec3(0.02, 0.16, 0.05) + line * vec3(0.05, 0.16, 0.08);',
                '  gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.5, okC, mk); }',
              ].join('\n')
            : '',
          '#include <dithering_fragment>',
        ].join('\n'),
      );
      sh.vertexShader = v;
      sh.fragmentShader = f;
    };
    m.customProgramCacheKey = () => 'pm-' + kind;
  }

  _buildWorld() {
    const sc = this.scene;
    // terreno, pareti e acqua: la forma arriva con la mappa (_buildMap)
    const gm = new THREE.MeshLambertMaterial({ map: GFX.groundDetailTexture() });
    this._patch(gm, 'ground');
    this.ground = new THREE.Mesh(new THREE.BufferGeometry(), gm);
    this.ground.receiveShadow = true;
    this.cliff = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshLambertMaterial({ color: 0x4a3a30 }),
    );
    for (const m of [this.ground, this.cliff]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      sc.add(m);
    }
    const sea = (this.sea = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshLambertMaterial({ color: 0x2c9a8b }),
    ));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(N / 2, -5, N / 2);
    sea.matrixAutoUpdate = false;
    sea.updateMatrix();
    sc.add(sea);
    this.land = []; // pezzi del terreno che cambiano con la mappa
    this.crystalBase = null;
  }

  _buildPools() {
    const sc = this.scene,
      fx = this.matFx;
    const legs = GFX.legGeometries();
    this.pThigh = new Inst(sc, legs.thigh, fx, 160);
    this.pShin = new Inst(sc, legs.shin, fx, 160);
    this.pWheel = new Inst(sc, legs.wheel, fx, 240);
    this.legGeo = legs;
    this.pHip = {};
    this.hipGeo = {};
    for (const ch in CHASSIS) {
      this.hipGeo[ch] = GFX.mechHip(ch);
      this.pHip[ch] = new Inst(sc, this.hipGeo[ch], fx, 48);
    }
    this.pUpper = {};
    this.upperGeo = {};
    this.harvGeo = GFX.harvesterGeometry();
    this.cargoGeo = GFX.harvesterCargo();
    this.pHarv = new Inst(sc, this.harvGeo, fx, 24);
    this.pCargo = new Inst(sc, this.cargoGeo, fx, 24, false);
    this.bModels = GFX.buildingModels();
    this.pB = {};
    for (const t in this.bModels) {
      const M = this.bModels[t];
      this.pB[t] = {
        body: new Inst(sc, M.body, fx, 24),
        parts: M.parts.map((p) => new Inst(sc, p.geo, fx, 24)),
      };
    }
    // le stesse forme del quartier generale, in versione nascosta
    this.pC = {};
    for (const t in this.bModels)
      if (t.startsWith('centro')) {
        const M = this.bModels[t],
          pair = (geo) =>
            [this.matCloakZ, this.matCloak].map((m, i) => {
              const q = new Inst(sc, geo, m, 4, false);
              q.mesh.renderOrder = 2 + i;
              return q;
            });
        this.pC[t] = [M.body, ...M.parts.map((p) => p.geo)].map(pair);
      }
    this.eyes = this._eyeSprites();
    this.pProj = new Inst(sc, GFX.projectileGeometry(), fx, 64, false, false);
    this.pFlag = new Inst(sc, GFX.flagGeometry(), fx, 12);
    this.pMine = new Inst(sc, GFX.mineGeometry(), fx, 300, false);
    this.crystalGeo = GFX.crystalGeometry();
    this.pCrystal = null;
    // detriti delle esplosioni
    const dg = new THREE.BoxGeometry(1, 1, 1);
    dg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(24 * 3).fill(1), 3));
    this.pDebris = new Inst(sc, dg, this.matPlain, 96, true, true);
    this.debris = [];
    for (let i = 0; i < 96; i++)
      this.debris.push({
        on: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        wx: 0,
        wy: 0,
        s: 0.1,
        life: 0,
        col: WHITE_LIN,
      });
  }
  // l'occhio sopra il quartier generale invisibile: barrato e azzurro se è nascosto, aperto e rosso se è scoperto
  _eyeSprites() {
    return [true, false].map((shut) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d'),
        col = shut ? '#7fe9ff' : '#ff6a50';
      g.fillStyle = 'rgba(8,16,28,0.82)';
      g.beginPath();
      g.arc(64, 64, 58, 0, 7);
      g.fill();
      g.strokeStyle = g.fillStyle = col;
      g.lineWidth = 6;
      g.stroke();
      g.lineWidth = 8;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(26, 64);
      g.quadraticCurveTo(64, 24, 102, 64);
      g.quadraticCurveTo(64, 104, 26, 64);
      g.closePath();
      g.stroke();
      g.beginPath();
      g.arc(64, 64, 12, 0, 7);
      g.fill();
      if (shut) {
        g.strokeStyle = '#0a1420';
        g.lineWidth = 18;
        for (let i = 0; i < 2; i++) {
          g.beginPath();
          g.moveTo(34, 96);
          g.lineTo(94, 32);
          g.stroke();
          g.strokeStyle = col;
          g.lineWidth = 8;
        }
      }
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true }));
      s.visible = false;
      s.renderOrder = 20;
      this.scene.add(s);
      return s;
    });
  }
  upperPool(ch, wp) {
    const k = ch + ':' + wp;
    if (!this.pUpper[k]) {
      this.upperGeo[k] = GFX.mechUpper(ch, wp);
      this.pUpper[k] = new Inst(this.scene, this.upperGeo[k], this.matFx, 44);
    }
    return this.pUpper[k];
  }

  _buildOverlays() {
    const sc = this.scene;
    // ---- segni sul terreno
    const DC = (this.DC = 320);
    const dg = new THREE.InstancedBufferGeometry();
    dg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3),
    );
    dg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    dg.setIndex([0, 2, 1, 0, 3, 2]);
    this.dPos = new THREE.InstancedBufferAttribute(new Float32Array(DC * 4), 4);
    this.dCol = new THREE.InstancedBufferAttribute(new Float32Array(DC * 4), 4);
    this.dCell = new THREE.InstancedBufferAttribute(new Float32Array(DC * 4), 4); // casella, altezza, pendenze
    for (const a of [this.dPos, this.dCol, this.dCell]) a.setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute('aPos', this.dPos);
    dg.setAttribute('aCol', this.dCol);
    dg.setAttribute('aCell', this.dCell);
    const dm = new THREE.ShaderMaterial({
      uniforms: { tex: { value: GFX.decalAtlas() } },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 aPos; attribute vec4 aCol; attribute vec4 aCell; varying vec2 vUv; varying vec4 vCol; varying vec3 vR;
        void main(){ float c = cos(aPos.w), s = sin(aPos.w); vec2 p = position.xz * aPos.z; p = vec2(p.x*c - p.y*s, p.x*s + p.y*c);
          gl_Position = projectionMatrix * viewMatrix * vec4(aPos.x + p.x, aCell.y + 0.04 + aCell.x * 0.004 + p.x * aCell.z + p.y * aCell.w, aPos.y + p.y, 1.0);
          vec2 cell = vec2(mod(aCell.x, 4.0), floor(aCell.x / 4.0)); vUv = vec2((uv.x + cell.x) * 0.25, (uv.y + 1.0 - cell.y) * 0.5); vCol = aCol;
          vR = vec3(position.xz * aPos.z, abs(aCell.x - 4.0) < 0.5 ? aPos.z * 0.5 - 0.25 : 0.0); }`,
      // vR.z > 0: cerchio della gittata, calcolato in metri così la linea resta sottile a ogni distanza
      fragmentShader: `uniform sampler2D tex; varying vec2 vUv; varying vec4 vCol; varying vec3 vR; void main(){ float a = texture2D(tex, vUv).a;
        if (vR.z > 0.0) { float d = length(vR.xy) - vR.z, n = floor(vR.z * 5.0);
          float dash = smoothstep(0.0, 0.08, abs(fract(atan(vR.y, vR.x) / 6.28318 * n) - 0.5) - 0.16);
          a = max(d < 0.0 ? 0.07 : 0.0, (1.0 - smoothstep(0.05, 0.1, abs(d))) * dash); }
        a *= vCol.a; if (a < 0.01) discard; gl_FragColor = vec4(vCol.rgb, a); }`,
    });
    this.decals = new THREE.Mesh(dg, dm);
    this.decals.frustumCulled = false;
    this.decals.renderOrder = 1;
    sc.add(this.decals);
    // zona di tiro (una sola per volta)
    const rg = (this.reachGeo = new THREE.BufferGeometry());
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(REACH_N * 9 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    rg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(REACH_N * 9 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    this.reachR = new Float32Array(REACH_N);
    this.reachMesh = new THREE.Mesh(
      rg,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `attribute vec4 color; varying vec4 vC; void main(){ vC = color; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec4 vC; void main(){ gl_FragColor = vC; }`,
      }),
    );
    this.reachMesh.frustumCulled = false;
    this.reachMesh.visible = false;
    this.reachMesh.renderOrder = 1;
    sc.add(this.reachMesh);
    this.dN = 0;

    // ---- particelle (sbuffi di fumo e polvere, bagliori, scintille)
    const PC = (this.PC = 720);
    const pg = new THREE.InstancedBufferGeometry();
    pg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
    );
    pg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    pg.setIndex([0, 1, 2, 0, 2, 3]);
    this.pPos = new THREE.InstancedBufferAttribute(new Float32Array(PC * 4), 4);
    this.pCol = new THREE.InstancedBufferAttribute(new Float32Array(PC * 4), 4);
    this.pMisc = new THREE.InstancedBufferAttribute(new Float32Array(PC * 3), 3);
    for (const a of [this.pPos, this.pCol, this.pMisc]) a.setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute('aPos', this.pPos);
    pg.setAttribute('aCol', this.pCol);
    pg.setAttribute('aMisc', this.pMisc);
    const premul = {
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    };
    const pm = new THREE.ShaderMaterial({
      uniforms: { tex: { value: GFX.particleAtlas() } },
      ...premul,
      vertexShader: `attribute vec4 aPos; attribute vec4 aCol; attribute vec3 aMisc; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main(){ vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0); float c = cos(aMisc.y), s = sin(aMisc.y);
          mv.xy += vec2(position.x*c - position.y*s, position.x*s + position.y*c) * aPos.w; gl_Position = projectionMatrix * mv;
          vUv = vec2((uv.x + aMisc.x) * 0.25, uv.y); vCol = aCol; vAdd = aMisc.z; }`,
      fragmentShader: `uniform sampler2D tex; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main(){ float a = texture2D(tex, vUv).a * vCol.a; if (a < 0.004) discard; gl_FragColor = vec4(vCol.rgb * a, a * (1.0 - vAdd)); }`,
    });
    this.particles = new THREE.Mesh(pg, pm);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 3;
    sc.add(this.particles);
    // stato delle particelle: x y z vx vy vz vita vitaMax dim0 dim1 r g b a add casella rot vrot gravità attrito
    this.P = new Float32Array(PC * 20);
    this.pAlive = new Uint8Array(PC);
    this.pNext = 0;
    this.pMax = PC;

    // ---- scie e raggi
    const BC = (this.BC = 128);
    const bg = new THREE.InstancedBufferGeometry();
    bg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0], 3),
    );
    bg.setIndex([0, 1, 2, 0, 2, 3]);
    this.bA = new THREE.InstancedBufferAttribute(new Float32Array(BC * 3), 3);
    this.bB = new THREE.InstancedBufferAttribute(new Float32Array(BC * 3), 3);
    this.bCol = new THREE.InstancedBufferAttribute(new Float32Array(BC * 4), 4);
    for (const a of [this.bA, this.bB, this.bCol]) a.setUsage(THREE.DynamicDrawUsage);
    bg.setAttribute('aA', this.bA);
    bg.setAttribute('aB', this.bB);
    bg.setAttribute('aCol', this.bCol);
    const bm = new THREE.ShaderMaterial({
      ...premul,
      vertexShader: `attribute vec3 aA; attribute vec3 aB; attribute vec4 aCol; varying vec2 vP; varying vec4 vCol;
        void main(){ vec3 a = (viewMatrix * vec4(aA, 1.0)).xyz, b = (viewMatrix * vec4(aB, 1.0)).xyz; vec3 mid = mix(a, b, position.x);
          vec3 side = normalize(cross(b - a, mid)); gl_Position = projectionMatrix * vec4(mid + side * position.y * abs(aCol.a), 1.0); vP = position.xy; vCol = aCol; }`,
      fragmentShader: `varying vec2 vP; varying vec4 vCol; void main(){ float e = 1.0 - abs(vP.y) * 2.0;
          // raggio continuo (larghezza negativa): pieno dalla canna al bersaglio, col suo colore
          if (vCol.a < 0.0) { float s = smoothstep(0.0, 0.7, e); gl_FragColor = vec4(mix(vCol.rgb, vec3(1.0), smoothstep(0.6, 1.0, e) * 0.75) * s, s * 0.85); return; }
          float a = e * e * smoothstep(0.0, 0.25, vP.x) ; vec3 c = mix(vCol.rgb, vec3(1.0), e * e * 0.7); gl_FragColor = vec4(c * a, 0.0); }`,
    });
    this.beams = new THREE.Mesh(bg, bm);
    this.beams.frustumCulled = false;
    this.beams.renderOrder = 4;
    sc.add(this.beams);
    this.beamList = [];
    for (let i = 0; i < BC; i++)
      this.beamList.push({
        on: false,
        ax: 0,
        ay: 0,
        az: 0,
        bx: 0,
        by: 0,
        bz: 0,
        r: 1,
        g: 1,
        b: 1,
        w: 0.1,
        life: 0,
        max: 0.1,
        tracer: false,
      });

    // ---- barre della vita (sempre rivolte allo schermo)
    const HC = (this.HC = 96);
    const hg = new THREE.InstancedBufferGeometry();
    hg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
    );
    hg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    hg.setIndex([0, 1, 2, 0, 2, 3]);
    this.hPos = new THREE.InstancedBufferAttribute(new Float32Array(HC * 3), 3);
    this.hBar = new THREE.InstancedBufferAttribute(new Float32Array(HC * 3), 3);
    this.hPos.setUsage(THREE.DynamicDrawUsage);
    this.hBar.setUsage(THREE.DynamicDrawUsage);
    hg.setAttribute('aPos', this.hPos);
    hg.setAttribute('aBar', this.hBar);
    const hm = new THREE.ShaderMaterial({
      uniforms: { uRes: { value: new THREE.Vector2(1, 1) } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: `attribute vec3 aPos; attribute vec3 aBar; uniform vec2 uRes; varying vec2 vUv; varying vec3 vBar;
        void main(){ vec4 c = projectionMatrix * viewMatrix * vec4(aPos, 1.0); c.xy += position.xy * vec2(aBar.y, 6.0) * 2.0 / uRes * c.w; gl_Position = c; vUv = uv; vBar = aBar; }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vBar;
        void main(){ float px = vUv.x * vBar.y; float edge = step(1.0, px) * step(px, vBar.y - 1.0) * step(0.17, vUv.y) * step(vUv.y, 0.83);
          vec3 col = vBar.z > 1.5 ? vec3(1.0, 0.85, 0.3) : (vBar.z > 0.5 ? vec3(0.45, 0.8, 1.0) : mix(vec3(1.0, 0.25, 0.2), mix(vec3(1.0, 0.85, 0.2), vec3(0.35, 0.95, 0.4), smoothstep(0.5, 0.8, vBar.x)), smoothstep(0.2, 0.5, vBar.x)));
          vec3 c = vUv.x < vBar.x ? col * (0.8 + 0.2 * vUv.y) : vec3(0.12, 0.13, 0.15);
          gl_FragColor = vec4(mix(vec3(0.03, 0.04, 0.05), c, edge), 0.92); }`,
    });
    this.bars = new THREE.Mesh(hg, hm);
    this.bars.frustumCulled = false;
    this.bars.renderOrder = 5;
    sc.add(this.bars);
    this.hN = 0;
  }

  // ---- scena piccola per l'anteprima dei progetti e le icone
  _buildPreview() {
    const s = (this.pv = new THREE.Scene());
    s.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.7));
    const d = new THREE.DirectionalLight(0xfff2dc, 2.6);
    d.position.set(-2, 4, 3);
    s.add(d);
    this.pvCam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    this.pvGroup = new THREE.Group();
    s.add(this.pvGroup);
    const disc = new GFX.GB();
    disc.cyl(1.15, 1.25, 0.08, 24, { p: [0, -0.04, 0], c: 0x39424e });
    disc.cyl(1.0, 1.0, 0.02, 24, { p: [0, 0.01, 0], c: 0x4b5664 });
    this.pvDisc = new THREE.InstancedMesh(disc.build(), this.matFx, 1);
    this.pvDisc.setMatrixAt(0, new THREE.Matrix4());
    this.pvDisc.frustumCulled = false;
    s.add(this.pvDisc);
    this.pvRect = null;
    this.pvDesign = null;
    this.pvKey = '';
    this.thumbRT = new THREE.WebGLRenderTarget(144, 144, { depthBuffer: true });
  }
  _pvMesh(geo, mats, team) {
    const arr = Array.isArray(mats) ? mats : [mats];
    const m = new THREE.InstancedMesh(geo, this.matFx, arr.length);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(arr.length * 3), 3);
    arr.forEach((mat, i) => {
      m.setMatrixAt(i, mat);
      m.instanceColor.array.set(TEAM_LIN[team], i * 3);
    });
    m.frustumCulled = false;
    this.pvGroup.add(m);
    return m;
  }
  _pvClear() {
    for (const c of this.pvGroup.children.slice()) {
      this.pvGroup.remove(c);
      c.dispose();
    }
  }
  _pvMech(ch, wp, phase, mv, team = 0) {
    mechMatrices(MECH_M, 0, 0, 0, 0, ch, phase, mv, 0, 0, ch === 'volante' ? 0.35 : 0);
    const key = ch + ':' + wp + ':' + team;
    if (this.pvKey !== key) {
      this._pvClear();
      this.pvKey = key;
      this.upperPool(ch, wp);
      const add = (geo, ids) => ({ ids, m: this._pvMesh(geo, ids.map((i) => MECH_M[i]), team) });
      this.pvParts = [add(this.hipGeo[ch], [0]), add(this.upperGeo[ch + ':' + wp], [7])];
      const n = wheelsOf(ch);
      if (n) this.pvParts.push(add(this.legGeo.wheel, Array.from({ length: n }, (_, i) => 8 + i)));
      if (GFX.MECH_DIM[ch].legs) this.pvParts.push(add(this.legGeo.thigh, [8, 10, 12, 14]), add(this.legGeo.shin, [9, 11, 13, 15]));
      return;
    }
    for (const p of this.pvParts) {
      p.ids.forEach((i, k) => p.m.setMatrixAt(k, MECH_M[i]));
      p.m.instanceMatrix.needsUpdate = true;
    }
  }
  setPreview(rect, ch, wp) {
    this.pvRect = rect;
    this.pvDesign = rect ? { ch, wp } : null;
  }

  // icona (dataURL) di un mech, del raccoglitore o di un edificio
  thumb(kind, a, b, S = 144) {
    const r = this.r;
    this.thumbRT.setSize(S, S);
    this._pvClear();
    this.pvKey = '';
    let h = 1.5,
      w = 1.2;
    if (kind === 'mech') {
      this._pvMech(a, b, 0.12, 1);
      h = GFX.MECH_DIM[a].h + (a === 'volante' ? 0.4 : 0);
      w = 1.25 * GFX.MECH_DIM[a].s;
    } else if (kind === 'harv') {
      this._pvMesh(this.harvGeo, new THREE.Matrix4(), 0);
      h = 1.0;
      w = 1.25;
    } else {
      const M = this.bModels[a + (b > 1 ? b : '')]; // b: livello della torretta
      this._pvMesh(M.body, new THREE.Matrix4(), 0);
      for (const p of M.parts)
        this._pvMesh(
          p.geo,
          new THREE.Matrix4()
            .makeRotationY(p.kind === 'aim' ? -0.6 : 0.4)
            .setPosition(p.pivot[0], p.pivot[1], p.pivot[2]),
          0,
        );
      h = M.height;
      w = BUILDINGS[a].size * 1.05;
    }
    this.pvKey = '';
    this.pvDisc.visible = false;
    this.pvGroup.rotation.y = kind === 'building' ? -0.5 : -0.75;
    const R = Math.max(w, h) * 0.5;
    this.pvCam.aspect = 1;
    this.pvCam.fov = 26;
    this.pvCam.updateProjectionMatrix();
    const dist = (R / Math.tan((13 * Math.PI) / 180)) * 1.12;
    this.pvCam.position.set(0, h * 0.5 + dist * 0.55, dist * 0.83);
    this.pvCam.lookAt(0, h * 0.45, 0);
    this.shared.uFogOn.value = 0;
    const oldClear = r.getClearColor(new THREE.Color()),
      oldA = r.getClearAlpha();
    r.setRenderTarget(this.thumbRT);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.pv, this.pvCam);
    const px = new Uint8Array(S * S * 4);
    r.readRenderTargetPixels(this.thumbRT, 0, 0, S, S, px);
    r.setRenderTarget(null);
    r.setClearColor(oldClear, oldA);
    this.shared.uFogOn.value = this.fogEnabled ? 1 : 0;
    this.pvDisc.visible = true;
    this._pvClear();
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d'),
      img = x.createImageData(S, S);
    const lut =
      this._lut ||
      (this._lut = (() => {
        const l = new Uint8Array(256);
        for (let i = 0; i < 256; i++) {
          const v = i / 255;
          l[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
        }
        return l;
      })());
    for (let y = 0; y < S; y++)
      for (let i = 0; i < S; i++) {
        const s = ((S - 1 - y) * S + i) * 4,
          d = (y * S + i) * 4;
        img.data[d] = lut[px[s]];
        img.data[d + 1] = lut[px[s + 1]];
        img.data[d + 2] = lut[px[s + 2]];
        img.data[d + 3] = px[s + 3];
      }
    x.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  // ---------------------------------------------------------------- partita
  setSim(sim, player = 0) {
    this.sim = sim;
    this.player = player;
    this.units.clear();
    this.bFx.clear();
    this.selection.clear();
    this.markers.length = 0;
    this.scorch.length = 0;
    this.ghost = null;
    for (const d of this.debris) d.on = false;
    this.pAlive.fill(0);
    for (const b of this.beamList) b.on = false;
    if (this.mapId !== sim.mapId + '/' + sim.seed) this._buildMap(sim);
    this.setBuildMask(null);
    this.focus.length = 0;
    this.crystalBase = Int16Array.from(sim.crystal);
    this.crystalT = 0;
    this._crystals();
    this.fogCur.fill(0);
    this._fog(1, true);
  }

  // rocce, terreno e luci della mappa: si rifanno quando cambia la mappa o il seme (la stessa mappa può essere girata
  // diversamente a ogni partita: riusare il disegno di prima farebbe passare i robot attraverso montagne e fiumi)
  _buildMap(sim) {
    this.mapId = sim.mapId + '/' + sim.seed;
    this.drawn = sim.rock.slice(); // il terreno disegnato, per le prove
    this._gridTextures();
    for (const m of this.land) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.land.length = 0;
    if (this.shared.uMacro.value) this.shared.uMacro.value.dispose();
    if (this.pCrystal) {
      this.scene.remove(this.pCrystal.mesh);
      this.pCrystal.mesh.dispose();
    }
    const L = sim.map.look,
      T = (this.terrain = new Terrain(sim.map)),
      G = T.G;
    this.shared.uMacro.value = GFX.groundMacroTexture(sim.map);
    this.ground.geometry.dispose();
    this.ground.geometry = T.groundGeometry();
    this.ground.material.map = GFX.groundDetailTexture(L.style);
    this.cliff.geometry.dispose();
    const box = (this.cliff.geometry = new THREE.BoxGeometry(G, 6, G).translate(N / 2, -3.02, N / 2));
    box.setIndex(Array.from(box.index.array).filter((_, i) => i < 12 || i >= 18)); // senza il coperchio
    this.sea.position.set(N / 2, -5, N / 2);
    this.sea.updateMatrix();
    // il terreno si disegna a riquadri: di una mappa grande si lavora solo la parte inquadrata
    const add = (geo, mat, shadow) => {
      if (!geo) return null;
      for (const part of tiles(geo, 30)) addPart(part, mat, shadow);
    };
    const addPart = (geo, mat, shadow) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.scene.add(m);
      this.land.push(m);
    };
    add(T.rockGeometry(), this.matRock, true);
    add(T.propsGeometry(L.tree || 0x4f8f3a), this.matPlain, true);
    add(T.waterGeometry(), this.matWater, false);
    add(T.mudGeometry(), this.matPlain, false);
    this.matWater.color.set(L.water || 0x2f8fd0);
    this.matWater.emissive.set(L.lava ? 0xb03008 : 0x000000);
    let cells = 0;
    for (const f of sim.fields) cells += f.cells.length;
    this.pCrystal = new Inst(this.scene, this.crystalGeo, this.matFx, cells * 3, true, false);
    this.ground.material.color.set(L.ground);
    this.matRock.color.set(L.rock);
    this.cliff.material.color.set(L.cliff);
    this.sea.material.color.set(L.sea);
    this.r.setClearColor(L.clear);
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
    this.sunDir.set(L.sunDir[0], L.sunDir[1], L.sunDir[2]).normalize();
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.bounce);
    this.hemi.intensity = L.hemiI;
  }

  // zona edificabile da evidenziare (Uint8Array N*N con 0/1) oppure null per spegnerla
  setBuildMask(mask) {
    this.shared.uMaskOn.value = mask ? 1 : 0;
    if (!mask) return;
    const d = this.maskData;
    for (let i = 0; i < N * N; i++) d[i] = mask[i] ? 255 : 0;
    this.maskTex.needsUpdate = true;
  }

  // altezza del terreno in un punto, e quota su cui sta un'unità
  groundY(x, z) {
    return this.terrain ? this.terrain.at(x, z) : 0;
  }
  unitY(u) {
    const rs = u.mob ? this.units.get(u.id) : null;
    return u.fly ? FLY : this.groundY(u.x, u.y) + ((rs && rs.lift) || 0);
  }

  // chi scavalca le pareti sale in cima ai massi; l'anfibio galleggia
  _climb(u, rs, x, z, gy, dt) {
    const c = this.sim.rock[Math.floor(z) * N + Math.floor(x)],
      want = c === 1 ? 1.25 : c === 4 ? 0.9 : c === 3 ? Math.max(0, SEA_Y - 0.1 - gy) : 0;
    rs.lift = (rs.lift || 0) + (want - (rs.lift || 0)) * Math.min(1, dt * 7);
    return rs.lift;
  }

  // il salto di chi ha le lame: dura mezzo secondo, a metà colpisce
  _hop(rs, dt) {
    const t = this.sim.byId.get(rs.hopTo);
    if (t) {
      rs.hopX = t.x;
      rs.hopZ = t.y;
    }
    rs.hop = Math.max(0, rs.hop - dt * 2.1);
    if (rs.hop > 0.62 || rs.hopHit) return;
    rs.hopHit = true;
    rs.swing = 1;
    if (rs.hopX === undefined) return;
    this.flash(rs.hopX, FLY + 0.5, rs.hopZ, 1.7, hex3(GFX.WEAPON_COLORS.lame || 0xffffff), 0.12);
    this.sparks(rs.hopX, FLY + 0.5, rs.hopZ, 9, C_SPARK, 4);
  }

  _crystals() {
    // il cobalto si vede solo dove si è già esplorato
    const sim = this.sim,
      P = this.pCrystal,
      ore = this.fogEnabled ? sim.teams[this.player].ore : sim.crystal; // fuori vista: com'era l'ultima volta
    P.begin();
    for (const f of sim.fields)
      for (const i of f.cells) {
        const amt = ore[i];
        if (amt <= 0) continue;
        const fr = amt / this.crystalBase[i],
          cx = (i % N) + 0.5,
          cz = ((i / N) | 0) + 0.5,
          y = this.groundY(cx, cz);
        for (let k = 0; k < 3; k++) {
          const h = ((i * 73 + k * 191) % 97) / 97,
            h2 = ((i * 31 + k * 57) % 89) / 89,
            h3 = ((i * 17 + k * 131) % 83) / 83;
          const s = (0.75 + h * 0.75) * (0.45 + 0.55 * fr) * (k === 0 ? 1.25 : 0.9);
          // colonne quasi dritte, di altezze diverse: si abbassano mentre il giacimento si svuota
          _e1.set((h2 - 0.5) * 0.16, h * 6.28, (h3 - 0.5) * 0.16);
          _q1.setFromEuler(_e1);
          _m1.compose(
            _v1.set(cx + (h2 - 0.5) * 0.7, y - 0.03, cz + (h3 - 0.5) * 0.7),
            _q1,
            _v2.set(0.95 + h * 0.35, s * (0.55 + h3 * 1.5), 0.95 + h * 0.35),
          );
          P.add(_m1, null);
        }
      }
    P.end();
  }

  _fog(dt, force) {
    const T = this.sim.teams[this.player],
      vis = T.vis,
      ex = T.explored,
      cur = this.fogCur,
      out = this.fogData,
      k = Math.min(1, dt * 5),
      kUp = Math.min(1, dt * 14); // ciò che entra nella vista si illumina quasi subito
    if (!this.fogEnabled) {
      out.fill(255);
      this.fogTex.needsUpdate = true;
      return;
    }
    for (let i = 0; i < N * N; i++) {
      const target = vis[i] ? 255 : ex[i] ? 128 : 0;
      cur[i] = force ? target : cur[i] + (target - cur[i]) * (target > cur[i] ? kUp : k);
      out[i] = cur[i];
    }
    // chi vola si vede sopra le montagne e oltre: il punto in cui è non può restare nero, altrimenti i robot
    // sembrano sparare a qualcosa che non c'è
    for (const u of this.sim.units) {
      if (!u.fly || u.team === this.player || !this.sees(u)) continue;
      const cx = Math.floor(u.x),
        cy = Math.floor(u.y);
      for (let y = Math.max(0, cy - 1); y <= Math.min(N - 1, cy + 1); y++)
        for (let x = Math.max(0, cx - 1); x <= Math.min(N - 1, cx + 1); x++) out[y * N + x] = Math.max(out[y * N + x], 230);
    }
    this.fogTex.needsUpdate = true;
  }
  // un mech si vede se si vede il terreno sotto di lui; chi vola sporge anche sopra le montagne
  sees(u) {
    return this.seen(u.x, u.y) || !!(u.fly && u.seenBy & (1 << this.player));
  }
  seen(x, y) {
    // il giocatore vede questo punto?
    if (!this.fogEnabled) return true;
    const cx = Math.floor(x),
      cy = Math.floor(y);
    return cx >= 0 && cy >= 0 && cx < N && cy < N && this.sim.teams[this.player].vis[cy * N + cx] === 1;
  }

  // ---------------------------------------------------------------- visuale
  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dprMax = dpr || 1;
    this._applyQuality();
  }
  _applyQuality() {
    const q = this.quality,
      cap = q === 0 ? 2 : q === 1 ? 1.5 : 1;
    this.dpr = Math.min(this.dprMax || 1, cap);
    this.r.setPixelRatio(this.dpr);
    this.r.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    this.bars.material.uniforms.uRes.value.set(this.w, this.h);
    const sm = q === 0 ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== sm) {
      this.sun.shadow.mapSize.set(sm, sm);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    this.sun.castShadow = q < 3;
    this.r.shadowMap.enabled = q < 3;
    this.pMax = q >= 2 ? 360 : this.PC;
  }
  setQuality(q) {
    q = Math.max(0, Math.min(3, q));
    if (q !== this.quality) {
      this.quality = q;
      this._applyQuality();
    }
  }

  _camera() {
    const c = this.cam,
      cam = this.camera;
    c.dist = Math.max(15, Math.min(46, c.dist));
    c.x = Math.max(1, Math.min(N - 1, c.x));
    c.z = Math.max(1, Math.min(N - 1, c.z));
    // limiti lungo gli assi dello schermo, così non si esce troppo dalla mappa
    let sx = 0,
      sz = 0;
    if (c.shake > 0.001) {
      sx = Math.sin(this.time * 71) * c.shake;
      sz = Math.cos(this.time * 53) * c.shake;
    }
    const ch = Math.cos(TILT) * c.dist,
      cv = Math.sin(TILT) * c.dist;
    cam.position.set(c.x + sx - FWD.x * ch, cv, c.z + sz - FWD.z * ch);
    cam.lookAt(c.x + sx, 0, c.z + sz);
    cam.updateMatrixWorld();
    // ombre: la luce segue la visuale
    const sun = this.sun,
      half = c.dist * 0.62 * Math.max(1, this.camera.aspect * 0.52);
    const sh = sun.shadow.camera;
    if (sh.right !== half) {
      sh.left = -half;
      sh.right = half;
      sh.top = half;
      sh.bottom = -half;
      sh.near = 10;
      sh.far = 160;
      sh.updateProjectionMatrix();
    }
    const texel = ((half * 2) / sun.shadow.mapSize.x) * 4,
      tx = Math.round(c.x / texel) * texel,
      tz = Math.round((c.z + c.dist * 0.08) / texel) * texel;
    sun.target.position.set(tx, 0, tz);
    sun.position.set(tx + this.sunDir.x * 80, this.sunDir.y * 80, tz + this.sunDir.z * 80);
    sun.target.updateMatrixWorld();
  }
  // punto del terreno sotto un punto dello schermo (coordinate in pixel CSS del gioco)
  screenToGround(px, py, out, flat) {
    _v1.set((px / this.w) * 2 - 1, -(py / this.h) * 2 + 1, 0.5).unproject(this.camera);
    const o = this.camera.position;
    _v1.sub(o);
    out = out || {};
    let h = 0;
    for (let k = 0; k < 4; k++) {
      // sui rilievi si corregge qualche volta con l'altezza del punto trovato
      const t = (h - o.y) / _v1.y;
      out.x = o.x + _v1.x * t;
      out.y = o.z + _v1.z * t;
      if (flat || !this.terrain || this.terrain.flat) break;
      const nh = Math.max(0, this.groundY(out.x, out.y));
      if (Math.abs(nh - h) < 0.02) break;
      h = nh;
    }
    return out;
  }
  worldToScreen(x, y, h, out) {
    _v1.set(x, (h || 0) + this.groundY(x, y), y).project(this.camera);
    out = out || {};
    out.x = ((_v1.x + 1) / 2) * this.w;
    out.y = ((1 - _v1.y) / 2) * this.h;
    out.z = _v1.z;
    return out;
  }
  panBy(dxPx, dyPx) {
    // sposta la visuale di un tratto di schermo
    const a = this.screenToGround(this.w / 2, this.h / 2, null, true),
      b = this.screenToGround(this.w / 2 + dxPx, this.h / 2 + dyPx, null, true);
    this.cam.x += b.x - a.x;
    this.cam.z += b.y - a.y;
  }
  viewCorners() {
    return [
      this.screenToGround(0, 0, null, true),
      this.screenToGround(this.w, 0, null, true),
      this.screenToGround(this.w, this.h, null, true),
      this.screenToGround(0, this.h, null, true),
    ];
  }

  // ---------------------------------------------------------------- effetti
  spawn(x, y, z, vx, vy, vz, life, s0, s1, col, a, add, cell, grav, drag) {
    let i = this.pNext,
      n = 0;
    while (this.pAlive[i] && n < 24) {
      i = (i + 1) % this.pMax;
      n++;
    }
    this.pNext = (i + 1) % this.pMax;
    this.pAlive[i] = 1;
    const P = this.P,
      o = i * 20;
    P[o] = x;
    P[o + 1] = y;
    P[o + 2] = z;
    P[o + 3] = vx;
    P[o + 4] = vy;
    P[o + 5] = vz;
    P[o + 6] = life;
    P[o + 7] = life;
    P[o + 8] = s0;
    P[o + 9] = s1;
    P[o + 10] = col[0];
    P[o + 11] = col[1];
    P[o + 12] = col[2];
    P[o + 13] = a;
    P[o + 14] = add;
    P[o + 15] = cell;
    P[o + 16] = Math.random() * 6.28;
    P[o + 17] = (Math.random() - 0.5) * 1.5;
    P[o + 18] = grav || 0;
    P[o + 19] = drag || 0;
  }
  dust(x, z, n = 1, size = 0.5) {
    for (let i = 0; i < n; i++)
      this.spawn(
        x + (Math.random() - 0.5) * 0.3,
        this.groundY(x, z) + 0.12,
        z + (Math.random() - 0.5) * 0.3,
        (Math.random() - 0.5) * 0.6,
        0.35 + Math.random() * 0.3,
        (Math.random() - 0.5) * 0.6,
        0.7 + Math.random() * 0.4,
        size * 0.5,
        size * 1.6,
        C_DUST,
        0.5,
        0,
        0,
        0,
        1.5,
      );
  }
  flash(x, y, z, size, col, life = 0.09) {
    this.spawn(x, y, z, 0, 0, 0, life, size, size * 0.5, col, 1, 1, 1, 0, 0);
  }
  sparks(x, y, z, n, col, speed = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28,
        u = Math.random();
      this.spawn(
        x,
        y,
        z,
        Math.cos(a) * speed * u,
        1.5 + Math.random() * speed * 0.8,
        Math.sin(a) * speed * u,
        0.3 + Math.random() * 0.4,
        0.16,
        0.04,
        col,
        1,
        1,
        3,
        9,
        0.5,
      );
    }
  }
  // y: altezza sopra il terreno
  explosion(x, z, size, y = 0.6) {
    const s = size,
      g = this.groundY(x, z);
    y += g;
    this.flash(x, y, z, 2.4 * s, C_FLASH, 0.12);
    for (let i = 0; i < Math.round(5 + 4 * s); i++) {
      const a = Math.random() * 6.28,
        d = Math.random() * 0.5 * s;
      this.spawn(
        x + Math.cos(a) * d,
        y + Math.random() * 0.4 * s,
        z + Math.sin(a) * d,
        Math.cos(a) * 1.4 * s,
        0.8 + Math.random() * 1.6,
        Math.sin(a) * 1.4 * s,
        0.28 + Math.random() * 0.3,
        0.6 * s,
        1.5 * s,
        i % 2 ? C_FIRE : C_FIRE2,
        0.9,
        1,
        0,
        0,
        2.5,
      );
    }
    for (let i = 0; i < Math.round(5 + 5 * s); i++) {
      const a = Math.random() * 6.28,
        d = Math.random() * 0.6 * s;
      this.spawn(
        x + Math.cos(a) * d,
        y + 0.3,
        z + Math.sin(a) * d,
        Math.cos(a) * 0.7,
        1.0 + Math.random() * 1.4,
        Math.sin(a) * 0.7,
        1.0 + Math.random() * 1.0,
        0.7 * s,
        2.2 * s,
        C_SMOKE,
        0.6,
        0,
        0,
        -0.3,
        1.2,
      );
    }
    this.sparks(x, y, z, Math.round(6 + 6 * s), C_SPARK, 5 * s);
    this.spawn(x, g + 0.15, z, 0, 0, 0, 0.35, 0.8 * s, 5 * s, C_FLASH, 0.6, 1, 2, 0, 0);
    this.cam.shake = Math.min(0.35, this.cam.shake + 0.07 * s);
  }
  debrisBurst(x, z, n, cols, power = 1, y = 0.6) {
    let k = 0;
    y += this.groundY(x, z);
    for (const d of this.debris) {
      if (d.on) continue;
      if (k++ >= n) break;
      const a = Math.random() * 6.28,
        sp = (1.5 + Math.random() * 3.5) * power;
      d.on = true;
      d.x = x;
      d.y = y + Math.random() * 0.4;
      d.z = z;
      d.vx = Math.cos(a) * sp;
      d.vz = Math.sin(a) * sp;
      d.vy = 3 + Math.random() * 4 * power;
      d.rx = Math.random() * 6;
      d.ry = Math.random() * 6;
      d.wx = (Math.random() - 0.5) * 14;
      d.wy = (Math.random() - 0.5) * 14;
      d.s = 0.08 + Math.random() * 0.16 * Math.min(1.6, power);
      d.life = 1.6 + Math.random() * 1.2;
      d.col = cols[k % cols.length];
    }
  }
  beam(ax, ay, az, bx, by, bz, col, w, life, tracer) {
    for (const b of this.beamList)
      if (!b.on) {
        b.on = true;
        b.ax = ax;
        b.ay = ay;
        b.az = az;
        b.bx = bx;
        b.by = by;
        b.bz = bz;
        b.r = col[0];
        b.g = col[1];
        b.b = col[2];
        b.w = w;
        b.life = life;
        b.max = life;
        b.tracer = tracer;
        return;
      }
  }
  // scarica elettrica: una spezzata di piccoli raggi azzurri, ogni volta diversa
  bolt(ax, ay, az, bx, by, bz, k) {
    const P = [0, 0.33, 0.67, 1].map((q, i) => {
      const j = i % 3 ? 0.35 : 0;
      return [ax + (bx - ax) * q + (Math.random() - 0.5) * j, ay + (by - ay) * q + (Math.random() - 0.3) * j, az + (bz - az) * q + (Math.random() - 0.5) * j];
    });
    for (let i = 0; i < 3; i++) this.beam(...P[i], ...P[i + 1], C_ARC, 0.1 + 0.16 * k, 0.16, false);
  }
  // Laser: un raggio fisso, acceso finché c'è qualcuno a tiro. Segue robot e bersaglio a ogni fotogramma e, caduto un
  // nemico, è già sul prossimo. È solo disegno: i danni li decide la simulazione. Restituisce quante istanze ha scritto.
  _rays(n) {
    const sim = this.sim,
      A = this.bA.array,
      B = this.bB.array,
      C = this.bCol.array,
      col = hex3(GFX.WEAPON_COLORS.laser);
    this.rays = 0;
    this.rayVol = 0; // per il ronzio: il raggio più vicino al centro della visuale
    for (const u of sim.units) {
      if (u.wp !== 'laser' || u.dead || n >= this.BC) continue;
      const rs = this.units.get(u.id),
        W = design(u.ch, u.wp, u.mods).W;
      if (!rs || W.chain) continue;
      const t = u.target ? sim.byId.get(u.target) : null,
        on = t && !t.dead && sim.time - u.lastShot < 0.7 && sim._distTo(u.x, u.y, t) <= W.range + sim._rangeBonus(u, t) && sim._sees(u.team, t) && sim.canShoot(u, t);
      if (on) {
        const q = t.isB ? null : this.units.get(t.id);
        rs.rx = q ? q.x : t.x;
        rs.rz = q ? q.z : t.y;
        rs.ry = this.unitY(t) + (t.isB ? 0.9 : 0.75);
        rs.rt = sim.time;
      } else if (rs.rt === undefined || sim.time - rs.rt > 0.12 || sim.time < rs.rt) continue; // il nemico è appena caduto: un attimo e passa al prossimo
      if (!this.sees(u) && u.team !== this.player && !this.seen(rs.rx, rs.rz)) continue;
      const d = GFX.MECH_DIM[u.ch],
        a = Math.atan2(rs.rz - rs.z, rs.rx - rs.x),
        ca = Math.cos(a),
        sa = Math.sin(a);
      A[n * 3] = rs.x + ca * d.muzzle - sa * d.wz;
      A[n * 3 + 1] = this.unitY(u) + d.hipY + 0.1 * d.s + d.wy;
      A[n * 3 + 2] = rs.z + sa * d.muzzle + ca * d.wz;
      B[n * 3] = rs.rx;
      B[n * 3 + 1] = rs.ry;
      B[n * 3 + 2] = rs.rz;
      C[n * 4] = col[0];
      C[n * 4 + 1] = col[1];
      C[n * 4 + 2] = col[2];
      C[n * 4 + 3] = -(0.2 + 0.025 * Math.sin(this.time * 40 + u.id));
      n++;
      this.rays++;
      this.rayVol = Math.max(this.rayVol, 1 - Math.hypot(rs.x - this.cam.x, rs.z - this.cam.z) / (this.cam.dist * 1.1));
    }
    return n;
  }
  marker(x, y, type) {
    this.markers.push({ x, y, type, t: 0 });
    if (this.markers.length > 12) this.markers.shift();
  }

  _muzzle(src, e, out) {
    // posizione della bocca dell'arma che ha sparato
    if (src && src.isB) {
      const M = this.bModels[mkey(src)],
        p = M.parts.find((q) => q.kind === 'aim');
      const side = (src._side = -(src._side || 1));
      const ca = Math.cos(src.aim),
        sa = Math.sin(src.aim);
      out.x = src.x + ca * p.muzzle - sa * side * 0.15;
      out.z = src.y + sa * p.muzzle + ca * side * 0.15;
      out.y = this.groundY(src.x, src.y) + p.pivot[1] + p.my;
    } else if (src) {
      const d = GFX.MECH_DIM[src.ch],
        rs = this.units.get(src.id);
      const side = rs ? (rs.side = -rs.side) : 1;
      const ca = Math.cos(src.aim),
        sa = Math.sin(src.aim);
      out.x = src.x + ca * d.muzzle - sa * side * d.wz;
      out.z = src.y + sa * d.muzzle + ca * side * d.wz;
      out.y = this.unitY(src) + d.hipY + 0.1 * d.s + d.wy;
      if (rs) rs.recoil = 1;
    } else {
      out.x = e.x;
      out.z = e.y;
      out.y = this.groundY(e.x, e.y) + 1;
    }
    return out;
  }

  handleEvents(events) {
    const sim = this.sim,
      mz = this._mz || (this._mz = { x: 0, y: 0, z: 0 });
    for (const e of events) {
      switch (e.t) {
        case 'shot': {
          const vs = this.seen(e.x, e.y),
            vt = this.seen(e.tx, e.ty);
          if (!vs && !vt) break;
          const src = sim.byId.get(e.src);
          this._muzzle(src, e, mz);
          const col = hex3(GFX.WEAPON_COLORS[e.wp] || 0xffffff);
          const tgt = sim.byId.get(e.tid),
            th = (tgt ? this.unitY(tgt) : this.groundY(e.tx, e.ty)) + (e.tb ? 0.9 : 0.75),
            jx = (Math.random() - 0.5) * 0.3,
            jz = (Math.random() - 0.5) * 0.3;
          if (e.wp === 'lame') {
            // fendente: niente raggio, solo scintille e un lampo sul bersaglio
            const rs = src && this.units.get(src.id);
            if (rs && tgt && tgt.fly && !src.fly) {
              // contro chi vola si salta: fendente e scintille arrivano in cima al salto (vedi _hop)
              rs.hop = 1;
              rs.hopTo = tgt.id;
              rs.hopHit = false;
              break;
            }
            if (rs) rs.swing = 1;
            const hx = e.tx + (e.x - e.tx) * 0.25,
              hz = e.ty + (e.y - e.ty) * 0.25;
            this.flash(hx, th, hz, 1.5, col, 0.12);
            this.sparks(hx, th, hz, 7, C_SPARK, 4);
          } else if (e.wp === 'laser' && src && !src.isB && design(src.ch, src.wp, src.mods).W.chain) {
            // evoluzione elettrica: una scarica, non un raggio
            this.bolt(mz.x, mz.y, mz.z, e.tx, th, e.ty, 1);
          } else if (e.wp === 'laser') {
            // il raggio si disegna a ogni fotogramma in _rays; qui solo le scintille sul bersaglio
            const rs = src && this.units.get(src.id);
            if (rs) rs.recoil = 0;
            this.sparks(e.tx, th, e.ty, 2, col, 2.5);
          } else {
            const big = e.wp !== 'mitra' && e.wp !== 'supermitra';
            this.beam(mz.x, mz.y, mz.z, e.tx + jx, th, e.ty + jz, col, big ? 0.28 : 0.2, 0.14, true);
            this.flash(mz.x, mz.y, mz.z, big ? 1.3 : 0.95, C_MUZZLE, 0.09);
            if (Math.random() < 0.6) this.sparks(e.tx + jx, th, e.ty + jz, 1, C_SPARK, 2);
          }
          if (this.onSound && !(e.wp === 'laser' && src && !src.isB && !design(src.ch, src.wp, src.mods).W.chain)) this.onSound(e.wp, e.x, e.y);
          break;
        }
        case 'launch': {
          if (!this.seen(e.x, e.y)) break;
          const src = sim.byId.get(e.src);
          this._muzzle(src, e, mz);
          this.flash(mz.x, mz.y, mz.z, e.wp === 'cannone' ? 1.9 : 1.3, C_MUZZLE, 0.12);
          for (let i = 0; i < 3; i++)
            this.spawn(
              mz.x,
              mz.y,
              mz.z,
              (Math.random() - 0.5) * 0.8,
              0.4 + Math.random() * 0.5,
              (Math.random() - 0.5) * 0.8,
              0.6,
              0.3,
              0.9,
              C_SMOKE_L,
              0.45,
              0,
              0,
              0,
              1.5,
            );
          if (this.onSound) this.onSound(e.wp, e.x, e.y);
          break;
        }
        case 'arc': {
          // fascio elettrico che rimbalza: una spezzata di piccoli raggi azzurri
          if (!this.seen(e.x, e.y) && !this.seen(e.tx, e.ty)) break;
          const ya = (e.fly ? FLY : this.groundY(e.x, e.y)) + 0.7,
            yb = (e.tfly ? FLY : this.groundY(e.tx, e.ty)) + 0.7;
          this.bolt(e.x, ya, e.y, e.tx, yb, e.ty, e.k);
          this.flash(e.tx, yb, e.ty, 0.7 + e.k, C_ARC, 0.14);
          break;
        }
        case 'blast': {
          // danni ad area: una vampata larga quanto la zona colpita
          if (!this.seen(e.x, e.y)) break;
          const y = this.groundY(e.x, e.y) + 0.25;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * 6.283;
            this.spawn(e.x, y, e.y, Math.cos(a) * e.r * 3, 0.3, Math.sin(a) * e.r * 3, 0.34, 0.5, 1.1, C_SMOKE, 0.55, 0, 0, 0, 1);
          }
          this.flash(e.x, y + 0.3, e.y, 1.1 + e.r, C_FLASH, 0.12);
          break;
        }
        case 'mine':
          if (!this.seen(e.x, e.y)) break;
          this.explosion(e.x, e.y, 0.35 + e.r * 0.3, 0.3);
          if (this.onSound) this.onSound('mine', e.x, e.y);
          break;
        case 'merge': {
          // i pezzi volano sul compagno che li raccoglie
          if (!this.seen(e.x, e.y) && !this.seen(e.tx, e.ty)) break;
          const y = this.groundY(e.tx, e.ty) + 0.8;
          this.bolt(e.x, this.groundY(e.x, e.y) + 0.5, e.y, e.tx, y, e.ty, 0.8);
          this.flash(e.tx, y, e.ty, 2, C_ARC, 0.25);
          this.sparks(e.tx, y, e.ty, 10, C_SPARK, 3);
          if (this.onSound) this.onSound('merge', e.tx, e.ty);
          break;
        }
        case 'impact': {
          if (!this.seen(e.x, e.y)) break;
          const tgt = sim.byId.get(e.tid);
          let y = (tgt && tgt.fly ? FLY - this.groundY(e.x, e.y) : 0) + (e.tb ? 0.9 : 0.6);
          if (ROCKETS.has(e.wp)) {
            this.explosion(e.x, e.y, 0.55, y);
          } else {
            y += this.groundY(e.x, e.y);
            this.flash(e.x, y, e.y, 1.2, C_FLASH, 0.1);
            this.sparks(e.x, y, e.y, 5, C_SPARK, 3.5);
            this.spawn(e.x, y, e.y, 0, 0.8, 0, 0.6, 0.4, 1.1, C_SMOKE, 0.5, 0, 0, 0, 1);
          }
          if (this.onSound) this.onSound('hit', e.x, e.y);
          break;
        }
        case 'die': {
          this.units.delete(e.id);
          this.bFx.delete(e.id);
          const known = e.team === this.player || this.seen(e.x, e.y);
          if (!known) break;
          const tc = TEAM_LIN[e.team];
          if (e.b) {
            const n = e.size * 2;
            for (let i = 0; i < n; i++)
              this.explosion(
                e.x + (Math.random() - 0.5) * e.size * 0.8,
                e.y + (Math.random() - 0.5) * e.size * 0.8,
                0.9 + Math.random() * 0.6,
                0.5 + Math.random() * 1.2,
              );
            this.debrisBurst(e.x, e.y, 26, [C_WHITE, C_GREY, C_DARK, tc], 1.6, 1.0);
            this.scorch.push({ x: e.x, y: e.y, s: e.size * 1.5, t: 0 });
            this.cam.shake = 0.35;
            if (this.onSound) this.onSound('boomBig', e.x, e.y);
          } else {
            const s = e.kind === 'harv' ? 1 : GFX.MECH_DIM[e.ch].s;
            const up = (e.ch === 'volante' ? FLY - this.groundY(e.x, e.y) : 0) + 0.7;
            this.explosion(e.x, e.y, 0.85 * s, up);
            this.debrisBurst(e.x, e.y, Math.round(7 * s), [C_WHITE, C_DARK, tc, C_GREY], 1.0, up);
            if (e.ch !== 'volante') this.scorch.push({ x: e.x, y: e.y, s: 1.6 * s, t: 0 });
            if (this.onSound) this.onSound('boom', e.x, e.y);
          }
          if (this.scorch.length > 40) this.scorch.shift();
          break;
        }
        case 'place':
          if (e.team === this.player || this.seen(e.x, e.y)) {
            this.dust(e.x, e.y, 6, 1.2);
            if (this.onSound && e.team === this.player) this.onSound('place', e.x, e.y);
          }
          break;
        case 'built':
          if (e.team === this.player) {
            this.marker(e.x, e.y, 'built');
            if (this.onSound) this.onSound('built', e.x, e.y);
          }
          break;
        case 'sold':
          this.bFx.delete(e.id);
          if (e.team === this.player || this.seen(e.x, e.y)) {
            this.dust(e.x, e.y, 10, 1.6);
            if (e.team === this.player && this.onPopup) this.onPopup(e.x, e.y, '+' + e.refund);
            if (this.onSound) this.onSound('cash', e.x, e.y);
          }
          break;
        case 'loot':
        case 'cash':
          if (e.team === this.player) {
            if (this.onPopup) this.onPopup(e.x, e.y, '+' + e.amount);
            if (this.onSound) this.onSound('cash', e.x, e.y);
          }
          break;
        case 'unit':
          if (e.team === this.player && this.onSound) this.onSound('ready', e.x, e.y);
          break;
        case 'depleted':
          this.crystalT = 0;
          break;
      }
    }
  }

  // ---------------------------------------------------------------- un fotogramma
  frame(dt, alpha, animate) {
    if (this.lost || !this.sim) return;
    const sim = this.sim,
      me = this.player;
    this.time += dt;
    const adt = animate ? dt : 0; // in pausa le animazioni si fermano, la visuale no
    this.cam.shake *= Math.max(0, 1 - dt * 6);
    this._camera();
    this.shared.uFogOn.value = this.fogEnabled ? 1 : 0;
    this._fog(dt, false);
    this.crystalT -= dt;
    if (this.crystalT <= 0) {
      this.crystalT = 0.5;
      this._crystals();
    }
    this.reachMesh.visible = false;
    this.dN = 0;
    this.hN = 0;
    const t = this.time;
    this.shared.uT.value = t;

    // ---- unità
    this.pThigh.begin();
    this.pShin.begin();
    this.pWheel.begin();
    this.pHarv.begin();
    this.pCargo.begin();
    for (const k in this.pHip) this.pHip[k].begin();
    for (const k in this.pUpper) this.pUpper[k].begin();
    for (const u of sim.units) {
      let rs = this.units.get(u.id);
      if (!rs) {
        rs = {
          phase: (u.id * 0.37) % 1,
          mv: 0,
          recoil: 0,
          side: 1,
          dir: u.dir,
          aim: u.aim,
          x: u.x,
          z: u.y,
          vis: false,
        };
        this.units.set(u.id, rs);
      }
      const x = u.px + (u.x - u.px) * alpha,
        z = u.py + (u.y - u.py) * alpha;
      const moved = Math.hypot(x - rs.x, z - rs.z);
      rs.x = x;
      rs.z = z;
      const vis = u.team === me || this.sees(u);
      rs.vis = vis;
      // rotazioni ammorbidite
      let dd = u.dir - rs.dir;
      while (dd > Math.PI) dd -= 6.2832;
      while (dd < -Math.PI) dd += 6.2832;
      rs.dir += dd * Math.min(1, dt * 12);
      dd = u.aim - rs.aim;
      while (dd > Math.PI) dd -= 6.2832;
      while (dd < -Math.PI) dd += 6.2832;
      rs.aim += dd * Math.min(1, dt * 16);
      const col = TEAM_LIN[u.team],
        gy = this.groundY(x, z);
      if (u.kind === 'mech') {
        const d = GFX.MECH_DIM[u.ch];
        const target = u.moving ? 1 : 0;
        rs.mv += (target - rs.mv) * Math.min(1, adt * 9);
        if (adt > 0) {
          const before = rs.phase;
          rs.phase = (rs.phase + (moved > 0 ? moved : 0) / (0.92 * d.s)) % 1;
          if (!u.fly && vis && rs.mv > 0.5 && ((before < 0.5 && rs.phase >= 0.5) || rs.phase < before)) {
            // un piede tocca terra
            const sd = rs.phase < 0.5 ? 1 : -1;
            if (this.quality < 2 || Math.random() < 0.5)
              this.dust(
                x - Math.sin(rs.dir) * sd * d.legZ,
                z + Math.cos(rs.dir) * sd * d.legZ,
                1,
                0.34 * d.s,
              );
          }
          rs.recoil = Math.max(0, rs.recoil - adt * 7);
          rs.swing = Math.max(0, (rs.swing || 0) - adt * 4);
          if (rs.hop > 0) this._hop(rs, adt);
        }
        if (!vis) continue;
        const bob = Math.sin(t * 2.2 + u.id) * 0.012 * (1 - rs.mv);
        const y0 = u.fly ? FLY : gy + (u.mob ? this._climb(u, rs, x, z, gy, adt) : 0);
        // il fendente ruota il busto e lo butta in avanti
        const sw = Math.sin((rs.swing || 0) * Math.PI);
        // salto contro chi vola: su fino alla sua quota e un po' verso di lui
        const hop = rs.hop > 0 ? Math.sin(rs.hop * Math.PI) : 0;
        mechMatrices(
          MECH_M,
          x + hop * (rs.hopX - x || 0) * 0.55,
          z + hop * (rs.hopZ - z || 0) * 0.55,
          rs.dir,
          rs.aim + sw * 0.9 * rs.side,
          u.ch,
          rs.phase,
          rs.mv,
          rs.recoil - sw * 2.2,
          bob,
          y0 + hop * Math.max(0, FLY - y0 - 0.25),
        );
        const big = u.parts > 1 ? u.r / CHASSIS[u.ch].r : 1;
        if (big > 1) {
          // componibile: cresce attorno ai piedi
          _m2.makeScale(big, big, big);
          _m2.setPosition(x * (1 - big), y0 * (1 - big), z * (1 - big));
          for (const m of MECH_M) m.premultiply(_m2);
        }
        if (u.wp === 'lame' && rs.swing > 0.95) rs.side = -rs.side;
        this.pHip[u.ch].add(MECH_M[0], col);
        if (d.legs)
          for (let i = 8; i < 16; i += 2) {
            this.pThigh.add(MECH_M[i], col);
            this.pShin.add(MECH_M[i + 1], col);
          }
        else for (let i = 0; i < wheelsOf(u.ch); i++) this.pWheel.add(MECH_M[8 + i], col);
        const up = this.upperPool(u.ch, lookOf(u.ch, u.wp, u.mods));
        up.add(MECH_M[7], col);
        // i pezzi dei compagni caduti, montati addosso: dietro, a destra, a sinistra, in cima
        for (let i = 0; i < Math.min(4, (u.parts || 1) - 1); i++) {
          const [px, py, pz] = PIECES[i];
          _m2.makeScale(0.55, 0.55, 0.55);
          _m2.setPosition(px * d.s, py * d.s, pz * d.s);
          _m3.multiplyMatrices(MECH_M[7], _m2);
          up.add(_m3, col);
        }
        if (adt > 0 && u.fixT > sim.tick - 3 && Math.random() < adt * 10) this.sparks(x, gy + d.h * 0.6, z, 2, C_SPARK, 2.5);
        const gr = this.groups && u.team === me ? this.groups[u.id] : undefined; // il gruppo si riconosce dal colore del cerchio
        if (this.selection.has(u.id)) this._decal(x, z, d.s * big * 1.75, t * 0.6, gr === undefined ? C_SEL : C_GROUP[gr], 0.95, 0);
        else if (gr !== undefined) this._decal(x, z, d.s * big * 1.5, 0, C_GROUP[gr], 0.42, 0);
        // un solo robot selezionato: il cerchio mostra fin dove spara (le armi da contatto non ce l'hanno)
        if (this.selection.size === 1 && this.selection.has(u.id) && WEAPONS[u.wp].range > 2) {
          const reach = design(u.ch, u.wp, u.mods).W.range + (!u.fly && sim.high(u.x, u.y) ? HIGH_RANGE : 0);
          this._reach(x, z, reach, u.fly, C_SEL, 0.85);
        }
        if (u.hp < u.maxHp || this.selection.has(u.id))
          this._bar(x, d.h * big + 0.35 + y0 - gy + hop * Math.max(0, FLY - y0 - 0.25), z, u.hp / u.maxHp, 30 * d.s, 0);
      } else {
        if (adt > 0 && u.moving && vis && Math.random() < adt * 5)
          this.dust(x - Math.cos(rs.dir) * 0.5, z - Math.sin(rs.dir) * 0.5, 1, 0.45);
        if (adt > 0 && u.hs === 'load' && vis && Math.random() < adt * 9) {
          const fx = x + Math.cos(rs.dir) * 0.95,
            fz = z + Math.sin(rs.dir) * 0.95;
          this.sparks(fx, gy + 0.3, fz, 1, C_COBALT, 2);
          if (Math.random() < 0.4) this.dust(fx, fz, 1, 0.4);
        }
        if (!vis) continue;
        if (adt > 0 && u.fixT > sim.tick - 3 && Math.random() < adt * 10) this.sparks(x, gy + 0.7, z, 2, C_SPARK, 2.5);
        const shake = u.hs === 'load' ? Math.sin(t * 40) * 0.012 : 0;
        mBase(_m1, x, gy + shake, z, -rs.dir);
        this.pHarv.add(_m1, col);
        if (u.cargo > 0 || u.hs === 'load') {
          const f =
            u.hs === 'load' ? Math.max(u.cargo / HARV.carry, 1 - u.timer / HARV.loadT) : u.cargo / HARV.carry;
          _m2.makeScale(1, 0.25 + 0.75 * f, 1);
          _m2.elements[13] = 0.55 * (1 - (0.25 + 0.75 * f));
          _m3.multiplyMatrices(_m1, _m2);
          this.pCargo.add(_m3, col);
        }
        if (this.selection.has(u.id)) this._decal(x, z, 2.0, t * 0.6, C_SEL, 0.95, 0);
        if (u.hp < u.maxHp || this.selection.has(u.id)) this._bar(x, 1.5, z, u.hp / u.maxHp, 32, 0);
      }
    }
    this.pThigh.end();
    this.pShin.end();
    this.pWheel.end();
    this.pHarv.end();
    this.pCargo.end();
    for (const k in this.pHip) this.pHip[k].end();
    for (const k in this.pUpper) this.pUpper[k].end();

    // ---- edifici
    for (const k in this.pB) {
      this.pB[k].body.begin();
      for (const p of this.pB[k].parts) p.begin();
    }
    for (const k in this.pC) for (const q of this.pC[k]) for (const p of q) p.begin();
    for (const s of this.eyes) s.visible = false;
    this.pFlag.begin();
    const known = sim.teams[me].known;
    let commonFlag = false;
    // fuori vista gli edifici nemici restano come li si è visti l'ultima volta, anche se nel frattempo sono caduti
    const shown = [];
    for (const b of sim.buildings) {
      if (b.team === me || !this.fogEnabled || sim._sees(me, b)) shown.push(b);
      else if (known.has(b.id)) shown.push(remembered(known.get(b.id)));
    }
    if (this.fogEnabled) for (const g of sim.teams[me].ghosts.values()) shown.push(remembered(g));
    for (const b of shown) {
      const mk = mkey(b),
        M = this.bModels[mk],
        P = this.pB[mk],
        col = TEAM_LIN[b.team];
      let fxs = this.bFx.get(b.id);
      if (!fxs) {
        fxs = { spin: (b.id * 1.7) % 6, aim: b.aim, smoke: 0, lastHp: b.hp };
        this.bFx.set(b.id, fxs);
      }
      const pr = b.done ? 1 : b.progress,
        ease = 1 - (1 - pr) * (1 - pr);
      const gy = this.groundY(b.x, b.y),
        yOff = gy - (1 - ease) * (M.height + 0.1);
      const ry = b.face < 0 ? Math.PI : 0,
        cs = Math.cos(ry),
        sn = Math.sin(ry);
      mBase(_m1, b.x, yOff, b.y, ry);
      // il proprio quartier generale invisibile diventa di vetro finché i nemici non lo vedono
      const cloak = b.team === me ? sim.hqCloak(b) : '';
      if (b.team === me && b.type === 'centro') {
        const want = cloak === 'nascosto' ? 1 : 0;
        fxs.cloak = fxs.cloak === undefined ? want : fxs.cloak + Math.max(-adt * 3, Math.min(adt * 1.6, want - fxs.cloak));
        this.shared.uCloak.value = fxs.cloak;
      }
      const glass = fxs.cloak > 0.01 && this.pC[mk],
        put = (i, m) => {
          if (glass) for (const q of glass[i]) q.add(m, col);
          else (i ? P.parts[i - 1] : P.body).add(m, col);
        };
      put(0, _m1);
      if (cloak) {
        const hid = cloak === 'nascosto',
          s = this.eyes[hid ? 0 : 1],
          k = 1.5 * (hid ? 1 : 1 + 0.12 * Math.sin(t * 8));
        s.visible = true;
        s.position.set(b.x, gy + M.height + 2.1, b.y);
        s.scale.set(k, k, 1);
        this._decal(b.x, b.y, b.size * 1.45, t * 0.3, hid ? C_CLOAK : C_RED, hid ? 0.55 : 0.6 + 0.3 * Math.sin(t * 8), 0);
      }
      const live = b.team === me || !this.fogEnabled || sim._sees(me, b);
      if (live && adt > 0) {
        fxs.spin += adt;
        let dd = b.aim - fxs.aim;
        while (dd > Math.PI) dd -= 6.2832;
        while (dd < -Math.PI) dd += 6.2832;
        fxs.aim += dd * Math.min(1, dt * 14);
      }
      for (let i = 0; i < M.parts.length; i++) {
        const p = M.parts[i],
          px = b.x + p.pivot[0] * cs + p.pivot[2] * sn,
          pz = b.y - p.pivot[0] * sn + p.pivot[2] * cs;
        if (p.kind === 'spin') {
          const sp = b.done ? fxs.spin * p.speed * (b.type === 'fabbrica' && !b.queue.length ? 0.25 : 1) : 0;
          mBase(_m2, px, yOff + p.pivot[1] + (p.tilt ? Math.sin(fxs.spin * 1.3) * 0.06 : 0), pz, sp);
          if (p.tilt) {
            _m3.makeRotationX(p.tilt);
            _m2.multiply(_m3);
          }
        } else mBase(_m2, px, yOff + p.pivot[1], pz, -fxs.aim);
        put(i + 1, _m2);
      }
      if (!b.done) {
        this._decal(b.x, b.y, b.size * 1.02, 0, C_YELLOW, 0.8, 7);
        this._bar(b.x, M.height * ease + 0.8, b.y, pr, 16 * b.size, 1);
        if (live && adt > 0 && Math.random() < adt * 10) {
          const ex = b.x + (Math.random() - 0.5) * b.size * 0.8,
            ez = b.y + (Math.random() - 0.5) * b.size * 0.8;
          if (Math.random() < 0.5)
            this.sparks(ex, gy + Math.max(0.2, M.height * ease * Math.random()), ez, 2, C_SPARK, 2.5);
          else this.dust(ex, ez, 1, 0.7);
        }
      } else {
        if (b.hp < b.maxHp || this.selection.has(b.id))
          this._bar(b.x, M.height + 0.7, b.y, b.hp / b.maxHp, 16 * b.size, 0);
        const job = b.up || b.res;
        if (job) {
          // potenziamento o ricerca in corso
          this._bar(b.x, M.height + 1.05, b.y, job.t / job.time, 16 * b.size, 2);
          if (live && adt > 0 && Math.random() < adt * 8)
            this.sparks(
              b.x + (Math.random() - 0.5) * 0.9,
              gy + M.height * (0.4 + Math.random() * 0.6),
              b.y + (Math.random() - 0.5) * 0.9,
              2,
              C_SPARK,
              2.5,
            );
        }
        if (b.type === 'fabbrica' && b.team === me && (b.own || !commonFlag)) {
          // bandiera del punto di raccolta: quella comune si disegna una volta sola
          if (!b.own) commonFlag = true;
          mBase(_m2, b.rx, this.groundY(b.rx, b.ry), b.ry, 0.6 + Math.sin(t * 1.7 + b.id) * 0.12);
          this.pFlag.add(_m2, col);
        }
        if (live && adt > 0) {
          // fumo dal camino quando l'edificio lavora, fumo nero e fiamme se è danneggiato
          fxs.smoke -= adt;
          const working = b.type === 'raffineria' || b.queue.length > 0;
          if (M.smoke && working && fxs.smoke <= 0) {
            fxs.smoke = 0.22;
            const sx = b.x + M.smoke[0] * cs + M.smoke[2] * sn,
              sz = b.y - M.smoke[0] * sn + M.smoke[2] * cs;
            this.spawn(sx, gy + M.smoke[1], sz, 0.25, 0.9, 0.1, 1.8, 0.3, 1.1, C_SMOKE_L, 0.4, 0, 0, 0, 0.3);
          }
          const hf = b.hp / b.maxHp;
          if (hf < 0.5 && Math.random() < adt * (hf < 0.25 ? 9 : 4)) {
            const ex = b.x + Math.sin(b.id * 3.1) * b.size * 0.25,
              ez = b.y + Math.cos(b.id * 1.7) * b.size * 0.25;
            this.spawn(ex, gy + M.height * 0.7, ez, 0.2, 1.2, 0.1, 1.4, 0.4, 1.4, C_SMOKE, 0.6, 0, 0, 0, 0.4);
            if (hf < 0.25)
              this.spawn(ex, gy + M.height * 0.7, ez, 0, 0.9, 0, 0.35, 0.5, 0.2, C_FIRE, 0.9, 1, 0, 0, 0);
          }
          if (b.repair && Math.random() < adt * 8)
            this.sparks(
              b.x + (Math.random() - 0.5) * b.size * 0.7,
              gy + M.height * 0.6,
              b.y + (Math.random() - 0.5) * b.size * 0.7,
              2,
              C_SPARK,
              2.5,
            );
        }
      }
      // il proprio quartier generale invisibile: un cerchio mostra da quanto vicino bisogna arrivare per scoprirlo
      if (b.type === 'centro' && b.team === me && b.mods.includes('invisibile') && this.selection.has(b.id)) this._decal(b.x, b.y, HQ_CLOAK * 2, t * 0.2, C_MOVE, 0.7, 0);
      if (this.selection.has(b.id)) {
        this._decal(b.x, b.y, b.size * 1.12, 0, C_SEL, 0.9, 5);
        const gun = gunOf(b);
        if (gun) this._reach(b.x, b.y, gun.range + (sim.high(b.x, b.y) ? HIGH_RANGE : 0), false, C_SEL, 0.85);
        if (b.type === 'fabbrica') {
          this._decal(b.rx, b.ry, 1.5 + Math.sin(t * 4) * 0.15, t, C_MOVE, 0.95, 2);
        }
      }
    }
    for (const k in this.pB) {
      this.pB[k].body.end();
      for (const p of this.pB[k].parts) p.end();
    }
    for (const k in this.pC) for (const q of this.pC[k]) for (const p of q) p.end();
    this.pFlag.end();
    // mirino fisso sui bersagli scelti dal giocatore
    for (let i = 0; i < this.focus.length; i++) {
      const e = sim.byId.get(this.focus[i]);
      if (!e) continue;
      const sz = (e.isB ? e.size * 1.5 : 2.4) + Math.sin(t * 6) * 0.2;
      this._decal(e.x, e.y, sz, t * 0.8, C_RED, 0.95, 3);
    }

    // ---- proiettili
    // le proprie mine; quelle nemiche non si vedono mai
    this.pMine.begin();
    for (const m of sim.mines)
      if (!sim.foes(m.team, me) || !this.fogEnabled) {
        mBase(_m1, m.x, this.groundY(m.x, m.y), m.y, 0);
        _m1.scale(MINE_S);
        this.pMine.add(_m1, TEAM_LIN[m.team]);
      }
    this.pMine.end();
    this.pProj.begin();
    for (const p of sim.projectiles) {
      const x = p.px + (p.x - p.px) * alpha,
        z = p.py + (p.y - p.py) * alpha;
      if (!this.seen(x, z)) continue;
      const rem = Math.hypot(p.tx - x, p.ty - z),
        pr = Math.max(0, Math.min(1, 1 - rem / Math.max(0.5, p.dist0)));
      const rocket = ROCKETS.has(p.wp),
        from = sim.byId.get(p.src),
        to = sim.byId.get(p.tid),
        y0 = (from ? this.unitY(from) : this.groundY(x, z)) + (rocket && from && from.isB ? 1.1 : 0),
        y1 = to ? this.unitY(to) : this.groundY(p.tx, p.ty);
      const arc = rocket ? 1.0 + p.dist0 * 0.16 : 0.12;
      const y = y0 + (y1 - y0) * pr + 0.95 + Math.sin(pr * Math.PI) * arc,
        yaw = Math.atan2(p.ty - z, p.tx - x),
        pitch = Math.cos(pr * Math.PI) * arc * 0.5;
      _e1.set(0, -yaw, Math.atan(pitch), 'YZX');
      _q1.setFromEuler(_e1);
      const sc = rocket ? (from && from.isB ? 2 : 1.5) : 1.1;
      _m1.compose(_v1.set(x, y, z), _q1, _v2.set(sc, sc, sc));
      this.pProj.add(_m1, null);
      if (adt > 0) {
        if (rocket) {
          this.spawn(
            x,
            y,
            z,
            (Math.random() - 0.5) * 0.3,
            0.1,
            (Math.random() - 0.5) * 0.3,
            0.55,
            0.22,
            0.6,
            C_SMOKE_L,
            0.5,
            0,
            0,
            0,
            0,
          );
          this.spawn(
            x - Math.cos(yaw) * 0.25,
            y,
            z - Math.sin(yaw) * 0.25,
            0,
            0,
            0,
            0.07,
            0.6,
            0.3,
            C_FIRE,
            1,
            1,
            3,
            0,
            0,
          );
        } else this.spawn(x, y, z, 0, 0, 0, 0.1, 0.5, 0.15, C_FIRE2, 0.9, 1, 3, 0, 0);
      }
    }
    this.pProj.end();

    // ---- segni sul terreno: aloni dei cristalli, bruciature, ordini, cantiere fantasma
    for (const f of sim.fields)
      if (this.fogEnabled ? f.cells.some((i) => sim.teams[me].ore[i] > 0) && sim.explored(me, f.x, f.y) : f.total > 0)
        this._decal(
          f.x,
          f.y,
          9 + 2 * Math.sin(t * 1.3 + f.id),
          0,
          C_COBALT,
          0.16 + 0.05 * Math.sin(t * 1.3 + f.id),
          1,
        );
    for (let i = this.scorch.length - 1; i >= 0; i--) {
      const s = this.scorch[i];
      s.t += adt;
      if (s.t > 45) {
        this.scorch.splice(i, 1);
        continue;
      }
      this._decal(s.x, s.y, s.s * 1.25, i * 1.3, C_BLACK, 0.5 * Math.min(1, (45 - s.t) / 10), 6);
    }
    for (let i = this.markers.length - 1; i >= 0; i--) {
      const mk = this.markers[i];
      mk.t += dt;
      const L = mk.type === 'built' ? 0.9 : mk.type === 'site' ? 2.4 : mk.type === 'move' || mk.type === 'attack' ? 1 : 0.6;
      if (mk.t > L) {
        this.markers.splice(i, 1);
        continue;
      }
      const k = mk.t / L;
      if (mk.type === 'move') this._decal(mk.x, mk.y, 2.4 - k * 1.2, 0, C_MOVE, 1 - k * k, 2);
      else if (mk.type === 'attack') this._decal(mk.x, mk.y, 3.4 - k * 1.4, k * 1.5, C_RED, 1 - k * k, 3);
      else if (mk.type === 'harvest') this._decal(mk.x, mk.y, 1.9 - k * 0.9, 0, C_GREEN, 1 - k, 2);
      else if (mk.type === 'site') {
        const q = (k * 3) % 1;
        this._decal(mk.x, mk.y, 3 + q * 7, 0, C_YELLOW, (1 - q) * (1 - k * 0.5), 2);
      } else this._decal(mk.x, mk.y, 2 + k * 6, 0, C_SEL, (1 - k) * 0.8, 2);
    }
    if (this.guideRing) {
      // la guida indica un punto della mappa
      const q = this.guideRing,
        k = (t * 0.9) % 1;
      this._decal(q.x, q.y, q.size * (1.25 - 0.25 * k), 0, C_YELLOW, 0.55 + 0.45 * (1 - k), 2);
    }
    if (this.ghost) {
      const g = this.ghost,
        s = BUILDINGS[g.type].size,
        col = g.ok ? C_OK : C_BAD;
      this._decal(g.x + s / 2, g.y + s / 2, s * 1.05, 0, col, 0.95, 5);
      const gun = BUILDINGS[g.type].gun;
      if (gun) this._reach(g.x + s / 2, g.y + s / 2, gun.range + (sim.high(g.x + s / 2, g.y + s / 2) ? HIGH_RANGE : 0), false, col, 0.95);
      // l'edificio in trasparenza luminosa: lo stesso modello, colorato di verde o rosso
      const P = this.pB[g.type];
      mBase(_m1, g.x + s / 2, this.groundY(g.x + s / 2, g.y + s / 2), g.y + s / 2, 0);
      // un'istanza in più in coda a quelle vere, colorata di verde o di rosso
      P.body.mesh.count = P.body.n + 1;
      P.body.mesh.visible = true;
      P.body.mesh.instanceMatrix.array.set(_m1.elements, P.body.n * 16);
      P.body.mesh.instanceColor.array.set(g.ok ? GHOST_OK : GHOST_BAD, P.body.n * 3);
      P.body.mesh.instanceMatrix.needsUpdate = true;
      P.body.mesh.instanceColor.needsUpdate = true;
    }
    this.dPos.needsUpdate = this.dCol.needsUpdate = this.dCell.needsUpdate = true;
    this.decals.geometry.instanceCount = this.dN;
    this.decals.visible = this.dN > 0;
    this.hPos.needsUpdate = this.hBar.needsUpdate = true;
    this.bars.geometry.instanceCount = this.hN;
    this.bars.visible = this.hN > 0;

    this._particles(adt);
    this._beams(adt);
    this._debris(adt);

    this.r.setViewport(0, 0, this.w, this.h);
    this.r.setScissorTest(false);
    this.r.render(this.scene, this.camera);
    if (this.pvRect && this.pvDesign) this._renderPreview(dt);
  }

  _renderPreview(dt) {
    const r = this.r,
      rc = this.pvRect,
      d = this.pvDesign;
    this.pvPhase = ((this.pvPhase || 0) + dt * 0.9) % 1;
    this.pvSpin = (this.pvSpin || 0) + dt * 0.5;
    this._pvMech(d.ch, d.wp, this.pvPhase, 1);
    this.pvGroup.rotation.y = this.pvSpin;
    const h = GFX.MECH_DIM[d.ch].h;
    this.pvCam.aspect = rc.w / rc.h;
    this.pvCam.fov = 28;
    this.pvCam.updateProjectionMatrix();
    // in un riquadro stretto la telecamera arretra, così il mech si vede intero
    const far = Math.max(1, 0.72 / this.pvCam.aspect);
    this.pvCam.position.set(0, 2.3 * far, 5.4 * far);
    this.pvCam.lookAt(0, 0.85, 0);
    const y = this.h - rc.y - rc.h;
    r.setViewport(rc.x, y, rc.w, rc.h);
    r.setScissor(rc.x, y, rc.w, rc.h);
    r.setScissorTest(true);
    const old = r.getClearColor(new THREE.Color());
    r.setClearColor(0x232a33, 1);
    r.autoClear = false;
    r.clear(true, true, false);
    this.shared.uFogOn.value = 0;
    const sm = r.shadowMap.enabled;
    r.shadowMap.autoUpdate = false;
    r.render(this.pv, this.pvCam);
    r.shadowMap.autoUpdate = true;
    r.shadowMap.enabled = sm;
    this.shared.uFogOn.value = this.fogEnabled ? 1 : 0;
    r.autoClear = true;
    r.setClearColor(old, 1);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.w, this.h);
  }

  // Zona di tiro: un cerchio che si accorcia dove una montagna ferma i colpi
  _reach(x, y, r, fly, col, a) {
    const g = this.reachGeo,
      p = g.attributes.position.array,
      c = g.attributes.color.array,
      gy = Math.max(this.groundY(x, y), 0.02) + 0.06,
      seen = this.fogEnabled ? this.sim.teams[this.player].explored : null;
    let k = 0;
    const put = (px, pz, al) => {
      p[k * 3] = px;
      p[k * 3 + 1] = gy;
      p[k * 3 + 2] = pz;
      c[k * 4] = col[0];
      c[k * 4 + 1] = col[1];
      c[k * 4 + 2] = col[2];
      c[k * 4 + 3] = al;
      k++;
    };
    const R = this.reachR;
    for (let i = 0; i < REACH_N; i++) {
      const q = (i / REACH_N) * Math.PI * 2;
      R[i] = fly ? r : r * this.sim.shotReach(x, y, x + Math.cos(q) * r, y + Math.sin(q) * r, seen);
    }
    for (let i = 0; i < REACH_N; i++) {
      const j = (i + 1) % REACH_N,
        q = (i / REACH_N) * Math.PI * 2,
        w = ((i + 1) / REACH_N) * Math.PI * 2,
        cq = Math.cos(q),
        sq = Math.sin(q),
        cw = Math.cos(w),
        sw = Math.sin(w),
        A = R[i],
        B = R[j];
      put(x, y, 0.07 * a);
      put(x + cw * B, y + sw * B, 0.07 * a);
      put(x + cq * A, y + sq * A, 0.07 * a);
      const full = A > r - 0.01 && B > r - 0.01;
      if (full && i % 4 === 3) continue; // tratteggio; dove il colpo è fermato la linea è continua
      const e = 0.06 + r * 0.006,
        px = x + cq * A, pz = y + sq * A, qx = x + cw * B, qz = y + sw * B,
        L = Math.hypot(qx - px, qz - pz) || 1,
        nx = (-(qz - pz) / L) * e, nz = ((qx - px) / L) * e;
      for (const [vx, vz] of [[px - nx, pz - nz], [px + nx, pz + nz], [qx + nx, qz + nz], [px - nx, pz - nz], [qx + nx, qz + nz], [qx - nx, qz - nz]]) put(vx, vz, a);
    }
    g.setDrawRange(0, k);
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    this.reachMesh.visible = true;
  }
  _decal(x, z, size, rot, col, a, cell) {
    if (this.dN >= this.DC) return;
    const i = this.dN++,
      p = this.dPos.array,
      c = this.dCol.array;
    p[i * 4] = x;
    p[i * 4 + 1] = z;
    p[i * 4 + 2] = size;
    p[i * 4 + 3] = rot;
    c[i * 4] = col[0];
    c[i * 4 + 1] = col[1];
    c[i * 4 + 2] = col[2];
    c[i * 4 + 3] = a;
    const h = this.dCell.array;
    h[i * 4] = cell;
    h[i * 4 + 1] = h[i * 4 + 2] = h[i * 4 + 3] = 0;
    if (this.terrain && !this.terrain.flat) {
      // i segni piccoli seguono la pendenza, quelli grandi restano piani
      h[i * 4 + 1] = Math.max(this.groundY(x, z), size > 4 ? 0.02 : -1);
      if (size <= 4) {
        const q = 0.6;
        h[i * 4 + 2] = (this.groundY(x + q, z) - this.groundY(x - q, z)) / (2 * q);
        h[i * 4 + 3] = (this.groundY(x, z + q) - this.groundY(x, z - q)) / (2 * q);
      }
    }
  }
  _bar(x, y, z, frac, wPx, kind) {
    if (this.hN >= this.HC) return;
    const i = this.hN++,
      p = this.hPos.array,
      b = this.hBar.array;
    p[i * 3] = x;
    p[i * 3 + 1] = y + this.groundY(x, z);
    p[i * 3 + 2] = z;
    b[i * 3] = Math.max(0, Math.min(1, frac));
    b[i * 3 + 1] = wPx;
    b[i * 3 + 2] = kind;
  }

  _particles(dt) {
    const P = this.P,
      pos = this.pPos.array,
      col = this.pCol.array,
      misc = this.pMisc.array;
    let n = 0;
    for (let i = 0; i < this.PC; i++) {
      if (!this.pAlive[i]) continue;
      const o = i * 20;
      P[o + 6] -= dt;
      if (P[o + 6] <= 0) {
        this.pAlive[i] = 0;
        continue;
      }
      const dr = Math.max(0, 1 - P[o + 19] * dt);
      P[o + 3] *= dr;
      P[o + 5] *= dr;
      P[o + 4] = P[o + 4] * dr - P[o + 18] * dt;
      P[o] += P[o + 3] * dt;
      P[o + 1] += P[o + 4] * dt;
      P[o + 2] += P[o + 5] * dt;
      const fl = P[o + 18] > 0 ? this.groundY(P[o], P[o + 2]) + 0.03 : -9;
      if (P[o + 1] < fl) {
        P[o + 1] = fl;
        P[o + 4] *= -0.3;
      }
      P[o + 16] += P[o + 17] * dt;
      const k = 1 - P[o + 6] / P[o + 7];
      const fade = P[o + 14] > 0.5 ? 1 - k : Math.min(1, k * 6) * (1 - k) * (1 - k * 0.3);
      pos[n * 4] = P[o];
      pos[n * 4 + 1] = P[o + 1];
      pos[n * 4 + 2] = P[o + 2];
      pos[n * 4 + 3] = P[o + 8] + (P[o + 9] - P[o + 8]) * Math.sqrt(k);
      col[n * 4] = P[o + 10];
      col[n * 4 + 1] = P[o + 11];
      col[n * 4 + 2] = P[o + 12];
      col[n * 4 + 3] = P[o + 13] * fade;
      misc[n * 3] = P[o + 15];
      misc[n * 3 + 1] = P[o + 16];
      misc[n * 3 + 2] = P[o + 14];
      n++;
    }
    this.pPos.needsUpdate = this.pCol.needsUpdate = this.pMisc.needsUpdate = true;
    this.particles.geometry.instanceCount = n;
    this.particles.visible = n > 0;
    this.pCount = n;
  }
  _beams(dt) {
    const A = this.bA.array,
      B = this.bB.array,
      C = this.bCol.array;
    let n = 0;
    for (const b of this.beamList) {
      if (!b.on) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.on = false;
        continue;
      }
      const k = 1 - b.life / b.max;
      let ax = b.ax,
        ay = b.ay,
        az = b.az,
        bx = b.bx,
        by = b.by,
        bz = b.bz,
        w = b.w,
        f = 1 - k;
      if (b.tracer) {
        // un trattino luminoso che corre dalla canna al bersaglio
        const t0 = Math.max(0, k * 1.3 - 0.35),
          t1 = Math.min(1, k * 1.3);
        ax = b.ax + (b.bx - b.ax) * t0;
        ay = b.ay + (b.by - b.ay) * t0;
        az = b.az + (b.bz - b.az) * t0;
        bx = b.ax + (b.bx - b.ax) * t1;
        by = b.ay + (b.by - b.ay) * t1;
        bz = b.az + (b.bz - b.az) * t1;
        f = 1;
      } else {
        w *= -(0.5 + 0.5 * f);
        f = 1;
      }
      A[n * 3] = ax;
      A[n * 3 + 1] = ay;
      A[n * 3 + 2] = az;
      B[n * 3] = bx;
      B[n * 3 + 1] = by;
      B[n * 3 + 2] = bz;
      C[n * 4] = b.r * f;
      C[n * 4 + 1] = b.g * f;
      C[n * 4 + 2] = b.b * f;
      C[n * 4 + 3] = w;
      n++;
    }
    n = this._rays(n);
    this.bA.needsUpdate = this.bB.needsUpdate = this.bCol.needsUpdate = true;
    this.beams.geometry.instanceCount = n;
    this.beams.visible = n > 0;
  }
  _debris(dt) {
    const P = this.pDebris;
    P.begin();
    for (const d of this.debris) {
      if (!d.on) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.on = false;
        continue;
      }
      d.vy -= 14 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.rx += d.wx * dt;
      d.ry += d.wy * dt;
      const fl = this.groundY(d.x, d.z) + d.s * 0.5;
      if (d.y < fl) {
        d.y = fl;
        d.vy *= -0.35;
        d.vx *= 0.6;
        d.vz *= 0.6;
        d.wx *= 0.5;
        d.wy *= 0.5;
        if (Math.abs(d.vy) < 0.6) d.vy = 0;
      }
      const s = d.s * Math.min(1, d.life * 2);
      _e1.set(d.rx, d.ry, 0, 'XYZ');
      _q1.setFromEuler(_e1);
      _m1.compose(_v1.set(d.x, d.y, d.z), _q1, _v2.set(s * 1.6, s, s * 1.2));
      P.add(_m1, d.col);
    }
    P.end();
  }
  info() {
    const i = this.r.info;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      particles: this.pCount || 0,
    };
  }
}

const C_DUST = hex3(0xe6c79a),
  C_FLASH = hex3(0xfff2c0),
  C_FIRE = hex3(0xff9a2e),
  C_FIRE2 = hex3(0xffd060),
  C_SMOKE = hex3(0x3a3633),
  C_SMOKE_L = hex3(0xd8d2c8),
  C_SPARK = hex3(0xffe08a),
  C_ARC = hex3(0x7fe4ff),
  C_MUZZLE = hex3(0xfff0a0);
const ROCKETS = new Set(['missili', 'lanciamissili']);
const C_GREEN = hex3(0x66ff7a),
  C_COBALT = hex3(0x3f7dff),
  C_SEL = hex3(0xf2fffb),
  C_GROUP = [0xffc94a, 0x4fe0ee, 0xff86cf, 0x86ee6a].map(hex3), // come i pulsanti A B C D (gruppi.js)
  C_MOVE = hex3(0x8dffb0),
  C_RED = hex3(0xff4433),
  C_CLOAK = hex3(0x4fd8ff),
  C_BLACK = hex3(0x1a1512),
  C_YELLOW = hex3(0xffc531),
  C_OK = hex3(0x62ff86),
  C_BAD = hex3(0xff4a3a);
const C_WHITE = [0.85, 0.87, 0.88],
  C_GREY = [0.3, 0.33, 0.37],
  C_DARK = [0.05, 0.06, 0.08];
const GHOST_OK = [0.2, 1.6, 0.5],
  GHOST_BAD = [2.0, 0.2, 0.15];
// modello di un edificio: la torretta cambia aspetto a ogni livello
// un edificio nemico com'era quando lo si è visto: niente barra della vita né lavori in corso
function remembered(k) {
  return { ...k, isB: true, hp: 1, maxHp: 1, done: k.done !== false, progress: k.progress ?? 1, aim: k.aim || 0, queue: [], up: null, res: null };
}
function mkey(b) {
  // quartier generale: cannone più grosso con fuoco e gittata, piastre con vita e corazza
  if (b.type === 'centro' && b.mods && b.mods.length)
    return 'centro' + (b.mods.some((m) => m === 'fuoco' || m === 'gittata') ? 'G' : '') + (b.mods.some((m) => m === 'vita' || m === 'corazza') ? 'A' : '');
  return isTurret(b.type) && b.lvl > 1 ? b.type + b.lvl : b.type;
}

// divide una geometria in riquadri di lato size: i vertici restano in comune, ogni riquadro ha i suoi triangoli
function tiles(geo, size) {
  const pos = geo.attributes.position,
    idx = geo.index ? geo.index.array : null,
    n = idx ? idx.length : pos.count,
    parts = new Map();
  for (let i = 0; i < n; i += 3) {
    const a = idx ? idx[i] : i,
      b = idx ? idx[i + 1] : i + 1,
      c = idx ? idx[i + 2] : i + 2,
      key = Math.floor(pos.getX(a) / size) + ',' + Math.floor(pos.getZ(a) / size);
    let q = parts.get(key);
    if (!q) parts.set(key, (q = { ids: [], box: new THREE.Box3() }));
    q.ids.push(a, b, c);
    for (const v of [a, b, c]) q.box.expandByPoint(_tv.fromBufferAttribute(pos, v));
  }
  return [...parts.values()].map((q) => {
    const g = new THREE.BufferGeometry();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setIndex(pos.count > 65535 ? new THREE.Uint32BufferAttribute(q.ids, 1) : new THREE.Uint16BufferAttribute(q.ids, 1));
    g.boundingBox = q.box;
    g.boundingSphere = q.box.getBoundingSphere(new THREE.Sphere());
    return g;
  });
}
const _tv = new THREE.Vector3();
