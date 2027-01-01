export const TITLE_ABSORB_DELAY_SEC = 6.0;
export const TITLE_ABSORB_WARP_END_SEC = 1.22;
export const TITLE_ABSORB_FADE_START_SEC = 0.8;
export const TITLE_ABSORB_FADE_END_SEC = 1.25;
export const TITLE_ABSORB_TOTAL_SEC = 1.45;
export const TITLE_ABSORB_STEP_FPS = 8; // "on 3s" at 24fps

const GRID_X = 36;
const GRID_Y = 24;

export interface TitleAbsorbRenderer {
  canvas: HTMLCanvasElement;
  isAvailable(): boolean;
  hasTexture(): boolean;
  setSourceCanvas(src: HTMLCanvasElement | null): void;
  render(
    elapsedSec: number,
    width: number,
    height: number,
    centerXNorm: number,
    centerYNorm: number,
    spinDir: 1 | -1
  ): void;
  destroy(): void;
}

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_uv;

uniform vec2 u_resolution;
uniform vec2 u_center;
uniform float u_warp;
uniform float u_spin_dir;

out vec2 v_uv;

void main() {
  v_uv = a_uv;

  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  // Aspect-corrected coordinates relative to the ink blob center (WebGL Y-up)
  vec2 p = vec2((a_uv.x - u_center.x) * aspect, a_uv.y - u_center.y);

  // Black-hole radial stretch (spaghettification) & spiral twist into the blob center
  if (u_warp > 0.0001) {
    float r = length(p);
    float ang = atan(p.y, p.x);
    float prox = exp(-r * 2.2);
    float shrink = 1.0 - smoothstep(0.72, 1.0, u_warp);
    float radialPull = 1.0 - u_warp * (0.42 + 0.56 * prox);
    float rNew = max(0.0, r * radialPull * shrink);
    ang += u_warp * u_warp * (4.4 + 7.2 * prox) * u_spin_dir;
    p = vec2(cos(ang), sin(ang)) * rNew;
  }

  vec2 uv = u_center + vec2(p.x / aspect, p.y);
  vec2 ndc = uv * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform float u_alpha;

void main() {
  if (u_alpha <= 0.002) {
    fragColor = vec4(0.0);
    return;
  }
  vec4 texel = texture(u_tex, clamp(v_uv, 0.0, 1.0));
  fragColor = texel * u_alpha;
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
    console.warn("[titleAbsorb] shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/** Smooth 60fps damped gulp swell curve as the blob swallows the intro title card. */
export function computeTitleAbsorbSwell(elapsedSec: number): number {
  if (elapsedSec <= 0.35 || elapsedSec >= TITLE_ABSORB_TOTAL_SEC) return 0;
  const u = clamp01((elapsedSec - 0.35) / (TITLE_ABSORB_TOTAL_SEC - 0.35));
  return Math.pow(Math.sin(Math.PI * u), 1.35) * Math.exp(-u * 1.15) * 0.24;
}

export function createTitleAbsorb(): TitleAbsorbRenderer {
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
      setSourceCanvas: () => {},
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
      setSourceCanvas: () => {},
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
      setSourceCanvas: () => {},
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
    console.warn("[titleAbsorb] program link error:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return {
      canvas,
      isAvailable: () => false,
      hasTexture: () => false,
      setSourceCanvas: () => {},
      render: () => {},
      destroy: () => {},
    };
  }

  // Subdivided full-viewport mesh covering [0, 1]^2
  const verts = new Float32Array((GRID_X + 1) * (GRID_Y + 1) * 2);
  let vOff = 0;
  for (let iy = 0; iy <= GRID_Y; iy += 1) {
    const v = iy / GRID_Y;
    for (let ix = 0; ix <= GRID_X; ix += 1) {
      const u = ix / GRID_X;
      verts[vOff++] = u;
      verts[vOff++] = v;
    }
  }
  const indices = new Uint16Array(GRID_X * GRID_Y * 6);
  let iOff = 0;
  const stride = GRID_X + 1;
  for (let iy = 0; iy < GRID_Y; iy += 1) {
    for (let ix = 0; ix < GRID_X; ix += 1) {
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
  const locWarp = gl.getUniformLocation(program, "u_warp");
  const locSpinDir = gl.getUniformLocation(program, "u_spin_dir");
  const locTex = gl.getUniformLocation(program, "u_tex");
  const locAlpha = gl.getUniformLocation(program, "u_alpha");

  let textureReady = false;
  let curW = 0;
  let curH = 0;

  return {
    canvas,
    isAvailable: () => true,
    hasTexture: () => textureReady,
    setSourceCanvas(src: HTMLCanvasElement | null): void {
      if (!src) {
        textureReady = false;
        return;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindTexture(gl.TEXTURE_2D, null);
      textureReady = true;
    },
    render(elapsedSec, width, height, centerXNorm, centerYNorm, spinDir): void {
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

      if (elapsedSec >= TITLE_ABSORB_FADE_END_SEC) {
        return;
      }

      // Quantize title suction "on 3s" (8 fps) to match the handcrafted stop-motion card
      const steppedT = Math.min(
        TITLE_ABSORB_TOTAL_SEC,
        Math.floor(Math.max(0, elapsedSec) * TITLE_ABSORB_STEP_FPS) / TITLE_ABSORB_STEP_FPS
      );

      const warpT = smoothstep(0.0, TITLE_ABSORB_WARP_END_SEC, steppedT);
      const alpha = 1 - smoothstep(TITLE_ABSORB_FADE_START_SEC, TITLE_ABSORB_FADE_END_SEC, steppedT);

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(locTex, 0);

      gl.uniform2f(locResolution, targetW, targetH);
      gl.uniform2f(locCenter, centerXNorm, 1.0 - centerYNorm);
      gl.uniform1f(locWarp, warpT);
      gl.uniform1f(locSpinDir, spinDir);
      gl.uniform1f(locAlpha, alpha);

      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    },
    destroy(): void {
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      if (ebo) gl.deleteBuffer(ebo);
      if (tex) gl.deleteTexture(tex);
      gl.deleteProgram(program);
    },
  };
}
