
// ============================================================================
// engine/presentation/post.js — 屏幕空间后处理管线 (SSAO + 云海/边界浓雾 + 移轴景深 + Bloom + 调色)
//
// 【渲染管线顺序 (renderFrame)】
// 1. T.scene : 内部分辨率的 HDR 场景颜色 + 深度。满雾时通常跳过；换图预热通过 R.forceSceneRender 强制提交场景，景深仍跳过。
// 2. M.atmo  : 屏幕空间环境光遮蔽 (SSAO) + 低洼流雾 + 边界距离场薄雾 (uPlayMap) + 屏幕空间云层转场 (evalCloud)
// 3. M.dof   : 基于单位焦点图 (uFocusMap) 的微缩移轴散景模糊（保护友方附近区域，不按模型豁免景深）
// 4. M.bright / M.blur : 双金字塔泛光 (Bloom)
// 5. M.comp / M.up     : Filmic 色调映射、暗角、8×8 Bayer 有序抖动与亚像素锐利上采样
// ============================================================================

const R = {
  renderer: null, scene: null, cam: null, canvas: null,
  dw: 2, dh: 2, iw: 2, ih: 2, maxIH: 620, maxPix: 690000, quality: 1, cssW: 2, cssH: 2, safe: [0, 0, 0, 0], lite: 0, opt: !HASH.noopt,
  viewH: 27, fitW: 45, fitTall: 33, shiftY: 0, px: 0.04,
  sub: new THREE.Vector2(), ditherOfs: new THREE.Vector2(),
  focusZ: 60, fade: 0, fogCover: 0, exposure: 1.0,
  rt: {}, mats: {}, fsScene: null, fsCam: null, fsMesh: null,
  NL: 12, lightPos: [], lightCol: [],
  playOrigin: new THREE.Vector3(0, 0, 112), fogParams: new THREE.Vector4(-1.2, 15.5, 0, 0),
};

// Share the opaque threshold between the shader and the scene/DoF fast path.
const FULL_FOG = 0.96;
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const GLSL_BAYER = `
float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(0.5 * a) * 0.25 + bayer2(a); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

const GLSL_CLOUD = `
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
vec3 evalCloud(vec2 cloudXZ, out float cb){
  float c1 = vn(cloudXZ * 0.065 + uWind * 1.35);
  float c2 = vn(cloudXZ * 0.17 - uWind * 2.05);
  float c3 = vn(cloudXZ * 0.38 + uWind * 3.1);
  cb = c1 * 0.55 + c2 * 0.32 + c3 * 0.13;
  return mix(uFogDeep * 0.95, uFogCol * (1.35 + 0.65 * cb), 0.35 + 0.65 * smoothstep(0.22, 0.82, cb));
}
// Screen-anchored banks, shared by the campaign and the title-screen transition.
float cloudTransition(vec2 uv, float aspect, float cover, out vec3 color){
  const float fullFog = ${FULL_FOG};
  vec2 cloudXZ = uv * vec2(66.0 * clamp(aspect, 0.6, 2.5), 66.0);
  float billow;
  color = evalCloud(cloudXZ + cover * vec2(13.0, -8.0), billow);
  if (cover >= fullFog) return 1.0;
  // Two offset banks roll across from opposite sides, with broad lobes and a veil ahead of them.
  float x = uv.x - 0.5;
  float travel = min(1.0 - uv.y + 0.48 * x, uv.y + 0.18 - 0.38 * x);
  float front = mix(-0.50, 0.78, cover / fullFog) - travel + (billow - 0.5) * 0.76;
  float veil = 0.34 * smoothstep(-0.27, 0.08, front);
  float fog = mix(veil, 1.0, smoothstep(-0.11, 0.24, front)) * smoothstep(0.0, 0.14, cover);
  return mix(fog, 1.0, smoothstep(0.77, fullFog, cover));
}
`;
const GLSL_FILMIC = `vec3 filmic(vec3 x){ x = max(x, 0.0); return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }`;

function fsMat(frag, uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
}

function screenTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  return g;
}

function initRenderer() {
  const canvas = R.canvas = document.getElementById('gl');
  const r = R.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  r.setPixelRatio(1);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  r.toneMapping = THREE.NoToneMapping;
  r.setClearColor(new THREE.Color(0.0035, 0.005, 0.011), 1);
  r.info.autoReset = false;
  R.scene = new THREE.Scene();
  R.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 280);
  R.scene.add(R.cam);
  for (let i = 0; i < R.NL; i++) { R.lightPos.push(new THREE.Vector3()); R.lightCol.push(new THREE.Vector3()); }

  R.fsScene = new THREE.Scene(); R.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  R.fsMesh = new THREE.Mesh(screenTriangle(), null); R.fsMesh.frustumCulled = false; R.fsScene.add(R.fsMesh);

  R.focusData = new Uint8Array(64 * 64 * 4);
  R.focusU32 = new Uint32Array(R.focusData.buffer);
  R.focusTex = new THREE.DataTexture(R.focusData, 64, 64, THREE.RGBAFormat, THREE.UnsignedByteType);
  R.focusTex.minFilter = THREE.LinearFilter;
  R.focusTex.magFilter = THREE.LinearFilter;
  R.focusTex.wrapS = THREE.ClampToEdgeWrapping;
  R.focusTex.wrapT = THREE.ClampToEdgeWrapping;
  R.focusTex.needsUpdate = true;

  R.playData = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < R.playData.length; i += 4) { R.playData[i] = 0; R.playData[i + 3] = 255; }
  R.playTex = new THREE.DataTexture(R.playData, 128, 128, THREE.RGBAFormat, THREE.UnsignedByteType);
  R.playTex.minFilter = THREE.LinearFilter;
  R.playTex.magFilter = THREE.LinearFilter;
  R.playTex.wrapS = THREE.ClampToEdgeWrapping;
  R.playTex.wrapT = THREE.ClampToEdgeWrapping;
  R.playTex.needsUpdate = true;

  const M = R.mats;
  M.atmo = fsMat(`
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D uFocusMap; uniform sampler2D uPlayMap;
uniform mat4 uInvVP; uniform vec3 uCamDir; uniform vec2 uPx; uniform float uTime; uniform vec3 uFocusOrigin;
uniform vec3 uPlayArea; uniform vec4 uFogP; uniform vec3 uFogCol; uniform vec3 uFogDeep;
uniform vec3 uLightPos[${R.NL}]; uniform vec3 uLightCol[${R.NL}];
uniform vec3 uMistAmb; uniform vec4 uMist;
uniform vec3 uAO;
uniform vec2 uDither; uniform vec2 uWind;
${GLSL_BAYER}
vec3 wpos(vec2 uv, float d){ vec4 p = uInvVP * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec2 planeXZ(vec3 p, vec3 dir, float h){ return p.xz + dir.xz * ((h - p.y) / min(dir.y, -0.2)); }
${GLSL_CLOUD}
void main(){
  float cover = min(uFogP.z, ${FULL_FOG});
  float tFog = 0.0;
  vec3 transitionCloud = vec3(0.0);
  if (cover > 0.0) {
    tFog = cloudTransition(vUv, uPx.y / uPx.x, cover, transitionCloud);
    if (tFog >= 1.0) {
      gl_FragColor = vec4(transitionCloud, 0.0);
      return;
    }
  }
  vec3 col = texture2D(tColor, vUv).rgb;
  float d = texture2D(tDepth, vUv).x;
  vec2 qc = (vUv - 0.5) * vec2(1.0, 0.9);
  float centerBlur = smoothstep(0.18, 0.42, length(qc));
  float unitBlur = 1.0;
  vec3 P;
  vec3 L = uMistAmb;
  if (d < 0.9999) {
    P = wpos(vUv, d);
    vec2 fuv = (P.xz - uFocusOrigin.xy) / uFocusOrigin.z + 0.5;
    if (fuv.x >= 0.0 && fuv.x <= 1.0 && fuv.y >= 0.0 && fuv.y <= 1.0) {
      unitBlur = 1.0 - smoothstep(0.08, 0.42, texture2D(uFocusMap, fuv).r);
    }
    float dr = texture2D(tDepth, vUv + vec2(uPx.x, 0.0)).x, dl = texture2D(tDepth, vUv - vec2(uPx.x, 0.0)).x;
    float du = texture2D(tDepth, vUv + vec2(0.0, uPx.y)).x, dd = texture2D(tDepth, vUv - vec2(0.0, uPx.y)).x;
    vec3 ddx = abs(dr - d) < abs(d - dl) ? wpos(vUv + vec2(uPx.x, 0.0), dr) - P : P - wpos(vUv - vec2(uPx.x, 0.0), dl);
    vec3 ddy = abs(du - d) < abs(d - dd) ? wpos(vUv + vec2(0.0, uPx.y), du) - P : P - wpos(vUv - vec2(0.0, uPx.y), dd);
    vec3 N = normalize(cross(ddx, ddy)); if (dot(N, uCamDir) > 0.0) N = -N;
    float occ = 0.0, ang = bayer4(gl_FragCoord.xy + uDither) * 6.2831853;
    for (int i = 0; i < 10; i++) {
      float fi = (float(i) + 0.5) / 10.0, a = ang + float(i) * 2.39996;
      vec2 suv = vUv + vec2(cos(a), sin(a)) * uAO.y * sqrt(fi) * uPx;
      vec3 V = wpos(suv, texture2D(tDepth, suv).x) - P;
      float vv = dot(V, V);
      occ += max(0.0, dot(V, N) - 0.035) / (vv + 0.03) * step(vv, uAO.z);
    }
    float ao = clamp(1.0 - occ * uAO.x * 0.1, 0.0, 1.0);
    col *= ao;
    float n = vn(P.xz * 0.16 + uWind) * 0.65 + vn(P.xz * 0.47 - uWind * 1.7) * 0.35;
    float tau = min(uMist.z * 0.68 * exp(-(max(P.y, -1.0) - uMist.x) / uMist.y), 0.85) * smoothstep(0.34, 0.86, n) * smoothstep(-2.4, -1.1, P.y);
    float f = 1.0 - exp(-tau);
    vec3 Pm = P + vec3(0.0, 0.35, 0.0);
    for (int i = 0; i < ${R.NL}; i++) { vec3 dv = uLightPos[i] - Pm; L += uLightCol[i] / (dot(dv, dv) + 2.0); }
    col = mix(col, L * uMist.w, f);
  } else {
    P = wpos(vUv, 0.5);
  }
  vec2 groundXZ = planeXZ(P, uCamDir, 0.0);
  vec2 mistXZ = planeXZ(P, uCamDir, 3.5);
  vec2 puvS = (P.xz - uPlayArea.xy) / uPlayArea.z + 0.5;
  vec2 puvG = (groundXZ - uPlayArea.xy) / uPlayArea.z + 0.5;
  float outBox = max(max(abs(puvS.x - 0.5), abs(puvS.y - 0.5)), max(abs(puvG.x - 0.5), abs(puvG.y - 0.5)));
  float sdfS = texture2D(uPlayMap, clamp(puvS, 0.004, 0.996)).r * 64.0 - 24.0;
  float sdfG = texture2D(uPlayMap, clamp(puvG, 0.004, 0.996)).r * 64.0 - 24.0;
  float sdf = mix(sdfS, max(sdfS, sdfG), smoothstep(uFogP.x, uFogP.x + 4.0, sdfS));
  if (outBox > 0.49) sdf += (outBox - 0.49) * uPlayArea.z;
  float fn = vn(mistXZ * 0.095 + uWind * 0.85) * 0.62 + vn(mistXZ * 0.27 - uWind * 1.45) * 0.38;
  // Keep the apron opaque at its far edge, but let the near edge stay a thin haze.
  float falloff = smoothstep(uFogP.x - 1.5, uFogP.y, sdf + (fn - 0.5) * 5.4);
  float bFog = d >= 0.9999 ? 1.0 : falloff * (0.38 + 0.62 * falloff);
  bFog = max(bFog, smoothstep(0.445, 0.495, outBox));
  if (bFog > 0.001) {
    vec3 borderMist = mix(uFogDeep * 0.95, uFogCol * (1.12 + 0.40 * fn), 0.45 + 0.55 * fn)
      + (L - uMistAmb) * (0.035 * (1.0 - bFog));
    if (bFog > 0.42) {
      float cb;
      vec3 cloudCol = evalCloud(planeXZ(P, uCamDir, 10.0), cb);
      borderMist = mix(borderMist, cloudCol, smoothstep(0.42, 0.96, bFog));
    }
    col = mix(col, borderMist, bFog);
  }
  col = mix(col, transitionCloud, tFog);
  float edgeBlur = smoothstep(0.12, 0.70, bFog) * 0.38;
  float outBlur = max(centerBlur * unitBlur, edgeBlur) * (1.0 - smoothstep(0.55, 0.90, max(bFog, tFog)));
  gl_FragColor = vec4(col, outBlur);
}`, {
    tColor: { value: null }, tDepth: { value: null }, uFocusMap: { value: R.focusTex }, uPlayMap: { value: R.playTex },
    uFocusOrigin: { value: new THREE.Vector3(0, 0, 64) }, uPlayArea: { value: R.playOrigin }, uFogP: { value: R.fogParams },
    uFogCol: { value: new THREE.Vector3(0.028, 0.070, 0.072) }, uFogDeep: { value: new THREE.Vector3(0.016, 0.042, 0.045) },
    uInvVP: { value: new THREE.Matrix4() }, uCamDir: { value: new THREE.Vector3() }, uPx: { value: new THREE.Vector2() }, uTime: SH.uTime,
    uLightPos: { value: R.lightPos }, uLightCol: { value: R.lightCol }, uMistAmb: { value: new THREE.Vector3(0.05, 0.08, 0.14) }, uMist: { value: new THREE.Vector4(-0.3, 0.42, 0.75, 0.1) },
    uAO: { value: new THREE.Vector3(1.0, 18, 0.7) }, uDither: { value: R.ditherOfs }, uWind: { value: new THREE.Vector2() },
  });

  M.dof = fsMat(`
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uPx;
uniform vec4 uDof; uniform vec4 uNear;
uniform vec2 uDither;
${GLSL_BAYER}
float cocAt(float d){ float z = d - uDof.x; return z > 0.0 ? clamp((z - uDof.y) / uDof.z, 0.0, 1.0) * uDof.w : clamp((-z - uNear.x) / uNear.y, 0.0, 1.0) * uDof.w * uNear.z; }
void main(){
  vec4 c0 = texture2D(tColor, vUv);
  float blurMask = c0.a;
  float dc = texture2D(tDepth, vUv).x;
  float cc = max(cocAt(dc), blurMask * uDof.w * 0.55) * blurMask;
  vec3 col = c0.rgb; float tot = 1.0;
  if (cc < uNear.w) {
    float near = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982; vec2 o = vec2(cos(a), sin(a)) * uPx * uDof.w * (mod(float(i), 2.0) < 0.5 ? 0.95 : 0.5);
      float sd = texture2D(tDepth, vUv + o).x, sm = texture2D(tColor, vUv + o).a;
      if (sd < dc) near = max(near, max(cocAt(sd), sm * uDof.w * 0.55) * sm);
    }
    if (near < 0.5) { gl_FragColor = vec4(col, 1.0); return; }
  }
  float rad = 0.75, ang = bayer4(gl_FragCoord.xy + uDither) * 6.2831853;
  for (int i = 0; i < 40; i++) {
    ang += 2.39996323;
    vec2 tc = vUv + vec2(cos(ang), sin(ang)) * uPx * rad;
    vec4 sCol = texture2D(tColor, tc);
    float sd = texture2D(tDepth, tc).x, sc = max(cocAt(sd), sCol.a * uDof.w * 0.55) * sCol.a;
    if (sd > dc) sc = clamp(sc, 0.0, cc * 2.0);
    float m = smoothstep(rad - 0.5, rad + 0.5, sc);
    col += mix(col / tot, sCol.rgb, m); tot += 1.0;
    rad += 1.35 / rad; if (rad > uDof.w) break;
  }
  gl_FragColor = vec4(col / tot, 1.0);
}`, { tColor: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uDof: { value: new THREE.Vector4(0.3, 0.02, 0.06, 9) }, uNear: { value: new THREE.Vector4(0.05, 0.04, 0.5, 0.25) }, uDither: { value: R.ditherOfs } });

  M.bright = fsMat(`
precision highp float; varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uPx; uniform vec2 uThr;
void main(){
  vec3 c = texture2D(tColor, vUv + uPx * vec2(-0.5, -0.5)).rgb + texture2D(tColor, vUv + uPx * vec2(0.5, -0.5)).rgb + texture2D(tColor, vUv + uPx * vec2(-0.5, 0.5)).rgb + texture2D(tColor, vUv + uPx * vec2(0.5, 0.5)).rgb;
  c *= 0.25; float l = max(c.r, max(c.g, c.b));
  c *= smoothstep(uThr.x, uThr.x + uThr.y, l);
  gl_FragColor = vec4(min(c, vec3(24.0)), 1.0);
}`, { tColor: { value: null }, uPx: { value: new THREE.Vector2() }, uThr: { value: new THREE.Vector2(1.1, 1.6) } });
  M.blur = fsMat(`
precision highp float; varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uDir;
void main(){
  vec3 c = texture2D(tColor, vUv).rgb * 0.227027;
  c += (texture2D(tColor, vUv + uDir * 1.3846).rgb + texture2D(tColor, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture2D(tColor, vUv + uDir * 3.2308).rgb + texture2D(tColor, vUv - uDir * 3.2308).rgb) * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}`, { tColor: { value: null }, uDir: { value: new THREE.Vector2() } });

  M.comp = fsMat(`
precision highp float; varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tBloomA; uniform sampler2D tBloomB;
uniform vec4 uGrade;
uniform vec3 uBloom;
uniform vec3 uLift; uniform vec2 uDither; uniform vec2 uRes;
${GLSL_BAYER}
${GLSL_FILMIC}
void main(){
  vec3 c = texture2D(tColor, vUv).rgb;
  c += texture2D(tBloomA, vUv).rgb * uBloom.x + texture2D(tBloomB, vUv).rgb * uBloom.y;
  c *= uGrade.x;
  vec2 q = (vUv - 0.5) * vec2(1.0, 0.92);
  float vig = smoothstep(0.9, 0.3, length(q) * 1.25);
  c *= mix(1.0 - uGrade.z, 1.0, vig);
  c = filmic(c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uGrade.y);
  c += uLift * (1.0 - smoothstep(0.0, 0.3, l)) * mix(0.55, 1.0, vig);
  c = pow(c, vec3(1.0 / 2.2)) * uGrade.w;
  float b = bayer8(gl_FragCoord.xy + uDither);
  c = floor(c * uBloom.z + b) / uBloom.z;
  gl_FragColor = vec4(c, 1.0);
}`, {
    tColor: { value: null }, tBloomA: { value: null }, tBloomB: { value: null },
    uGrade: { value: new THREE.Vector4(1.0, 0.92, 0.55, 1.0) }, uBloom: { value: new THREE.Vector3(0.35, 0.5, 28) },
    uLift: { value: new THREE.Vector3(0.010, 0.016, 0.030) }, uDither: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() },
  });

  M.up = fsMat(`
precision highp float; varying vec2 vUv;
uniform sampler2D tColor; uniform vec2 uTex; uniform vec2 uOut; uniform vec2 uSub; uniform float uGrain; uniform float uSeed;
${GLSL_BAYER}
void main(){
  vec2 texel = vUv * uTex + uSub, scale = max(uOut / uTex, vec2(1.0));
  vec2 tf = floor(texel), f = texel - tf, region = 0.5 - 0.5 / scale, cen = f - 0.5;
  vec2 off = (cen - clamp(cen, -region, region)) * scale + 0.5;
  vec3 c = texture2D(tColor, (tf + off) / uTex).rgb;
  float g = hash12(gl_FragCoord.xy + uSeed) - 0.5;
  c += g * uGrain * (0.35 + 0.65 * (1.0 - dot(c, vec3(0.333))));
  gl_FragColor = vec4(c, 1.0);
}`, { tColor: { value: null }, uTex: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() }, uSub: { value: new THREE.Vector2() }, uGrain: { value: 0.035 }, uSeed: { value: 0 } });
}

function resizeRenderer() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const dw = Math.max(8, Math.floor(window.innerWidth * dpr)), dh = Math.max(8, Math.floor(window.innerHeight * dpr));
  R.dw = dw; R.dh = dh; R.dpr = dpr; R.cssW = dw / dpr; R.cssH = dh / dpr;
  { const el = document.getElementById('safe'), cs = el ? getComputedStyle(el) : null, v = k => cs ? Math.round((parseFloat(cs[k]) || 0) * dpr) : 0; R.safe = [v('paddingLeft'), v('paddingTop'), v('paddingRight'), v('paddingBottom')]; }
  R.renderer.setSize(dw, dh, false);
  const texel = Math.max(2, Math.sqrt(dw * dh / R.maxPix), Math.min(dw, dh) / R.maxIH);
  let ih = Math.round(dh / texel * R.quality);
  ih = Math.max(ih, Math.min(dh, 240));
  let iw = Math.max(8, Math.round(dw * ih / dh));
  if (iw > 1500) { ih = Math.round(ih * 1500 / iw); iw = 1500; }
  R.iw = iw; R.ih = ih;
  for (const k in R.rt) { R.rt[k].dispose(); if (R.rt[k].depthTexture) R.rt[k].depthTexture.dispose(); }
  const mk = (w, h, type, filter, depth) => {
    const t = new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: !!depth, stencilBuffer: false, generateMipmaps: false });
    if (depth) { t.depthTexture = new THREE.DepthTexture(w, h); t.depthTexture.type = THREE.UnsignedIntType; }
    return t;
  };
  const HF = THREE.HalfFloatType, NE = THREE.NearestFilter, LI = THREE.LinearFilter;
  R.rt.scene = mk(iw, ih, HF, NE, true);
  R.rt.atmo = mk(iw, ih, HF, NE, false);
  R.rt.dof = mk(iw, ih, HF, LI, false);
  const bw = Math.max(4, iw >> 1), bh = Math.max(4, ih >> 1), cw = Math.max(2, iw >> 2), ch = Math.max(2, ih >> 2);
  R.rt.bA = mk(bw, bh, HF, LI, false); R.rt.bA2 = mk(bw, bh, HF, LI, false);
  R.rt.bB = mk(cw, ch, HF, LI, false); R.rt.bB2 = mk(cw, ch, HF, LI, false);
  R.rt.final = mk(iw, ih, THREE.UnsignedByteType, LI, false);
  const hud = document.getElementById('hud'); if (hud) { hud.width = dw; hud.height = dh; }
}

function fsPass(mat, target) {
  R.fsMesh.material = mat; R.renderer.setRenderTarget(target); R.renderer.render(R.fsScene, R.fsCam);
}

function stampBattleFocus(stamp) {
  if (typeof G !== 'undefined') {
    const h = G.hero;
    if (h && !h.dead) stamp(h.x, h.z, 4);
    for (const f of G.men) if (!f.dead) stamp(f.x, f.z, 4);
    for (const t of G.towers) if (t.alive && (t.kind === 'archer' || t.kind === 'guard')) stamp(t.x, t.z, 4);
  }
}

function updateFocusMap(writeSources = stampBattleFocus) {
  const data = R.focusData, u32 = R.focusU32;
  if (!data || !u32) return;
  u32.fill(0);
  const ox = typeof CAM !== 'undefined' ? CAM.x : 0, oz = typeof CAM !== 'undefined' ? CAM.z : 0;
  const span = Math.max(64, Math.ceil((R.viewW || 45) * 1.3)), sc = 64 / span;
  R.focusSpan = span;
  const stamp = (wx, wz, wRad) => {
    const rad = Math.max(2, Math.round(wRad * sc));
    const gx = Math.round((wx - ox) * sc + 32), gz = Math.round((wz - oz) * sc + 32);
    if (gx < -rad || gx >= 64 + rad || gz < -rad || gz >= 64 + rad) return;
    const r2 = (rad + .6) * (rad + .6);
    const z0 = Math.max(0, gz - rad), z1 = Math.min(63, gz + rad);
    const x0 = Math.max(0, gx - rad), x1 = Math.min(63, gx + rad);
    for (let z = z0; z <= z1; z++) {
      const dz = z - gz, row = z * 64;
      for (let x = x0; x <= x1; x++) {
        const dx = x - gx, d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        const v = Math.round((1 - d2 / r2) * 255), idx = (row + x) * 4;
        if (v > data[idx]) data[idx] = v;
      }
    }
  };
  writeSources(stamp);
  R.focusTex.needsUpdate = true;
}

const _ivp = new THREE.Matrix4();
function renderFrame(refreshFocus = true) {
  const r = R.renderer, M = R.mats, T = R.rt, cam = R.cam;
  r.info.reset();
  const fullFog = R.fogCover >= FULL_FOG;
  if (!fullFog || R.forceSceneRender) {
    scheduleShadows(false);
    r.setRenderTarget(T.scene); r.render(R.scene, cam);
    if (!fullFog && refreshFocus) updateFocusMap();
    R.forceSceneRender = 0;
  }
  const px = M.atmo.uniforms.uPx.value.set(1 / R.iw, 1 / R.ih);
  let u = M.atmo.uniforms;
  u.tColor.value = T.scene.texture; u.tDepth.value = T.scene.depthTexture;
  u.uFocusOrigin.value.set(typeof CAM !== 'undefined' ? CAM.x : 0, typeof CAM !== 'undefined' ? CAM.z : 0, R.focusSpan || 64);
  R.fogParams.z = R.fogCover || 0;
  _ivp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); u.uInvVP.value.copy(_ivp);
  cam.getWorldDirection(u.uCamDir.value);
  u.uAO.value.y = 0.85 / R.px;
  u.uWind.value.set(SH.uTime.value * 0.05, SH.uTime.value * 0.021);
  fsPass(M.atmo, T.atmo);
  let postTex = T.atmo.texture;
  if (!fullFog) {
    u = M.dof.uniforms; u.tColor.value = T.atmo.texture; u.tDepth.value = T.scene.depthTexture; u.uPx.value.copy(px);
    const zr = cam.far - cam.near;
    const dsc = R.dofScale || 1;
    u.uDof.value.set((R.focusZ - cam.near) / zr, 3.2 * dsc / zr, 11.5 * dsc / zr, HASH.nodof || R.lite ? 0.6 : Math.max(2, Math.min(R.ih, R.iw * 1.6) * 0.0145));
    const nd = R.dofD || 20;
    u.uNear.value.set(Math.max(4 * dsc, 0.55 * nd) / zr, Math.max(6, nd) / zr, 0.6, R.opt ? 0.25 : -1);
    fsPass(M.dof, T.dof);
    postTex = T.dof.texture;
  }
  u = M.bright.uniforms; u.tColor.value = postTex; u.uPx.value.copy(px); fsPass(M.bright, T.bA);
  u = M.blur.uniforms;
  u.tColor.value = T.bA.texture; u.uDir.value.set(1 / T.bA.width, 0); fsPass(M.blur, T.bA2);
  u.tColor.value = T.bA2.texture; u.uDir.value.set(0, 1 / T.bA.height); fsPass(M.blur, T.bA);
  u.tColor.value = T.bA.texture; u.uDir.value.set(1 / T.bB.width, 0); fsPass(M.blur, T.bB2);
  u.tColor.value = T.bB2.texture; u.uDir.value.set(0, 1 / T.bB.height); fsPass(M.blur, T.bB);
  u.tColor.value = T.bB.texture; u.uDir.value.set(1.6 / T.bB.width, 0); fsPass(M.blur, T.bB2);
  u.tColor.value = T.bB2.texture; u.uDir.value.set(0, 1.6 / T.bB.height); fsPass(M.blur, T.bB);
  u = M.comp.uniforms; u.tColor.value = postTex; u.tBloomA.value = T.bA.texture; u.tBloomB.value = T.bB.texture;
  u.uGrade.value.x = R.exposure; u.uGrade.value.w = R.fade; u.uRes.value.set(R.iw, R.ih);
  // Release world-aligned post offsets as the screen-space clouds obscure the board.
  const worldDetail = 1 - smooth(.55, .94, R.fogCover);
  u.uDither.value.copy(R.ditherOfs).multiplyScalar(worldDetail);
  fsPass(M.comp, T.final);
  u = M.up.uniforms; u.tColor.value = T.final.texture; u.uTex.value.set(R.iw, R.ih); u.uOut.value.set(R.dw, R.dh); u.uSeed.value = (SH.uTime.value * 60 % 1000) * 7.13;
  u.uSub.value.copy(R.sub).multiplyScalar(worldDetail);
  fsPass(M.up, null);
}
