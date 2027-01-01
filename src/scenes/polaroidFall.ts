import {
  getVerifiedCovers,
  nextCoverVariant,
} from "../engine/albumCoverExtractor";
import { getCurrentStoryboardFrames } from "../engine/storyboardExtractor";
import {
  ART_CAMERA_DIST,
  ART_MESH_SUBDIV,
  ART_PERSPECTIVE_FOCAL,
  ART_SHADOW_MARGIN,
  ART_STEP_FPS,
} from "./artAbsorb";

export type PolaroidDepth = "far" | "behind" | "front";
export type PolaroidSource = "album" | "video";

interface ActivePolaroid {
  tex: WebGLTexture;
  chinTex: WebGLTexture;
  depth: PolaroidDepth;
  ageSec: number;
  durationSec: number;
  halfW: number;
  halfH: number;
  // 3D quadratic Bezier control points (aspect-scaled X in world units, Y-up)
  p0x: number;
  p0y: number;
  p0z: number;
  p1x: number;
  p1y: number;
  p1z: number;
  p2x: number;
  p2y: number;
  p2z: number;
  // 3D rotation endpoints (pitch, yaw, roll)
  pitchStart: number;
  pitchEnd: number;
  yawStart: number;
  yawEnd: number;
  rollStart: number;
  rollEnd: number;
  // Organic paper-flex, air-resistance flutter & pendulum sway
  flexBase: number;
  flutterAmp: number;
  flutterPhase: number;
  flutterFreq: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  shadowAlpha: number;
}

export interface PolaroidFallRenderer {
  setEnabled(enabled: boolean): void;
  setSource(source: PolaroidSource): void;
  setIntervalSec(sec: number): void;
  clear(): void;
  update(
    dt: number,
    width: number,
    height: number,
    trackTimeMs: number,
    isPlaying: boolean,
    canSpawn: boolean
  ): void;
  drawBehindBlobs(
    ctx: CanvasRenderingContext2D,
    maskCanvas?: HTMLCanvasElement | null,
    bgHex?: string
  ): void;
  drawBehind(ctx: CanvasRenderingContext2D): void;
  drawFront(ctx: CanvasRenderingContext2D): void;
  destroy(): void;
}

const MAX_ACTIVE_POLAROIDS = 4;

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_local;

uniform vec2 u_resolution;
uniform vec2 u_card_size; // (halfW, halfH)
uniform vec3 u_card_pos;
uniform vec3 u_card_rot;  // (pitch, yaw, roll)
uniform float u_focal;
uniform float u_cam_dist;
uniform float u_flex;
uniform float u_flutter_phase;
uniform float u_flutter_amp;

out vec2 v_local;
out vec3 v_world_normal;

mat3 rotX(float a) {
  float s = sin(a), c = cos(a);
  return mat3(1.0, 0.0, 0.0,  0.0, c, -s,  0.0, s, c);
}
mat3 rotY(float a) {
  float s = sin(a), c = cos(a);
  return mat3(c, 0.0, s,  0.0, 1.0, 0.0,  -s, 0.0, c);
}
mat3 rotZ(float a) {
  float s = sin(a), c = cos(a);
  return mat3(c, -s, 0.0,  s, c, 0.0,  0.0, 0.0, 1.0);
}

void main() {
  v_local = a_local;

  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  mat3 R = rotZ(u_card_rot.z) * rotY(u_card_rot.y) * rotX(u_card_rot.x);

  // Subtle paper-flex curl & air-resistance wave across the subdivided mesh
  vec2 cLocal = clamp(a_local, -1.0, 1.0);
  float maxDim = max(u_card_size.x, u_card_size.y);
  float cup = u_flex * (cLocal.x * cLocal.x * 0.65 + cLocal.y * cLocal.y * 0.35);
  float arg = cLocal.y * 2.4 + cLocal.x * 1.15 + u_flutter_phase;
  float wave = sin(arg) * u_flutter_amp;
  float sTw = sin(u_flutter_phase * 0.7);
  float edgeTwist = (cLocal.x * cLocal.y) * u_flutter_amp * 0.55 * sTw;
  float bendZ = (cup + wave + edgeTwist) * maxDim;

  // Analytic surface derivatives for smooth 3D curvature-based bend shading
  float dWave = cos(arg) * u_flutter_amp;
  float dzdx = (u_flex * 1.30 * cLocal.x + dWave * 1.15 + cLocal.y * u_flutter_amp * 0.55 * sTw) * (maxDim / max(0.001, u_card_size.x));
  float dzdy = (u_flex * 0.70 * cLocal.y + dWave * 2.40 + cLocal.x * u_flutter_amp * 0.55 * sTw) * (maxDim / max(0.001, u_card_size.y));
  vec3 localNormal = normalize(vec3(-dzdx, -dzdy, 1.0));
  v_world_normal = normalize(R * localNormal);

  vec3 local3 = vec3(a_local * u_card_size, bendZ);
  vec3 world = R * local3 + u_card_pos;

  // Perspective projection matching artAbsorb.ts (camera looks down -Z)
  float denom = max(0.35, u_cam_dist - world.z);
  vec2 p = world.xy * (u_focal / denom);

  vec2 uv = vec2(0.5) + vec2(p.x / aspect, p.y);
  vec2 ndc = uv * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_local;
in vec3 v_world_normal;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform sampler2D u_chin_tex;
uniform float u_alpha;
uniform float u_shadow_alpha;
uniform float u_brightness;
uniform vec3 u_bg_tint;
uniform float u_bg_tint_strength;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  if (u_alpha <= 0.002) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 absL = abs(v_local);
  float edgeDist = max(absL.x, absL.y);
  float aa = max(0.004, fwidth(edgeDist) * 1.15);

  // Outside physical Polaroid card [-1, 1]^2: soft offset cardstock drop shadow
  if (edgeDist > 1.0 + aa) {
    vec2 sh = abs(v_local - vec2(0.032, -0.042));
    float d = max(0.0, max(sh.x, sh.y) - 1.0);
    float shMask = 1.0 - smoothstep(0.0, 0.145, d);
    float shAlpha = shMask * shMask * u_shadow_alpha * u_alpha;
    if (shAlpha <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }
    fragColor = vec4(0.0, 0.0, 0.0, shAlpha);
    return;
  }

  // Classic Polaroid proportions (~6.5% top/left/right margins, ~24% bottom chin)
  float photoMinX = -0.87;
  float photoMaxX = 0.87;
  float photoMinY = -0.52;
  float photoMaxY = 0.87;

  // Warm off-white matte cardstock (#f1ebe0) with subtle multi-scale paper grain
  float gFine = hash21(floor(v_local * 145.0)) - 0.5;
  float gSoft = hash21(floor(v_local * 42.0)) - 0.5;
  float paperGrain = gFine * 0.022 + gSoft * 0.014;
  vec3 cardColor = vec3(0.945, 0.922, 0.878) + vec3(paperGrain);
  vec3 rimColor = vec3(0.22, 0.20, 0.185);

  vec3 rgb;
  if (!gl_FrontFacing) {
    // Realistic matte charcoal Polaroid backing with paper grain
    vec3 backBase = vec3(0.18, 0.175, 0.17);
    float grad = 0.026 * (v_local.y * 0.6 - v_local.x * 0.4);
    rgb = backBase + vec3(grad + paperGrain * 0.65);

    // Smooth recessed inner back-panel border
    float panelRim = 1.0 - smoothstep(0.004, 0.011, abs(edgeDist - 0.88));
    rgb = mix(rgb, vec3(0.28, 0.27, 0.26), panelRim * 0.68);

    // Subtle vintage Polaroid back-stripe & bottom seam
    if (v_local.y > -0.70 && v_local.y < -0.60 && absL.x < 0.82) {
      rgb = mix(rgb, vec3(0.24, 0.23, 0.22), 0.7);
    }
    float seam = 1.0 - smoothstep(0.003, 0.008, abs(v_local.y + 0.56));
    if (absL.x < 0.86) {
      rgb = mix(rgb, vec3(0.11, 0.105, 0.10), seam * 0.62);
    }
  } else {
    // Start with matte cardstock surface
    rgb = cardColor;

    // Optional faint typewriter timestamp on the bottom chin
    float chinMinX = -0.78;
    float chinMaxX = 0.78;
    float chinMinY = -0.88;
    float chinMaxY = -0.60;
    if (
      v_local.x >= chinMinX &&
      v_local.x <= chinMaxX &&
      v_local.y >= chinMinY &&
      v_local.y <= chinMaxY
    ) {
      vec2 chinUv = vec2(
        (v_local.x - chinMinX) / (chinMaxX - chinMinX),
        (v_local.y - chinMinY) / (chinMaxY - chinMinY)
      );
      vec4 chinSample = texture(u_chin_tex, clamp(chinUv, 0.0, 1.0));
      rgb = mix(rgb, chinSample.rgb, chinSample.a);
    }

    // Recessed photo cutout window with soft inner shadow & instant-film grading
    bool inPhoto =
      v_local.x >= photoMinX &&
      v_local.x <= photoMaxX &&
      v_local.y >= photoMinY &&
      v_local.y <= photoMaxY;

    if (inPhoto) {
      vec2 texUv = vec2(
        (v_local.x - photoMinX) / (photoMaxX - photoMinX),
        (v_local.y - photoMinY) / (photoMaxY - photoMinY)
      );
      vec3 photo = texture(u_tex, clamp(texUv, 0.0, 1.0)).rgb;

      // Instant-film grade: slightly lifted blacks + gentle warm vintage shift
      photo = photo * 0.92 + vec3(0.044, 0.040, 0.034);
      float luma = dot(photo, vec3(0.2126, 0.7152, 0.0722));
      photo = mix(photo, photo * vec3(1.03, 1.01, 0.955), 0.36 + 0.14 * luma);

      // Soft edge vignette inside the photo
      vec2 vigUv = texUv * 2.0 - 1.0;
      float vig = smoothstep(0.55, 1.42, dot(vigUv, vigUv));
      photo *= 1.0 - vig * 0.20;

      // Soft inner shadow along top & left recessed edges (plus faint bottom/right lip)
      float dTop = photoMaxY - v_local.y;
      float dLeft = v_local.x - photoMinX;
      float dBottom = v_local.y - photoMinY;
      float dRight = photoMaxX - v_local.x;
      float shTop = 1.0 - smoothstep(0.0, 0.065, dTop);
      float shLeft = 1.0 - smoothstep(0.0, 0.055, dLeft);
      float shLip = 1.0 - smoothstep(0.0, 0.024, min(dBottom, dRight));
      float innerShadow = clamp(max(shTop * 0.34, shLeft * 0.28) + shLip * 0.10, 0.0, 0.45);
      photo *= 1.0 - innerShadow;

      // Faint diagonal glossy sheen clipped strictly to the photo window (outer cardstock stays matte)
      vec3 Nsheen = normalize(v_world_normal);
      float diagPos = (texUv.x * 0.72 + texUv.y * 0.68) - (0.64 + Nsheen.x * 0.28 - Nsheen.y * 0.14);
      float sheenBand = exp(-diagPos * diagPos * 36.0) * 0.095;
      float sheenWide = exp(-(diagPos - 0.18) * (diagPos - 0.18) * 10.0) * 0.032;
      float sheenMask = clamp(Nsheen.z, 0.0, 1.0);
      photo += vec3(0.98, 0.965, 0.93) * (sheenBand + sheenWide) * sheenMask;

      // Smooth hairline cutout border
      float minInner = min(min(dTop, dBottom), min(dLeft, dRight));
      float innerAa = max(0.004, fwidth(minInner) * 1.15);
      float innerLine = 1.0 - smoothstep(0.006, 0.006 + innerAa * 1.8, minInner);
      photo = mix(photo, rimColor, innerLine * 0.45);

      rgb = clamp(photo, 0.0, 1.0);
    }
  }

  // Curvature-based 3D lighting across the bend (brighter convex crest, darker concave trough)
  vec3 N = normalize(gl_FrontFacing ? v_world_normal : -v_world_normal);
  vec3 lightDir = normalize(vec3(-0.35, 0.55, 0.78));
  float ndl = dot(N, lightDir) * 0.5 + 0.5;
  float bendShade = mix(0.82, 1.09, clamp(ndl, 0.0, 1.0));
  rgb = clamp(rgb * bendShade, 0.0, 1.0);

  // Smooth anti-aliased warm-charcoal paper edge
  float outerEdge = smoothstep(1.0 - 0.018 - aa, 1.0 - 0.018 + aa, edgeDist);
  rgb = mix(rgb, rimColor, outerEdge * 0.72);

  float cardAa = 1.0 - smoothstep(1.0 - aa * 0.5, 1.0 + aa, edgeDist);
  float a = u_alpha * cardAa;
  rgb *= u_brightness;
  rgb = mix(rgb, u_bg_tint, u_bg_tint_strength);
  fragColor = vec4(rgb * a, a);
}
`;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) * 0.5;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("[polaroidFall] shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function pickClosestFrameIndex(
  frames: readonly { timeMs: number }[],
  trackTimeMs: number,
  lastIdx: number
): number {
  if (frames.length <= 1) return 0;
  let bestIdx = 0;
  let bestDiff = Math.abs(frames[0].timeMs - trackTimeMs);
  for (let i = 1; i < frames.length; i++) {
    const diff = Math.abs(frames[i].timeMs - trackTimeMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  if (bestIdx === lastIdx) {
    if (bestIdx + 1 < frames.length) {
      bestIdx += 1;
    } else if (bestIdx > 0) {
      bestIdx -= 1;
    }
  }
  return bestIdx;
}

function computeHalfCardSize(
  baseHalfW: number,
  srcW: number,
  srcH: number
): { halfW: number; halfH: number } {
  const imgAspect = srcW > 0 && srcH > 0 ? clamp(srcW / srcH, 1.0, 2.0) : 16 / 9;
  // Photo spans 0.87*2 = 1.74 in X and (0.87 - (-0.52)) = 1.39 in Y of [-1, 1]^2
  const photoSpanX = 1.74;
  const photoSpanY = 1.39;
  // Match physical card aspect so photo isn't stretched: (halfW * photoSpanX) / (halfH * photoSpanY) = imgAspect
  const halfH = (baseHalfW * photoSpanX) / (photoSpanY * imgAspect);
  return { halfW: baseHalfW, halfH };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return [0.055, 0.055, 0.055];
}

function formatChinTimestamp(timeMs: number): string {
  const totalSec = Math.max(0, Math.floor(timeMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function createChinLabelCanvas(trackTimeMs: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 192;
  c.height = 36;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.font = '500 18px "Courier New", Courier, monospace';
  ctx.fillStyle = "rgba(54, 48, 42, 0.42)";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(formatChinTimestamp(trackTimeMs), c.width - 8, c.height * 0.52);
  return c;
}

export function createPolaroidFall(): PolaroidFallRenderer {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });

  if (!gl) {
    return {
      setEnabled: () => {},
      setSource: () => {},
      setIntervalSec: () => {},
      clear: () => {},
      update: () => {},
      drawBehindBlobs: () => {},
      drawBehind: () => {},
      drawFront: () => {},
      destroy: () => {},
    };
  }

  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return {
      setEnabled: () => {},
      setSource: () => {},
      setIntervalSec: () => {},
      clear: () => {},
      update: () => {},
      drawBehindBlobs: () => {},
      drawBehind: () => {},
      drawFront: () => {},
      destroy: () => {},
    };
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return {
      setEnabled: () => {},
      setSource: () => {},
      setIntervalSec: () => {},
      clear: () => {},
      update: () => {},
      drawBehindBlobs: () => {},
      drawBehind: () => {},
      drawFront: () => {},
      destroy: () => {},
    };
  }

  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("[polaroidFall] program link error:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return {
      setEnabled: () => {},
      setSource: () => {},
      setIntervalSec: () => {},
      clear: () => {},
      update: () => {},
      drawBehindBlobs: () => {},
      drawBehind: () => {},
      drawFront: () => {},
      destroy: () => {},
    };
  }

  // 28x28 subdivided mesh covering [-1.14, 1.14]^2 (card + soft shadow margin)
  const n = ART_MESH_SUBDIV;
  const extent = 1 + ART_SHADOW_MARGIN;
  const verts = new Float32Array((n + 1) * (n + 1) * 2);
  let vOff = 0;
  for (let iy = 0; iy <= n; iy += 1) {
    const y = -extent + (iy / n) * (extent * 2);
    for (let ix = 0; ix <= n; ix += 1) {
      const x = -extent + (ix / n) * (extent * 2);
      verts[vOff++] = x;
      verts[vOff++] = y;
    }
  }
  const indices = new Uint16Array(n * n * 6);
  let iOff = 0;
  const stride = n + 1;
  for (let iy = 0; iy < n; iy += 1) {
    for (let ix = 0; ix < n; ix += 1) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices[iOff++] = a;
      indices[iOff++] = b;
      indices[iOff++] = c;
      indices[iOff++] = b;
      indices[iOff++] = d;
      indices[iOff++] = c;
    }
  }

  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const ebo = gl.createBuffer();
  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const locResolution = gl.getUniformLocation(program, "u_resolution");
  const locCardSize = gl.getUniformLocation(program, "u_card_size");
  const locCardPos = gl.getUniformLocation(program, "u_card_pos");
  const locCardRot = gl.getUniformLocation(program, "u_card_rot");
  const locFocal = gl.getUniformLocation(program, "u_focal");
  const locCamDist = gl.getUniformLocation(program, "u_cam_dist");
  const locFlex = gl.getUniformLocation(program, "u_flex");
  const locFlutterPhase = gl.getUniformLocation(program, "u_flutter_phase");
  const locFlutterAmp = gl.getUniformLocation(program, "u_flutter_amp");
  const locTex = gl.getUniformLocation(program, "u_tex");
  const locChinTex = gl.getUniformLocation(program, "u_chin_tex");
  const locAlpha = gl.getUniformLocation(program, "u_alpha");
  const locShadowAlpha = gl.getUniformLocation(program, "u_shadow_alpha");
  const locBrightness = gl.getUniformLocation(program, "u_brightness");
  const locBgTint = gl.getUniformLocation(program, "u_bg_tint");
  const locBgTintStrength = gl.getUniformLocation(program, "u_bg_tint_strength");

  let enabled = true;
  let source: PolaroidSource = "album";
  let intervalSec = 9;
  let spawnCountdownSec = 1.4;
  let active: ActivePolaroid[] = [];
  let lastFrameIndex = -1;
  let lastBehindX = 999;
  let lastDepth: PolaroidDepth = "front";
  let lastFrontSide: 1 | -1 = -1;
  let viewWidth = 1280;
  let viewHeight = 720;
  let curW = 0;
  let curH = 0;
  const maskScratchCanvas = document.createElement("canvas");
  const maskScratchCtx = maskScratchCanvas.getContext("2d");

  const deleteAllTextures = () => {
    for (const p of active) {
      gl.deleteTexture(p.tex);
      gl.deleteTexture(p.chinTex);
    }
    active = [];
  };

  const uploadFrameTexture = (src: HTMLCanvasElement): WebGLTexture | null => {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  };

  const scheduleNextSpawn = () => {
    const jitter = 0.82 + Math.random() * 0.36; // +/- 18%
    spawnCountdownSec = intervalSec * jitter;
  };

  const spawnOne = (trackTimeMs: number) => {
    let srcCanvas: HTMLCanvasElement | null = null;
    if (source === "album") {
      const variant = nextCoverVariant(16 / 9);
      srcCanvas = variant?.canvas ?? null;
    } else {
      const frames = getCurrentStoryboardFrames();
      if (frames.length === 0) return;
      const frameIdx = pickClosestFrameIndex(frames, trackTimeMs, lastFrameIndex);
      lastFrameIndex = frameIdx;
      srcCanvas = frames[frameIdx]?.canvas ?? null;
    }
    if (!srcCanvas) return;

    const tex = uploadFrameTexture(srcCanvas);
    if (!tex) return;
    const chinTex = uploadFrameTexture(createChinLabelCanvas(trackTimeMs));
    if (!chinTex) {
      gl.deleteTexture(tex);
      return;
    }

    const srcW = srcCanvas.width;
    const srcH = srcCanvas.height;

    const aspect = viewWidth / Math.max(1, viewHeight);
    const depth: PolaroidDepth =
      lastDepth === "front"
        ? Math.random() < 0.45
          ? "far"
          : "behind"
        : Math.random() < 0.72
          ? "front"
          : Math.random() < 0.45
            ? "far"
            : "behind";
    lastDepth = depth;

    if (depth === "behind" || depth === "far") {
      const isFar = depth === "far";
      // Spawn above the top edge and drift down a curved 3D Bezier with depth behind text (or behind blobs)
      let baseX = (Math.random() * 2 - 1) * 0.38 * aspect;
      if (lastBehindX < 100 && Math.abs(baseX - lastBehindX) < 0.22 * aspect) {
        baseX = baseX < 0 ? baseX + 0.36 * aspect : baseX - 0.36 * aspect;
        baseX = clamp(baseX, -0.4 * aspect, 0.4 * aspect);
      }
      lastBehindX = baseX;

      const driftDir = Math.random() < 0.5 ? -1 : 1;
      const baseHalfW = isFar
        ? 0.068 + Math.random() * 0.014
        : 0.095 + Math.random() * 0.015;
      const { halfW, halfH } = computeHalfCardSize(
        baseHalfW,
        srcW,
        srcH
      );

      active.push({
        tex,
        chinTex,
        depth,
        ageSec: 0,
        durationSec: isFar
          ? 9.0 + Math.random() * 3.5
          : 7.5 + Math.random() * 3.0,
        halfW,
        halfH,
        p0x: baseX,
        p0y: isFar ? 1.24 + Math.random() * 0.16 : 1.08 + Math.random() * 0.14,
        p0z: isFar ? -(1.25 + Math.random() * 0.28) : -(0.82 + Math.random() * 0.22),
        p1x: baseX + driftDir * (0.14 + Math.random() * 0.1) * aspect,
        p1y: (Math.random() - 0.5) * 0.18,
        p1z: isFar ? -(1.1 + Math.random() * 0.22) : -(0.68 + Math.random() * 0.18),
        p2x: baseX + driftDir * (0.04 + Math.random() * 0.14) * aspect,
        p2y: isFar ? -(1.24 + Math.random() * 0.16) : -(1.08 + Math.random() * 0.14),
        p2z: isFar ? -(1.3 + Math.random() * 0.28) : -(0.86 + Math.random() * 0.22),
        pitchStart: (Math.random() - 0.5) * 0.45 + 0.24,
        pitchEnd: (Math.random() - 0.5) * 0.5 - 0.2,
        yawStart: driftDir * (0.25 + Math.random() * 0.35),
        yawEnd: -driftDir * (1.8 + Math.random() * 1.0),
        rollStart: driftDir * (0.18 + Math.random() * 0.18),
        rollEnd: -driftDir * (0.2 + Math.random() * 0.22),
        flexBase: (Math.random() - 0.5) * 0.24,
        flutterAmp: 0.13 + Math.random() * 0.08,
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 1.5 + Math.random() * 0.65,
        swayAmp: (0.09 + Math.random() * 0.07) * aspect,
        swayFreq: 0.9 + Math.random() * 0.45,
        swayPhase: Math.random() * Math.PI * 2,
        shadowAlpha: isFar ? 0.1 : 0.16,
      });
    } else {
      // Spawn off left or right edge, swoop diagonally across upper or lower band (avoiding center lyrics)
      const side: 1 | -1 =
        Math.random() < 0.72
          ? lastFrontSide === 1
            ? -1
            : 1
          : Math.random() < 0.5
            ? 1
            : -1;
      lastFrontSide = side;

      const band: "top" | "bottom" = Math.random() < 0.5 ? "top" : "bottom";
      const startY =
        band === "top"
          ? 0.28 + Math.random() * 0.12
          : -(0.24 + Math.random() * 0.12);
      const midY =
        band === "top"
          ? 0.34 + Math.random() * 0.1
          : -(0.3 + Math.random() * 0.1);
      const endY =
        band === "top"
          ? 0.2 + Math.random() * 0.1
          : -(0.36 + Math.random() * 0.12);

      const baseHalfW = 0.14 + Math.random() * 0.025;
      const { halfW, halfH } = computeHalfCardSize(
        baseHalfW,
        srcW,
        srcH
      );

      active.push({
        tex,
        chinTex,
        depth: "front",
        ageSec: 0,
        durationSec: 6.0 + Math.random() * 2.5,
        halfW,
        halfH,
        p0x: side * (1.12 + Math.random() * 0.14) * aspect,
        p0y: startY,
        p0z: -0.14 + Math.random() * 0.08,
        p1x: side * (0.08 + Math.random() * 0.16) * aspect,
        p1y: midY,
        p1z: 0.12 + Math.random() * 0.1,
        p2x: -side * (1.12 + Math.random() * 0.14) * aspect,
        p2y: endY,
        p2z: -0.1 + Math.random() * 0.12,
        pitchStart: band === "top" ? 0.34 : -0.28,
        pitchEnd: band === "top" ? -0.18 : 0.24,
        yawStart: side * -(0.55 + Math.random() * 0.2),
        yawEnd: side * (1.4 + Math.random() * 1.15),
        rollStart: side * (0.26 + Math.random() * 0.12),
        rollEnd: -side * (0.22 + Math.random() * 0.14),
        flexBase: (Math.random() - 0.5) * 0.28,
        flutterAmp: 0.16 + Math.random() * 0.09,
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 1.7 + Math.random() * 0.65,
        swayAmp: 0.055 + Math.random() * 0.035,
        swayFreq: 1.05 + Math.random() * 0.45,
        swayPhase: Math.random() * Math.PI * 2,
        shadowAlpha: 0.34,
      });
    }
  };

  const renderLayer = (
    ctx: CanvasRenderingContext2D,
    layer: PolaroidDepth,
    maskCanvas?: HTMLCanvasElement | null,
    bgHex?: string
  ) => {
    if (!enabled || active.length === 0) return;

    let anyInLayer = false;
    for (const p of active) {
      if (p.depth === layer) {
        anyInLayer = true;
        break;
      }
    }
    if (!anyInLayer) return;

    const targetW = Math.max(64, Math.floor(viewWidth));
    const targetH = Math.max(64, Math.floor(viewHeight));
    if (targetW !== curW || targetH !== curH) {
      curW = targetW;
      curH = targetH;
      canvas.width = targetW;
      canvas.height = targetH;
      gl.viewport(0, 0, targetW, targetH);
    }

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniform2f(locResolution, targetW, targetH);
    gl.uniform1f(locFocal, ART_PERSPECTIVE_FOCAL);
    gl.uniform1f(locCamDist, ART_CAMERA_DIST);
    gl.uniform1i(locTex, 0);
    gl.uniform1i(locChinTex, 1);

    for (const p of active) {
      if (p.depth !== layer) continue;

      // Quantize pose "on 3s" (8 fps) matching artAbsorb.ts stop-motion cadence
      const steppedSec = Math.min(
        p.durationSec,
        Math.floor(Math.max(0, p.ageSec) * ART_STEP_FPS) / ART_STEP_FPS
      );
      const u = clamp(steppedSec / Math.max(0.1, p.durationSec), 0, 1);
      const rawU = clamp(p.ageSec / Math.max(0.1, p.durationSec), 0, 1);
      const t = easeInOutSine(u);
      const om = 1 - t;

      const swayPhase = steppedSec * p.swayFreq + p.swayPhase;
      const swaySin = Math.sin(swayPhase);
      const swayCos = Math.cos(swayPhase);

      let cardX = om * om * p.p0x + 2 * om * t * p.p1x + t * t * p.p2x;
      let cardY = om * om * p.p0y + 2 * om * t * p.p1y + t * t * p.p2y;
      let cardZ = om * om * p.p0z + 2 * om * t * p.p1z + t * t * p.p2z;

      if (layer === "behind" || layer === "far") {
        // Falling-paper pendulum drift + subtle lift at swing peaks
        cardX += swaySin * p.swayAmp;
        cardY += Math.cos(swayPhase * 2.0) * (layer === "far" ? 0.018 : 0.022);
      } else {
        // Gentle vertical & depth air sway along the diagonal swoop
        cardY += swaySin * p.swayAmp;
        cardZ += swayCos * 0.045;
      }

      const flutter = Math.sin(steppedSec * p.flutterFreq + p.flutterPhase);
      const pitch =
        p.pitchStart +
        (p.pitchEnd - p.pitchStart) * u +
        swayCos * 0.22 +
        flutter * 0.06;
      const yaw =
        p.yawStart +
        (p.yawEnd - p.yawStart) * u +
        swaySin * 0.32;
      const roll =
        p.rollStart +
        (p.rollEnd - p.rollStart) * u +
        swayCos * 0.24 +
        flutter * 0.04;

      const alpha =
        layer === "far"
          ? smoothstep(0.0, 0.14, rawU) * (1 - smoothstep(0.84, 1.0, rawU)) * 0.72
          : layer === "behind"
            ? smoothstep(0.0, 0.14, rawU) * (1 - smoothstep(0.84, 1.0, rawU)) * 0.82
            : smoothstep(0.0, 0.08, rawU) * (1 - smoothstep(0.88, 1.0, rawU));

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, p.chinTex);

      gl.uniform2f(locCardSize, p.halfW, p.halfH);
      gl.uniform3f(locCardPos, cardX, cardY, cardZ);
      gl.uniform3f(locCardRot, pitch, yaw, roll);
      gl.uniform1f(locFlex, p.flexBase);
      gl.uniform1f(locFlutterPhase, steppedSec * p.flutterFreq + p.flutterPhase);
      gl.uniform1f(locFlutterAmp, p.flutterAmp);
      gl.uniform1f(locAlpha, alpha);
      gl.uniform1f(locShadowAlpha, p.shadowAlpha);
      if (layer === "far") {
        const [br, bg, bb] = bgHex ? parseHexRgb(bgHex) : [0.055, 0.055, 0.055];
        const bgLuma = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
        const brightAmount = smoothstep(0.16, 0.55, bgLuma);
        gl.uniform1f(locBrightness, 0.50 + brightAmount * 0.42);
        gl.uniform3f(locBgTint, br, bg, bb);
        gl.uniform1f(locBgTintStrength, brightAmount * 0.58);
      } else {
        gl.uniform1f(locBrightness, layer === "behind" ? 0.62 : 1.0);
        gl.uniform3f(locBgTint, 0.0, 0.0, 0.0);
        gl.uniform1f(locBgTintStrength, 0.0);
      }

      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    }

    gl.bindVertexArray(null);

    if (maskCanvas && maskScratchCtx && maskCanvas.width > 0 && maskCanvas.height > 0) {
      if (maskScratchCanvas.width !== targetW || maskScratchCanvas.height !== targetH) {
        maskScratchCanvas.width = targetW;
        maskScratchCanvas.height = targetH;
      }
      maskScratchCtx.globalCompositeOperation = "source-over";
      maskScratchCtx.clearRect(0, 0, targetW, targetH);
      maskScratchCtx.drawImage(canvas, 0, 0, targetW, targetH);
      maskScratchCtx.globalCompositeOperation = "destination-out";
      maskScratchCtx.drawImage(maskCanvas, 0, 0, targetW, targetH);
      maskScratchCtx.globalCompositeOperation = "source-over";

      ctx.save();
      ctx.drawImage(maskScratchCanvas, 0, 0, viewWidth, viewHeight);
      ctx.restore();
    } else {
      ctx.save();
      ctx.drawImage(canvas, 0, 0, viewWidth, viewHeight);
      ctx.restore();
    }
  };

  return {
    setEnabled(next: boolean): void {
      enabled = Boolean(next);
      if (!enabled) {
        deleteAllTextures();
      }
    },
    setSource(next: PolaroidSource): void {
      if (source !== next) {
        source = next;
        deleteAllTextures();
        lastFrameIndex = -1;
        spawnCountdownSec = 0.9 + Math.random() * 0.7;
      }
    },
    setIntervalSec(sec: number): void {
      intervalSec = clamp(Math.round(sec), 5, 30);
      if (spawnCountdownSec > intervalSec) {
        scheduleNextSpawn();
      }
    },
    clear(): void {
      deleteAllTextures();
      lastFrameIndex = -1;
      spawnCountdownSec = 1.1 + Math.random() * 0.9;
    },
    update(
      dt: number,
      width: number,
      height: number,
      trackTimeMs: number,
      isPlaying: boolean,
      canSpawn: boolean
    ): void {
      viewWidth = Math.max(1, width);
      viewHeight = Math.max(1, height);

      if (!enabled) {
        if (active.length > 0) deleteAllTextures();
        return;
      }

      const safeDt = Math.min(0.1, Math.max(0, dt));

      if (active.length > 0) {
        const next: ActivePolaroid[] = [];
        for (const p of active) {
          p.ageSec += safeDt;
          if (p.ageSec < p.durationSec) {
            next.push(p);
          } else {
            gl.deleteTexture(p.tex);
            gl.deleteTexture(p.chinTex);
          }
        }
        active = next;
      }

      if (!isPlaying || !canSpawn) {
        return;
      }

      const hasSource =
        source === "album"
          ? getVerifiedCovers().length > 0
          : getCurrentStoryboardFrames().length > 0;
      if (!hasSource) {
        return;
      }

      spawnCountdownSec -= safeDt;
      if (spawnCountdownSec <= 0 && active.length < MAX_ACTIVE_POLAROIDS) {
        spawnOne(trackTimeMs);
        scheduleNextSpawn();
      }
    },
    drawBehindBlobs(
      ctx: CanvasRenderingContext2D,
      maskCanvas?: HTMLCanvasElement | null,
      bgHex?: string
    ): void {
      renderLayer(ctx, "far", maskCanvas, bgHex);
    },
    drawBehind(ctx: CanvasRenderingContext2D): void {
      renderLayer(ctx, "behind");
    },
    drawFront(ctx: CanvasRenderingContext2D): void {
      renderLayer(ctx, "front");
    },
    destroy(): void {
      deleteAllTextures();
      gl.deleteBuffer(ebo);
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
