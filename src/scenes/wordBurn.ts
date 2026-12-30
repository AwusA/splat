import { getCardstockPattern } from "../engine/paperIcons";

export interface WordBurnRenderer {
  canvas: HTMLCanvasElement;
  isAvailable(): boolean;
  beginWord(width: number, height: number, dpr: number): CanvasRenderingContext2D | null;
  uploadWord(): void;
  render(
    progress: number,
    timeSec: number,
    width: number,
    height: number,
    dpr: number,
    texOffsetX: number,
    texOffsetY: number
  ): boolean;
  drawFallback(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    wordWidth: number,
    progress: number,
    texOffsetX: number,
    texOffsetY: number
  ): void;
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

// Mirrors blobMelt.ts's 4-octave rotated fBM + 2-stage domain-warped organic front,
// burning glyphs through yellow -> orange -> red into textured gray-charcoal cardstock
// while keeping full alpha so the burnt word never disappears.
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_wordTex;
uniform sampler2D u_charTex;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_progress;
uniform float u_dpr;
uniform vec2 u_texOffset;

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
  if (u_progress <= 0.0005) {
    fragColor = texture(u_wordTex, v_uv);
    return;
  }

  float burnOn = smoothstep(0.0, 0.08, u_progress);
  float emberFade = 1.0 - smoothstep(0.88, 1.0, u_progress);

  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 p = (v_uv - 0.5) * aspect;

  // Flowing two-stage domain-warped burn front
  float swirl = u_time * 0.28 + u_progress * 1.1;
  vec2 np = p * 3.1 + vec2(swirl * 0.14, -swirl * 0.11);

  vec2 q = vec2(
    fbm(np),
    fbm(np + vec2(5.2, 1.3) + vec2(swirl * 0.09))
  );

  vec2 r = vec2(
    fbm(np + 1.40 * q + vec2(1.7, 9.2) + 0.12 * swirl),
    fbm(np + 1.40 * q + vec2(8.3, 2.8) - 0.10 * swirl)
  );

  float f = fbm(np + 1.40 * r);

  // Subtle left-to-right and bottom-to-top creep across the letters
  float stagger = v_uv.x * 0.24 + v_uv.y * 0.12;
  float noiseField = f * 0.72 + stagger;

  float threshold = mix(-0.30, 1.38, u_progress);
  float dist = noiseField - threshold;

  // Gentle upward heat-shimmer UV warp strictly inside the active burning rim
  float activeBand = smoothstep(-0.08, 0.06, dist) * (1.0 - smoothstep(0.06, 0.24, dist)) * burnOn * emberFade;
  vec2 shimmer = vec2((q.x - 0.5) * 0.012, (r.y - 0.35) * 0.014) * activeBand;
  vec4 tex = texture(u_wordTex, clamp(v_uv + shimmer, 0.0, 1.0));
  if (tex.a <= 0.0001) {
    fragColor = vec4(0.0);
    return;
  }

  vec3 unburntRgb = clamp(tex.rgb / max(1e-4, tex.a), 0.0, 1.0);

  // Pixel-locked gray-charcoal cardstock texture (same tile as icon cutouts, lifted gently to gray charcoal)
  vec2 charUv = (gl_FragCoord.xy + u_texOffset) / (128.0 * max(1.0, u_dpr));
  vec3 charRgb = texture(u_charTex, charUv).rgb;

  // Orange-yellow-red-charcoal progression behind the burn front
  vec3 cYellow = vec3(1.00, 0.87, 0.42);  // #ffdf6b leading white-hot spark
  vec3 cOrange = vec3(1.00, 0.45, 0.08);  // #ff7315 hot amber-orange
  vec3 cRed    = vec3(0.71, 0.13, 0.07);  // #b52012 deep ember red

  // Transition unburnt -> yellow -> orange -> red -> textured gray charcoal
  float toChar = (1.0 - smoothstep(-0.14, 0.16, dist)) * burnOn;
  vec3 burntState = charRgb;

  // Compose fire bands strictly in the active ember rim
  float wRed    = smoothstep(-0.16, -0.02, dist) * (1.0 - smoothstep(0.08, 0.20, dist));
  float wOrange = smoothstep(-0.04, 0.05, dist)  * (1.0 - smoothstep(0.11, 0.21, dist));
  float wYellow = smoothstep(0.05, 0.13, dist)   * (1.0 - smoothstep(0.16, 0.25, dist));

  float flicker = 0.88 + 0.12 * sin(u_time * 9.0 + f * 12.0);
  vec3 fireCol = cRed * wRed;
  fireCol = mix(fireCol, cOrange, clamp(wOrange * 1.15, 0.0, 1.0));
  fireCol = mix(fireCol, cYellow, clamp(wYellow * 1.25, 0.0, 1.0));
  float fireAmt = clamp(max(max(wRed, wOrange), wYellow) * burnOn * emberFade * flicker, 0.0, 1.0);

  vec3 finalRgb = mix(unburntRgb, burntState, toChar);
  finalRgb = mix(finalRgb, fireCol, fireAmt * 0.92);

  // Full tex.a preserved so the burnt word stays visible as textured gray charcoal
  fragColor = vec4(clamp(finalRgb, 0.0, 1.0) * tex.a, tex.a);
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
    console.warn("[wordBurn] shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function buildCharcoalCardstockCanvas(): HTMLCanvasElement {
  const size = 128;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext("2d");
  if (!tctx) return tile;

  const pat = getCardstockPattern(tctx, true);
  if (pat) {
    tctx.fillStyle = pat;
    tctx.fillRect(0, 0, size, size);
  } else {
    tctx.fillStyle = "#2b2d33";
    tctx.fillRect(0, 0, size, size);
  }

  // Lift dark cardstock gently into matte gray charcoal so texture reads clearly over dark backgrounds
  tctx.globalCompositeOperation = "source-atop";
  tctx.fillStyle = "rgba(88, 92, 100, 0.34)";
  tctx.fillRect(0, 0, size, size);
  tctx.globalCompositeOperation = "source-over";
  return tile;
}

/**
 * Reused offscreen WebGL2 burn shader for `heat` (burn/hot) lyric words.
 * Dissolves slowly through yellow -> orange -> red into textured gray-charcoal cardstock.
 */
export function createWordBurn(): WordBurnRenderer {
  const wordCanvas = document.createElement("canvas");
  wordCanvas.width = 2;
  wordCanvas.height = 2;
  const wordCtx = wordCanvas.getContext("2d", { alpha: true });

  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;

  const drawFallback = (
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    wordWidth: number,
    progress: number,
    texOffsetX: number,
    texOffsetY: number
  ): void => {
    const p = Math.max(0, Math.min(1, progress));
    const pat = getCardstockPattern(ctx, true);
    ctx.save();
    if (pat && typeof pat.setTransform === "function" && typeof DOMMatrix !== "undefined") {
      pat.setTransform(new DOMMatrix().translate(texOffsetX, texOffsetY));
    }
    const edge = x + wordWidth * p;
    const grad = ctx.createLinearGradient(edge - 28, 0, edge + 28, 0);
    grad.addColorStop(0.0, "#464950");
    grad.addColorStop(0.38, "#b52012");
    grad.addColorStop(0.66, "#ff7315");
    grad.addColorStop(0.84, "#ffdf6b");
    grad.addColorStop(1.0, "rgba(244, 242, 238, 1)");
    ctx.fillStyle = p >= 0.98 && pat ? pat : grad;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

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
  let wordTex: WebGLTexture | null = null;
  let charTex: WebGLTexture | null = null;
  let available = false;

  const uLoc = {
    wordTex: null as WebGLUniformLocation | null,
    charTex: null as WebGLUniformLocation | null,
    resolution: null as WebGLUniformLocation | null,
    time: null as WebGLUniformLocation | null,
    progress: null as WebGLUniformLocation | null,
    dpr: null as WebGLUniformLocation | null,
    texOffset: null as WebGLUniformLocation | null,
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

          wordTex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, wordTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

          const charCanvas = buildCharcoalCardstockCanvas();
          charTex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, charTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, charCanvas);

          uLoc.wordTex = gl.getUniformLocation(program, "u_wordTex");
          uLoc.charTex = gl.getUniformLocation(program, "u_charTex");
          uLoc.resolution = gl.getUniformLocation(program, "u_resolution");
          uLoc.time = gl.getUniformLocation(program, "u_time");
          uLoc.progress = gl.getUniformLocation(program, "u_progress");
          uLoc.dpr = gl.getUniformLocation(program, "u_dpr");
          uLoc.texOffset = gl.getUniformLocation(program, "u_texOffset");
          available = true;
        } else {
          console.warn("[wordBurn] program link error:", gl.getProgramInfoLog(program));
          gl.deleteProgram(program);
          program = null;
        }
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    }
  }

  let hasWord = false;

  return {
    canvas,
    isAvailable: () => available,
    beginWord(width, height, dpr): CanvasRenderingContext2D | null {
      if (!wordCtx || width <= 0 || height <= 0) return null;
      const targetW = Math.max(2, Math.ceil(width * dpr));
      const targetH = Math.max(2, Math.ceil(height * dpr));
      if (wordCanvas.width !== targetW || wordCanvas.height !== targetH) {
        wordCanvas.width = targetW;
        wordCanvas.height = targetH;
      }
      wordCtx.setTransform(1, 0, 0, 1, 0, 0);
      wordCtx.clearRect(0, 0, targetW, targetH);
      wordCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hasWord = true;
      return wordCtx;
    },
    uploadWord(): void {
      if (!available || !gl || !wordTex || !hasWord) return;
      gl.bindTexture(gl.TEXTURE_2D, wordTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wordCanvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    },
    render(progress, timeSec, width, height, dpr, texOffsetX, texOffsetY): boolean {
      if (!available || !gl || !program || !vao || !wordTex || !charTex || !hasWord) {
        return false;
      }
      const rw = wordCanvas.width;
      const rh = wordCanvas.height;
      if (canvas.width !== rw || canvas.height !== rh) {
        canvas.width = rw;
        canvas.height = rh;
      }

      gl.viewport(0, 0, rw, rh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, wordTex);
      if (uLoc.wordTex) gl.uniform1i(uLoc.wordTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, charTex);
      if (uLoc.charTex) gl.uniform1i(uLoc.charTex, 1);

      if (uLoc.resolution) gl.uniform2f(uLoc.resolution, width, height);
      if (uLoc.time) gl.uniform1f(uLoc.time, timeSec);
      if (uLoc.progress) gl.uniform1f(uLoc.progress, Math.max(0, Math.min(1, progress)));
      if (uLoc.dpr) gl.uniform1f(uLoc.dpr, Math.max(1, dpr));
      if (uLoc.texOffset) gl.uniform2f(uLoc.texOffset, texOffsetX, texOffsetY);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    drawFallback,
    destroy(): void {
      if (gl) {
        if (charTex) gl.deleteTexture(charTex);
        if (wordTex) gl.deleteTexture(wordTex);
        if (vao) gl.deleteVertexArray(vao);
        if (program) gl.deleteProgram(program);
      }
      charTex = null;
      wordTex = null;
      vao = null;
      program = null;
      available = false;
      hasWord = false;
    },
  };
}
