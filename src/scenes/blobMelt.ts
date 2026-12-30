import { hexToRgb } from "../styles/theme";

export interface BlobMeltRenderer {
  canvas: HTMLCanvasElement;
  snapshotCanvas: HTMLCanvasElement;
  isAvailable(): boolean;
  beginSnapshot(width: number, height: number, dpr: number): CanvasRenderingContext2D | null;
  uploadSnapshot(): void;
  render(
    progress: number,
    timeSec: number,
    width: number,
    height: number,
    accentHex: string,
    accent2Hex: string,
    saturationScale: number
  ): boolean;
  destroy(): void;
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// Reuses the exact value-noise + 4-octave rotated fBM + 2-stage domain-warp math from inkBlob.ts
// so outgoing lyrics melt straight into the blob's liquid substance and dissolve away.
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_textTex;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_progress;
uniform float u_saturation;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float val = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    val += amp * vnoise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return val;
}

void main() {
  // Exact identity no-op on the handoff frame (progress = 0)
  if (u_progress <= 0.0005) {
    fragColor = texture(u_textTex, v_uv);
    return;
  }

  float meltOn = smoothstep(0.0, 0.10, u_progress);

  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 p = (v_uv - 0.5) * aspect;

  // Flowing two-stage domain-warped liquid ink field
  float swirl = u_time * 0.42 + u_progress * 1.6;
  vec2 np = p * 2.9 + vec2(swirl * 0.16, -swirl * 0.12);

  vec2 q = vec2(
    fbm(np),
    fbm(np + vec2(5.2, 1.3) + vec2(swirl * 0.11))
  );

  vec2 r = vec2(
    fbm(np + 1.45 * q + vec2(1.7, 9.2) + 0.14 * swirl),
    fbm(np + 1.45 * q + vec2(8.3, 2.8) - 0.11 * swirl)
  );

  float f = fbm(np + 1.45 * r);

  // Combine flowing noise with gentle horizontal stagger so letters eat away organically
  float stagger = v_uv.x * 0.22;
  float noiseField = f * 0.78 + stagger;

  // Sweep threshold cleanly from well below minimum noise so glyphs start untouched
  float threshold = mix(-0.32, 1.24, u_progress);
  float dist = noiseField - threshold;

  // Narrow liquid erosion band right along the eating edge
  float meltBand = 1.0 - smoothstep(0.0, 0.26, dist);

  // Subtle organic UV wobble + gooey downward pull/drip ramped smoothly in from progress = 0
  vec2 flowOffset = (q - 0.5) * 0.042 + vec2(0.0, -0.048 * u_progress);
  vec2 dripOffset = vec2(r.x - 0.5, -abs(r.y) * 0.9 - 0.18) * 0.036;
  vec2 warpedUv = v_uv + (flowOffset + dripOffset) * meltBand * meltBand * meltOn;

  vec4 tex = texture(u_textTex, clamp(warpedUv, 0.0, 1.0));
  if (tex.a <= 0.0001) {
    fragColor = vec4(0.0);
    return;
  }

  // Smooth erosion alpha cut (wet organic edge, never hard-pixelated)
  float erodeAlpha = mix(1.0, smoothstep(-0.02, 0.06, dist), meltOn);
  float finalA = clamp(tex.a * erodeAlpha, 0.0, 1.0);
  if (finalA <= 0.0001) {
    fragColor = vec4(0.0);
    return;
  }

  // Swirling blob pigment color (same marbled blend + mood luma saturation as inkBlob.ts)
  vec3 blobCol = mix(u_color1, u_color2, smoothstep(0.18, 0.62, f));
  blobCol = mix(blobCol, u_color3, smoothstep(0.55, 0.90, length(q) * 0.65 + r.x * 0.35));
  float sheen = smoothstep(0.45, 0.78, fbm(np * 1.35 + r * 0.75 - vec2(0.4, 0.6)));
  blobCol += vec3(0.07, 0.07, 0.09) * sheen;
  float luma = dot(blobCol, vec3(0.2126, 0.7152, 0.0722));
  blobCol = clamp(mix(vec3(luma), blobCol, u_saturation), 0.0, 1.0);

  // Un-premultiply safely (texture is uploaded with UNPACK_PREMULTIPLY_ALPHA_WEBGL = 1)
  vec3 glyphRgb = clamp(tex.rgb / max(1e-4, tex.a), 0.0, 1.0);
  float pigmentMix = smoothstep(0.24, 0.03, dist) * meltOn;
  vec3 finalRgb = mix(glyphRgb, blobCol, pigmentMix);

  // Premultiplied output for clean transparent compositing on dark & bright overlays
  fragColor = vec4(finalRgb * finalA, finalA);
}
`;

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
    console.warn("[blobMelt] shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function rgbToUnitVec3(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return [r / 255, g / 255, b / 255];
}

function softComplementRgb(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  const cr = (255 - r) * 0.65 + g * 0.35;
  const cg = (255 - g) * 0.62 + b * 0.38;
  const cb = (255 - b) * 0.65 + r * 0.35;
  return [
    Math.max(0.18, Math.min(0.96, cr / 255)),
    Math.max(0.18, Math.min(0.96, cg / 255)),
    Math.max(0.18, Math.min(0.96, cb / 255)),
  ];
}

/**
 * Reused offscreen snapshot + WebGL2 dissolve renderer for the Blob Melt exit transition.
 * Gracefully degrades to a 2D snapshot opacity cross-fade if WebGL2 is unavailable.
 */
export function createBlobMelt(): BlobMeltRenderer {
  const snapshotCanvas = document.createElement("canvas");
  snapshotCanvas.width = 2;
  snapshotCanvas.height = 2;
  const snapshotCtx = snapshotCanvas.getContext("2d", { alpha: true });

  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;

  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });

  let program: WebGLProgram | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let tex: WebGLTexture | null = null;
  let available = false;

  const uLoc = {
    textTex: null as WebGLUniformLocation | null,
    resolution: null as WebGLUniformLocation | null,
    time: null as WebGLUniformLocation | null,
    progress: null as WebGLUniformLocation | null,
    saturation: null as WebGLUniformLocation | null,
    color1: null as WebGLUniformLocation | null,
    color2: null as WebGLUniformLocation | null,
    color3: null as WebGLUniformLocation | null,
  };

  if (gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (vs && fs) {
      program = gl.createProgram();
      if (program) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
          vao = gl.createVertexArray();
          tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

          uLoc.textTex = gl.getUniformLocation(program, "u_textTex");
          uLoc.resolution = gl.getUniformLocation(program, "u_resolution");
          uLoc.time = gl.getUniformLocation(program, "u_time");
          uLoc.progress = gl.getUniformLocation(program, "u_progress");
          uLoc.saturation = gl.getUniformLocation(program, "u_saturation");
          uLoc.color1 = gl.getUniformLocation(program, "u_color1");
          uLoc.color2 = gl.getUniformLocation(program, "u_color2");
          uLoc.color3 = gl.getUniformLocation(program, "u_color3");
          available = true;
        } else {
          console.warn("[blobMelt] program link error:", gl.getProgramInfoLog(program));
          gl.deleteProgram(program);
          program = null;
        }
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    }
  }

  let hasSnapshot = false;

  return {
    canvas,
    snapshotCanvas,
    isAvailable(): boolean {
      return available;
    },
    beginSnapshot(width: number, height: number, dpr: number): CanvasRenderingContext2D | null {
      if (!snapshotCtx || width <= 0 || height <= 0) return null;
      const targetW = Math.max(2, Math.floor(width * dpr));
      const targetH = Math.max(2, Math.floor(height * dpr));
      if (snapshotCanvas.width !== targetW || snapshotCanvas.height !== targetH) {
        snapshotCanvas.width = targetW;
        snapshotCanvas.height = targetH;
      }
      snapshotCtx.setTransform(1, 0, 0, 1, 0, 0);
      snapshotCtx.clearRect(0, 0, targetW, targetH);
      snapshotCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hasSnapshot = true;
      return snapshotCtx;
    },
    uploadSnapshot(): void {
      if (!available || !gl || !tex || !hasSnapshot) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        snapshotCanvas
      );
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    },
    render(
      progress,
      timeSec,
      width,
      height,
      accentHex,
      accent2Hex,
      saturationScale
    ): boolean {
      if (!available || !gl || !program || !vao || !tex || !hasSnapshot) {
        return false;
      }
      // Match snapshot physical resolution so texels map crisply
      const rw = snapshotCanvas.width;
      const rh = snapshotCanvas.height;
      if (canvas.width !== rw || canvas.height !== rh) {
        canvas.width = rw;
        canvas.height = rh;
      }

      gl.viewport(0, 0, rw, rh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const c1 = rgbToUnitVec3(accentHex);
      const c2 = rgbToUnitVec3(accent2Hex);
      const c3 = softComplementRgb(accentHex);
      const sat = Math.max(0.1, Math.min(1.4, saturationScale));

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (uLoc.textTex) gl.uniform1i(uLoc.textTex, 0);
      if (uLoc.resolution) gl.uniform2f(uLoc.resolution, width, height);
      if (uLoc.time) gl.uniform1f(uLoc.time, timeSec);
      if (uLoc.progress) gl.uniform1f(uLoc.progress, Math.max(0, Math.min(1, progress)));
      if (uLoc.saturation) gl.uniform1f(uLoc.saturation, sat);
      if (uLoc.color1) gl.uniform3f(uLoc.color1, c1[0], c1[1], c1[2]);
      if (uLoc.color2) gl.uniform3f(uLoc.color2, c2[0], c2[1], c2[2]);
      if (uLoc.color3) gl.uniform3f(uLoc.color3, c3[0], c3[1], c3[2]);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    destroy(): void {
      if (gl) {
        if (tex) gl.deleteTexture(tex);
        if (vao) gl.deleteVertexArray(vao);
        if (program) gl.deleteProgram(program);
      }
      tex = null;
      vao = null;
      program = null;
      available = false;
      hasSnapshot = false;
    },
  };
}
