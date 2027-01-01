import type { BlobAbsorbState } from "./inkBlob";

export const ART_ABSORB_TOTAL_SEC = 2.55;
export const ART_FLY_END_SEC = 0.75;
export const ART_WARP_END_SEC = 1.85;
export const ART_DRAIN_START_SEC = 0.95;
export const ART_DRAIN_END_SEC = 1.72;
export const ART_FADE_START_SEC = 1.48;
export const ART_FADE_END_SEC = 1.88;
export const ART_BLOB_FILL_START_SEC = 1.25;
export const ART_BLOB_FILL_END_SEC = 2.55;
export const ART_STEP_FPS = 8; // "on 3s" at 24fps
export const ART_INTRO_MAX_TRACK_MS = 8_000;

export const ART_CARD_HALF_SIZE = 0.23;
export const ART_PERSPECTIVE_FOCAL = 2.1;
export const ART_CAMERA_DIST = 2.2;
export const ART_MESH_SUBDIV = 28;
export const ART_SHADOW_MARGIN = 0.14;

export interface ArtAbsorbRenderer {
  canvas: HTMLCanvasElement;
  isAvailable(): boolean;
  hasTexture(): boolean;
  setImage(img: HTMLImageElement | null): void;
  render(
    elapsedSec: number,
    width: number,
    height: number,
    centerXNorm: number,
    centerYNorm: number,
    entrySide: 1 | -1
  ): void;
  destroy(): void;
}

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_local;

uniform vec2 u_resolution;
uniform vec2 u_center;
uniform vec3 u_card_pos;
uniform vec3 u_card_rot; // (pitch, yaw, roll)
uniform float u_warp;
uniform float u_spin_dir;
uniform float u_card_half;
uniform float u_focal;
uniform float u_cam_dist;

out vec2 v_local;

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

  vec3 local3 = vec3(a_local * u_card_half, 0.0);
  vec3 world = R * local3 + u_card_pos;

  // Perspective projection centered around the ink blob (camera looks down -Z)
  float denom = max(0.35, u_cam_dist - world.z);
  vec2 p = world.xy * (u_focal / denom);

  // Black-hole radial stretch (spaghettification) & spiral twist toward the blob center
  if (u_warp > 0.0001) {
    float r = length(p);
    float ang = atan(p.y, p.x);
    float prox = exp(-r * 2.5);
    float shrink = 1.0 - smoothstep(0.72, 1.0, u_warp);
    float radialPull = 1.0 - u_warp * (0.38 + 0.58 * prox);
    // Elongate inner leading edge slightly more than outer trailing edge for vortex ribbon feel
    float rNew = max(0.0, r * radialPull * shrink);
    ang += u_warp * u_warp * (4.8 + 7.6 * prox) * u_spin_dir;
    p = vec2(cos(ang), sin(ang)) * rNew;
  }

  // Map aspect-corrected coordinates relative to u_center (WebGL Y-up) into NDC
  vec2 uv = u_center + vec2(p.x / aspect, p.y);
  vec2 ndc = uv * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_local;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform float u_drain;
uniform float u_alpha;
uniform float u_warp;

void main() {
  if (u_alpha <= 0.002) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 absL = abs(v_local);
  float edgeDist = max(absL.x, absL.y);

  // Outside physical print card [-1, 1]^2: soft offset cardstock drop shadow
  if (edgeDist > 1.0) {
    vec2 sh = abs(v_local - vec2(0.025, -0.032));
    float d = max(0.0, max(sh.x, sh.y) - 1.0);
    float shMask = (1.0 - smoothstep(0.0, 0.135, d));
    float shAlpha = shMask * shMask * 0.28 * (1.0 - smoothstep(0.0, 0.65, u_warp)) * u_alpha;
    if (shAlpha <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }
    fragColor = vec4(0.0, 0.0, 0.0, shAlpha);
    return;
  }

  // Physical cardstock border + subtle inner hairline + cover art texture
  float outerRim = 0.055;
  float hairline = 0.012;
  vec3 cardColor = vec3(0.949, 0.937, 0.910); // #f2efe8 warm off-white cardstock
  vec3 hairlineColor = vec3(0.14, 0.13, 0.12);

  vec3 rgb;
  if (edgeDist > 1.0 - hairline) {
    rgb = hairlineColor;
  } else if (edgeDist > 1.0 - outerRim) {
    rgb = cardColor;
  } else {
    float span = 1.0 - outerRim;
    vec2 texUv = (v_local / span) * 0.5 + 0.5;
    rgb = texture(u_tex, clamp(texUv, 0.0, 1.0)).rgb;
  }

  // Progressive pigment drain toward warm neutral grey/cream slightly ahead of alpha fade
  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 drained = vec3(luma) * vec3(0.96, 0.94, 0.90);
  rgb = mix(rgb, drained, clamp(u_drain, 0.0, 1.0) * 0.94);

  // Subtle fade at the outer anti-aliased edge of the card
  float cardAa = 1.0 - smoothstep(0.985, 1.0, edgeDist);
  float a = u_alpha * mix(0.92, 1.0, cardAa);
  fragColor = vec4(rgb * a, a);
}
`;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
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
    console.warn("[artAbsorb] shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Smooth 60fps blob pigment bleed & damped swell curve driven by un-quantized `elapsedSec`.
 */
export function computeBlobAbsorbState(
  elapsedSec: number,
  entrySide: 1 | -1
): BlobAbsorbState {
  const fillU = clamp01(
    (elapsedSec - ART_BLOB_FILL_START_SEC) /
      (ART_BLOB_FILL_END_SEC - ART_BLOB_FILL_START_SEC)
  );
  const fill = elapsedSec <= ART_BLOB_FILL_START_SEC ? 0 : smoothstep(0, 1, fillU);
  const audioGate = smoothstep(ART_FADE_END_SEC, ART_ABSORB_TOTAL_SEC, elapsedSec);

  const rawX = entrySide * 0.92;
  const rawY = 0.38;
  const invLen = 1 / Math.hypot(rawX, rawY);

  const swellU = clamp01((elapsedSec - 1.15) / (ART_ABSORB_TOTAL_SEC - 1.15));
  const swellBoost =
    elapsedSec > 1.15 && elapsedSec < ART_ABSORB_TOTAL_SEC
      ? Math.pow(Math.sin(Math.PI * swellU), 1.4) * Math.exp(-swellU * 1.2) * 0.36
      : 0;

  return {
    fill,
    entryDirX: rawX * invLen,
    entryDirY: rawY * invLen,
    swellBoost,
    audioGate,
  };
}

export function createArtAbsorb(): ArtAbsorbRenderer {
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
      canvas,
      isAvailable: () => false,
      hasTexture: () => false,
      setImage: () => {},
      render: () => {},
      destroy: () => {},
    };
  }

  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return {
      canvas,
      isAvailable: () => false,
      hasTexture: () => false,
      setImage: () => {},
      render: () => {},
      destroy: () => {},
    };
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return {
      canvas,
      isAvailable: () => false,
      hasTexture: () => false,
      setImage: () => {},
      render: () => {},
      destroy: () => {},
    };
  }

  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("[artAbsorb] program link error:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return {
      canvas,
      isAvailable: () => false,
      hasTexture: () => false,
      setImage: () => {},
      render: () => {},
      destroy: () => {},
    };
  }

  // Build 28x28 subdivided mesh covering [-1.14, 1.14]^2 (card + soft shadow margin)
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

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);

  const locResolution = gl.getUniformLocation(program, "u_resolution");
  const locCenter = gl.getUniformLocation(program, "u_center");
  const locCardPos = gl.getUniformLocation(program, "u_card_pos");
  const locCardRot = gl.getUniformLocation(program, "u_card_rot");
  const locWarp = gl.getUniformLocation(program, "u_warp");
  const locSpinDir = gl.getUniformLocation(program, "u_spin_dir");
  const locCardHalf = gl.getUniformLocation(program, "u_card_half");
  const locFocal = gl.getUniformLocation(program, "u_focal");
  const locCamDist = gl.getUniformLocation(program, "u_cam_dist");
  const locTex = gl.getUniformLocation(program, "u_tex");
  const locDrain = gl.getUniformLocation(program, "u_drain");
  const locAlpha = gl.getUniformLocation(program, "u_alpha");

  let textureReady = false;
  let curW = 0;
  let curH = 0;

  return {
    canvas,
    isAvailable: () => true,
    hasTexture: () => textureReady,
    setImage(img: HTMLImageElement | null): void {
      if (!img) {
        textureReady = false;
        return;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.bindTexture(gl.TEXTURE_2D, null);
      textureReady = true;
    },
    render(elapsedSec, width, height, centerXNorm, centerYNorm, entrySide): void {
      if (!textureReady) return;
      const targetW = Math.max(64, Math.floor(width));
      const targetH = Math.max(64, Math.floor(height));
      if (targetW !== curW || targetH !== curH) {
        curW = targetW;
        curH = targetH;
        canvas.width = targetW;
        canvas.height = targetH;
        gl.viewport(0, 0, targetW, targetH);
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (elapsedSec >= ART_FADE_END_SEC) {
        return;
      }

      // Quantize artwork pose & warp "on 3s" (8 fps) for crisp stop-motion character
      const steppedT = Math.min(
        ART_ABSORB_TOTAL_SEC,
        Math.floor(Math.max(0, elapsedSec) * ART_STEP_FPS) / ART_STEP_FPS
      );

      const aspect = targetW / Math.max(1, targetH);
      const flyU = clamp01(steppedT / ART_FLY_END_SEC);
      const flyEase = 1 - Math.pow(1 - flyU, 3.2);
      const oneMinus = 1 - flyEase;

      // Quadratic Bezier fly-in from off-axis screen edge toward the blob center
      const p0x = entrySide * 1.15 * aspect;
      const p0y = 0.34;
      const p0z = -0.35;
      const p1x = entrySide * 0.52 * aspect;
      const p1y = 0.44;
      const p1z = -0.14;
      const p2x = entrySide * 0.2;
      const p2y = 0.06;
      const p2z = 0.0;

      const cardX = oneMinus * oneMinus * p0x + 2 * oneMinus * flyEase * p1x + flyEase * flyEase * p2x;
      const cardY = oneMinus * oneMinus * p0y + 2 * oneMinus * flyEase * p1y + flyEase * flyEase * p2y;
      const cardZ = oneMinus * oneMinus * p0z + 2 * oneMinus * flyEase * p1z + flyEase * flyEase * p2z;

      const yaw = entrySide * (-0.72 + (-0.16 - -0.72) * flyEase);
      const pitch = 0.36 + (0.08 - 0.36) * flyEase;
      const roll = entrySide * (0.24 * (1 - flyEase));

      const warpT = smoothstep(ART_FLY_END_SEC, ART_WARP_END_SEC, steppedT);
      const drainT = smoothstep(ART_DRAIN_START_SEC, ART_DRAIN_END_SEC, steppedT);
      const alpha = 1 - smoothstep(ART_FADE_START_SEC, ART_FADE_END_SEC, steppedT);

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(locTex, 0);

      gl.uniform2f(locResolution, targetW, targetH);
      gl.uniform2f(locCenter, centerXNorm, 1.0 - centerYNorm);
      gl.uniform3f(locCardPos, cardX, cardY, cardZ);
      gl.uniform3f(locCardRot, pitch, yaw, roll);
      gl.uniform1f(locWarp, warpT);
      gl.uniform1f(locSpinDir, entrySide);
      gl.uniform1f(locCardHalf, ART_CARD_HALF_SIZE);
      gl.uniform1f(locFocal, ART_PERSPECTIVE_FOCAL);
      gl.uniform1f(locCamDist, ART_CAMERA_DIST);
      gl.uniform1f(locDrain, drainT);
      gl.uniform1f(locAlpha, alpha);

      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    },
    destroy(): void {
      if (tex) gl.deleteTexture(tex);
      if (ebo) gl.deleteBuffer(ebo);
      if (vbo) gl.deleteBuffer(vbo);
      if (vao) gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
