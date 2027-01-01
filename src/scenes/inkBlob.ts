import { hexToRgb } from "../styles/theme";

export interface SmoothedBands {
  bass: number;
  mid: number;
  high: number;
  rms: number;
}

export interface BlobDeform {
  press: number;    // [0, 0.075] viscous one-way bass compression (zero oscillation)
  swell: number;    // [0, 1] sustained mid harmonic radial expansion
  grit: number;     // [0, 1] smooth mid-high edge turbulence & warp roughness
  shimmer: number;  // [0, 1] high-frequency airy shimmer
  satHigh: number;  // [0, 1] Satellite 1 (TR) — snappy hi-hats/cymbals
  satMid: number;   // [0, 1] Satellite 2 (TL) — smooth mid/guitar/vocal swell & roughness
  satBass: number;  // [0, 1] Satellite 3 (BR) — slower, heavier bass counterbalance bloom
}

export interface BlobAbsorbState {
  fill: number;      // [0, 1] pigment bleed from center outward into full marbled ink
  entryDirX: number; // Normalized entry direction X (WebGL Y-up)
  entryDirY: number; // Normalized entry direction Y (WebGL Y-up)
  swellBoost: number; // Gentle damped radial swell while absorbing
  audioGate: number; // [0, 1] 0x audio reactivity until artwork card is fully consumed
}

export interface InkBlobRenderer {
  canvas: HTMLCanvasElement;
  isAvailable(): boolean;
  render(
    dtSec: number,
    width: number,
    height: number,
    bands: SmoothedBands,
    accentHex: string,
    accent2Hex: string,
    scale: number,
    centerXNorm: number,
    centerYNorm: number,
    reactivityScale?: number,
    saturationScale?: number,
    deform?: BlobDeform,
    absorb?: BlobAbsorbState,
    extraAccents?: [string, string, string]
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

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform vec2 u_center;
uniform float u_time;
uniform float u_sat_time;
uniform float u_swirl;
uniform float u_bass;
uniform float u_mid;
uniform float u_high;
uniform float u_rms;
uniform float u_scale;
uniform float u_saturation;
uniform float u_press;
uniform float u_swell;
uniform float u_grit;
uniform float u_shimmer;
uniform float u_sat_high;
uniform float u_sat_mid;
uniform float u_sat_bass;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;
uniform vec3 u_color4;
uniform vec3 u_color5;
uniform float u_absorb_fill;
uniform vec2 u_absorb_dir;
uniform float u_absorb_swell;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Smooth 2D value noise with quintic interpolation (zero spiky ridges)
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

// 4-octave fBM with mild rotation between octaves for organic liquid flow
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

float blobSignedDist(
  vec2 lp,
  float baseRad,
  float scale,
  float phase,
  float pressAmt,
  float swellAmt,
  float gritAmt,
  out float outRadius
) {
  // Viscous, non-oscillating area-preserving compression on bass hits (zero jelly jiggle)
  vec2 sp = lp * vec2(1.0 - pressAmt, 1.0 + pressAmt);
  float dist = length(sp);
  float angle = atan(sp.y, sp.x);
  vec2 dir = vec2(cos(angle), sin(angle));

  // Low-frequency smooth angular breathing lobes (softened gently during sustained swells)
  float lobeSoft = 1.0 - swellAmt * 0.18;
  float lobeWave =
      0.065 * sin(angle * 3.0 + u_time * 0.45 + phase) +
      0.048 * sin(angle * 5.0 - u_time * 0.34 + phase * 1.3) +
      0.032 * cos(angle * 7.0 + u_time * 0.22 - phase * 0.7);

  float noiseLobe =
      (fbm(dir * 1.45 + vec2(u_time * 0.14 + phase, -u_time * 0.11 - phase * 0.6)) - 0.5) * 0.20;

  // Smooth organic mid-high edge turbulence & roughness
  float gritEdge =
      (fbm(dir * 5.2 + vec2(u_time * 1.05 + phase, -u_time * 0.88 - phase * 0.4)) - 0.5) * 0.105 * gritAmt;

  float breath = 1.0 + u_bass * 0.14 + u_rms * 0.05 + swellAmt * 0.22;
  float radScale = baseRad / 0.34;
  float baseRadius = baseRad * scale * breath;
  float lobePush = ((lobeWave + noiseLobe) * (0.85 + u_bass * 0.45) * lobeSoft + gritEdge) * scale * radScale;
  outRadius = max(baseRad * 0.25 * scale, baseRadius + lobePush);
  return dist - outRadius;
}

// Lightweight Interleaved Gradient Noise (IGN) for band-free 8-bit dithering
float ign(vec2 coord) {
  return fract(52.9829189 * fract(dot(coord, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 p = (v_uv - u_center) * aspect;

  // Main big blob + 3 satellite blobs with distinct per-band roles (no uniform squash mirroring)
  float rMain, rTL, rBR, rTR;
  float dMain = blobSignedDist(p, 0.34, u_scale, 0.0, u_press, u_swell + u_absorb_swell, u_grit, rMain);

  // Satellite 2 (Top-Left) — Mids / Guitar / Vocals: snappy micro-scale pop, radial nudge & drift matching TR
  float midDrift = (0.015 + 0.018 * u_sat_mid) * u_scale;
  vec2 cTL = vec2(-0.48, 0.27) * u_scale * (1.0 + u_sat_mid * 0.14)
           + vec2(sin(u_sat_time * 0.68 + 1.1), cos(u_sat_time * 0.58 + 0.4)) * midDrift;
  float dTL = blobSignedDist(p - cTL, 0.072 * (1.0 + u_sat_mid * 0.14), u_scale, 2.1, 0.0, u_sat_mid * 0.72, u_sat_mid * 0.25, rTL);

  // Satellite 3 (Bottom-Right) — Bass / Kick: snappy micro-scale pop, radial nudge & drift matching TR
  float bassDrift = (0.015 + 0.018 * u_sat_bass) * u_scale;
  vec2 cBR = vec2(0.50, -0.26) * u_scale * (1.0 + u_sat_bass * 0.14)
           + vec2(cos(u_sat_time * 0.68 + 2.4), sin(u_sat_time * 0.58 + 1.7)) * bassDrift;
  float dBR = blobSignedDist(p - cBR, 0.064 * (1.0 + u_sat_bass * 0.14), u_scale, 4.3, 0.0, u_sat_bass * 0.72, u_sat_bass * 0.25, rBR);

  // Satellite 1 (Top-Right) — Hi-hats / Highs: snappy micro-scale pop, radial nudge & crisp rim
  float highDrift = (0.015 + 0.018 * u_sat_high) * u_scale;
  vec2 cTR = vec2(0.46, 0.30) * u_scale * (1.0 + u_sat_high * 0.14)
           + vec2(sin(u_sat_time * 0.68 + 3.8), cos(u_sat_time * 0.58 + 2.9)) * highDrift;
  float dTR = blobSignedDist(p - cTR, 0.036 * (1.0 + u_sat_high * 0.14), u_scale, 5.7, 0.0, u_sat_high * 0.72, u_sat_high * 0.25, rTR);

  float edgeDist = min(min(dMain, dTL), min(dBR, dTR));
  float aa = max(0.008, 2.2 / max(1.0, min(u_resolution.x, u_resolution.y)));
  float mask = 1.0 - smoothstep(-aa * 1.4, aa * 1.4, edgeDist);

  // Tighter continuous finite-support outer aura falloff (lands cleanly at 0.0)
  float dOut = max(0.0, edgeDist);
  float auraWindow = smoothstep(0.24, 0.0, dOut);
  float aura = exp(-dOut * 14.5) * auraWindow * auraWindow * (0.09 + u_high * 0.18);
  if (mask <= 0.0 && aura <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }

  // Two-stage domain-warped fBM for liquid ink swirling inside every blob
  float warpAmt = 1.35 + u_mid * 0.75 + u_rms * 0.55 + u_grit * 0.95;
  vec2 np = p * (2.6 / max(0.35, u_scale)) + vec2(u_swirl * 0.18, -u_swirl * 0.13);

  vec2 q = vec2(
    fbm(np + vec2(0.0, 0.0)),
    fbm(np + vec2(5.2, 1.3) + vec2(u_swirl * 0.12))
  );

  vec2 r = vec2(
    fbm(np + warpAmt * q + vec2(1.7, 9.2) + 0.15 * u_swirl),
    fbm(np + warpAmt * q + vec2(8.3, 2.8) - 0.12 * u_swirl)
  );

  float f = fbm(np + warpAmt * r);
  float f2 = fbm(np * 1.18 + warpAmt * vec2(r.y, -r.x) + vec2(4.3, -2.7));

  // Layer 5 real palette swatches like wet marbling ink:
  // AC1 anchor (~40-50%), AC2 secondary veins (~20-25%), AC3-AC5 swirling pockets (~25-35% combined)
  float m2 = smoothstep(0.52, 0.68, f) * 0.90;
  float m3 = smoothstep(0.58, 0.72, f2) * (1.0 - m2 * 0.65) * 0.88;
  float m4 = smoothstep(0.61, 0.74, q.x * 0.55 + r.y * 0.45) * (1.0 - m2 * 0.55) * (1.0 - m3 * 0.55) * 0.86;
  float m5 = smoothstep(0.62, 0.75, (1.0 - f) * 0.50 + f2 * 0.50) * (1.0 - m2 * 0.50) * (1.0 - m3 * 0.50) * (1.0 - m4 * 0.50) * 0.84;

  vec3 mainCol = mix(u_color1, u_color2, m2);
  mainCol = mix(mainCol, u_color3, m3);
  mainCol = mix(mainCol, u_color4, m4);
  mainCol = mix(mainCol, u_color5, m5);
  vec3 ac1Lift = mix(u_color1, vec3(1.0), 0.28);
  mainCol = mix(mainCol, ac1Lift, smoothstep(0.70, 0.93, length(q) * 0.55 + r.x * 0.45) * 0.16);

  // Distinct satellite pigment roles echoing the full 5-color palette
  vec3 col = mainCol;
  if (dTL < dMain && dTL <= dBR && dTL <= dTR) {
    col = mix(u_color1, u_color3, smoothstep(0.54, 0.74, f) * 0.48);
  } else if (dBR < dMain && dBR <= dTL && dBR <= dTR) {
    col = mix(u_color4, u_color1, smoothstep(0.52, 0.72, f2) * 0.45);
  } else if (dTR < dMain && dTR <= dTL && dTR <= dBR) {
    col = mix(u_color2, u_color5, smoothstep(0.52, 0.72, f) * 0.42);
  }

  // Normalize internal depth shading per blob so smaller blobs stay just as vibrant
  float depthMain = smoothstep(0.0, -rMain * 0.85, dMain);
  float depthTL = smoothstep(0.0, -rTL * 0.85, dTL);
  float depthBR = smoothstep(0.0, -rBR * 0.85, dBR);
  float depthTR = smoothstep(0.0, -rTR * 0.85, dTR);
  float interiorDepth = max(max(depthMain, depthTL), max(depthBR, depthTR));
  col *= 0.82 + 0.24 * interiorDepth;

  float sheen = smoothstep(0.45, 0.78, fbm(np * 1.4 + r * 0.8 - vec2(0.4, 0.6)));
  col += vec3(0.06, 0.06, 0.08) * sheen;

  // Soft luminous rim highlight driven by smoothed highs + crisp hi-hat edge pop on TR satellite
  float rim = smoothstep(-0.075, -0.002, edgeDist) * (1.0 - smoothstep(-0.002, 0.025, edgeDist));
  float trRim = smoothstep(-0.032, -0.001, dTR) * (1.0 - smoothstep(-0.001, 0.014, dTR));
  float rimShimmer = 0.68 + 0.32 * sin(atan(p.y, p.x) * 19.0 + u_time * 6.0);
  vec3 rimColor = mix(u_color1, vec3(1.0), 0.42);
  col += rimColor * rim * (0.22 + u_high * 0.48 + u_shimmer * 0.30 * rimShimmer);
  col += mix(u_color2, vec3(1.0), 0.62) * trRim * u_sat_high * 0.42;

  // Mood-driven luma-based saturation scaling
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = clamp(mix(vec3(luma), col, u_saturation), 0.0, 1.0);

  vec3 auraCol = mix(u_color1, u_color2, 0.25);
  float auraLuma = dot(auraCol, vec3(0.2126, 0.7152, 0.0722));
  auraCol = clamp(mix(vec3(auraLuma), auraCol, u_saturation), 0.0, 1.0);

  // Organic center-outward inky pigment spread during artwork absorption
  if (u_absorb_fill < 0.999) {
    float radNorm = length(p) / max(0.25, u_scale * 0.68);
    float inkTendrils = (f - 0.5) * 0.34 + (f2 - 0.5) * 0.22 + (q.x - 0.5) * 0.14;
    float capillary = (fbm(np * 2.6 + r * 0.9) - 0.5) * 0.14;
    float inkFront = radNorm + inkTendrils + capillary;

    float spreadRadius = mix(-0.38, 1.38, u_absorb_fill);
    float bleed = (1.0 - smoothstep(spreadRadius - 0.09, spreadRadius + 0.06, inkFront))
                * smoothstep(0.0, 0.04, u_absorb_fill);

    // Subtle concentrated pigment pooling along the advancing wet-ink frontier
    float frontRim = smoothstep(spreadRadius - 0.15, spreadRadius - 0.02, inkFront)
                   * (1.0 - smoothstep(spreadRadius - 0.02, spreadRadius + 0.07, inkFront));
    float rimFade = 1.0 - smoothstep(0.84, 1.0, u_absorb_fill);

    vec3 neutralBase = vec3(0.14, 0.14, 0.155) * (0.85 + 0.20 * interiorDepth);
    vec3 saturatedCol = mix(col, mix(col, u_color1, 0.40) * 0.84, frontRim * 0.52 * rimFade);
    col = mix(neutralBase, saturatedCol, bleed);
    auraCol = mix(vec3(0.14, 0.14, 0.155), auraCol, bleed);
  }

  // Subtle vignette fade near outer rim of silhouette
  float alpha = clamp(mask, 0.0, 1.0);
  vec3 premulRgb = col * alpha + auraCol * aura * (1.0 - alpha);
  float finalA = clamp(alpha + aura * (1.0 - alpha), 0.0, 1.0);

  // Never dither truly transparent pixels so empty overlay stays 100% clear
  if (finalA <= 0.0004) {
    fragColor = vec4(0.0);
    return;
  }

  // Triangular-PDF Interleaved Gradient Noise dithering in straight RGB & alpha
  // Boosted gently in the low-alpha tail (alpha < 0.25), tapered cleanly at 0 and in the core
  vec3 straightRgb = clamp(premulRgb / finalA, 0.0, 1.0);
  float ditherA = ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + vec2(47.0, 17.0)) - 1.0;
  vec3 ditherRgb = vec3(
    ign(gl_FragCoord.xy + vec2(11.3, 29.1)) + ign(gl_FragCoord.xy + vec2(71.7, 5.3)) - 1.0,
    ign(gl_FragCoord.xy + vec2(23.7, 61.9)) + ign(gl_FragCoord.xy + vec2(3.1, 41.7)) - 1.0,
    ign(gl_FragCoord.xy + vec2(53.9, 13.7)) + ign(gl_FragCoord.xy + vec2(37.3, 83.1)) - 1.0
  );

  float tailFactor = 1.0 - smoothstep(0.0, 0.25, finalA);
  float edgeFade = smoothstep(0.0, 0.012, finalA);
  float alphaAmp = mix(0.65, 1.85, tailFactor) * edgeFade / 255.0;
  float rgbAmp = mix(0.65, 1.25, tailFactor) / 255.0;
  float ditheredA = clamp(finalA + ditherA * alphaAmp, 0.0, 1.0);
  vec3 ditheredRgb = clamp(straightRgb + ditherRgb * rgbAmp, 0.0, 1.0);

  // Re-premultiply consistently after dithering (guarantees rgb <= alpha, no dark halo)
  fragColor = vec4(ditheredRgb * ditheredA, ditheredA);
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
    console.warn("[inkBlob] shader compile error:", gl.getShaderInfoLog(shader));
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
  // Subtle luminous lift of AC1 instead of an inverted opposite hue that fights AC1 dominance.
  const cr = r + (255 - r) * 0.28;
  const cg = g + (255 - g) * 0.28;
  const cb = b + (255 - b) * 0.28;
  return [
    Math.max(0.12, Math.min(0.98, cr / 255)),
    Math.max(0.12, Math.min(0.98, cg / 255)),
    Math.max(0.12, Math.min(0.98, cb / 255)),
  ];
}

/**
 * Lightweight WebGL2 domain-warped fBM liquid ink blob overlay renderer.
 * Gracefully degrades to a no-op if WebGL2 is unavailable.
 */
export function createInkBlob(): InkBlobRenderer {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;

  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });

  if (!gl) {
    return {
      canvas,
      isAvailable: () => false,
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
    console.warn("[inkBlob] program link error:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return {
      canvas,
      isAvailable: () => false,
      render: () => {},
      destroy: () => {},
    };
  }

  const vao = gl.createVertexArray();
  gl.useProgram(program);

  const locResolution = gl.getUniformLocation(program, "u_resolution");
  const locCenter = gl.getUniformLocation(program, "u_center");
  const locTime = gl.getUniformLocation(program, "u_time");
  const locSatTime = gl.getUniformLocation(program, "u_sat_time");
  const locSwirl = gl.getUniformLocation(program, "u_swirl");
  const locBass = gl.getUniformLocation(program, "u_bass");
  const locMid = gl.getUniformLocation(program, "u_mid");
  const locHigh = gl.getUniformLocation(program, "u_high");
  const locRms = gl.getUniformLocation(program, "u_rms");
  const locScale = gl.getUniformLocation(program, "u_scale");
  const locSaturation = gl.getUniformLocation(program, "u_saturation");
  const locPress = gl.getUniformLocation(program, "u_press");
  const locSwell = gl.getUniformLocation(program, "u_swell");
  const locGrit = gl.getUniformLocation(program, "u_grit");
  const locShimmer = gl.getUniformLocation(program, "u_shimmer");
  const locSatHigh = gl.getUniformLocation(program, "u_sat_high");
  const locSatMid = gl.getUniformLocation(program, "u_sat_mid");
  const locSatBass = gl.getUniformLocation(program, "u_sat_bass");
  const locColor1 = gl.getUniformLocation(program, "u_color1");
  const locColor2 = gl.getUniformLocation(program, "u_color2");
  const locColor3 = gl.getUniformLocation(program, "u_color3");
  const locColor4 = gl.getUniformLocation(program, "u_color4");
  const locColor5 = gl.getUniformLocation(program, "u_color5");
  const locAbsorbFill = gl.getUniformLocation(program, "u_absorb_fill");
  const locAbsorbDir = gl.getUniformLocation(program, "u_absorb_dir");
  const locAbsorbSwell = gl.getUniformLocation(program, "u_absorb_swell");

  let timeAcc = 0;
  let satTimeAcc = 0;
  let swirlAcc = 0;
  let curW = 0;
  let curH = 0;

  return {
    canvas,
    isAvailable: () => true,
    render(
      dtSec,
      width,
      height,
      bands,
      accentHex,
      accent2Hex,
      scale,
      centerXNorm,
      centerYNorm,
      reactivityScale = 1.0,
      saturationScale = 1.0,
      deform,
      absorb,
      extraAccents
    ): void {
      // 0.75x internal resolution keeps soft organic blob silky at 60fps.
      const targetW = Math.max(64, Math.floor(width * 0.75));
      const targetH = Math.max(64, Math.floor(height * 0.75));
      if (targetW !== curW || targetH !== curH) {
        curW = targetW;
        curH = targetH;
        canvas.width = targetW;
        canvas.height = targetH;
        gl.viewport(0, 0, targetW, targetH);
      }

      const react = Math.max(0.3, Math.min(1.6, reactivityScale));
      const sat = Math.max(0.1, Math.min(1.3, saturationScale));
      const rBass = Math.min(1.0, bands.bass * react);
      const rMid = Math.min(1.0, bands.mid * react);
      const rHigh = Math.min(1.0, bands.high * (0.75 + 0.25 * react));
      const rRms = Math.min(1.0, bands.rms * react);
      const dPress = Math.max(0, Math.min(0.075, deform?.press ?? 0));
      const dSwell = Math.max(0, Math.min(1.0, deform?.swell ?? 0));
      const dGrit = Math.max(0, Math.min(1.0, deform?.grit ?? 0));
      const dShimmer = Math.max(0, Math.min(1.0, deform?.shimmer ?? 0));
      const dSatHigh = Math.max(0, Math.min(1.0, deform?.satHigh ?? 0));
      const dSatMid = Math.max(0, Math.min(1.0, deform?.satMid ?? 0));
      const dSatBass = Math.max(0, Math.min(1.0, deform?.satBass ?? 0));

      timeAcc += dtSec * (0.68 + rRms * 0.5) * (0.65 + 0.35 * react);
      const satEnergy = Math.max(dSatHigh, dSatMid, dSatBass);
      satTimeAcc += dtSec * (0.65 + satEnergy * 2.2 + dShimmer * 0.8);
      swirlAcc += dtSec * (0.48 + rMid * 1.15 + rRms * 0.85 + dGrit * 0.45) * react;

      const c1 = rgbToUnitVec3(accentHex);
      const c2 = rgbToUnitVec3(accent2Hex);
      const c3 = extraAccents ? rgbToUnitVec3(extraAccents[0]) : softComplementRgb(accentHex);
      const c4 = extraAccents ? rgbToUnitVec3(extraAccents[1]) : c1;
      const c5 = extraAccents ? rgbToUnitVec3(extraAccents[2]) : c2;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.uniform2f(locResolution, targetW, targetH);
      gl.uniform2f(locCenter, centerXNorm, 1.0 - centerYNorm);
      gl.uniform1f(locTime, timeAcc);
      gl.uniform1f(locSatTime, satTimeAcc);
      gl.uniform1f(locSwirl, swirlAcc);
      gl.uniform1f(locBass, rBass);
      gl.uniform1f(locMid, rMid);
      gl.uniform1f(locHigh, rHigh);
      gl.uniform1f(locRms, rRms);
      gl.uniform1f(locScale, scale);
      gl.uniform1f(locSaturation, sat);
      gl.uniform1f(locPress, dPress);
      gl.uniform1f(locSwell, dSwell);
      gl.uniform1f(locGrit, dGrit);
      gl.uniform1f(locShimmer, dShimmer);
      gl.uniform1f(locSatHigh, dSatHigh);
      gl.uniform1f(locSatMid, dSatMid);
      gl.uniform1f(locSatBass, dSatBass);
      gl.uniform3f(locColor1, c1[0], c1[1], c1[2]);
      gl.uniform3f(locColor2, c2[0], c2[1], c2[2]);
      gl.uniform3f(locColor3, c3[0], c3[1], c3[2]);
      gl.uniform3f(locColor4, c4[0], c4[1], c4[2]);
      gl.uniform3f(locColor5, c5[0], c5[1], c5[2]);
      gl.uniform1f(locAbsorbFill, absorb ? Math.max(0, Math.min(1, absorb.fill)) : 1.0);
      gl.uniform2f(locAbsorbDir, absorb ? absorb.entryDirX : 1.0, absorb ? absorb.entryDirY : 0.0);
      gl.uniform1f(locAbsorbSwell, absorb ? Math.max(0, Math.min(0.6, absorb.swellBoost)) : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy(): void {
      if (vao) gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
