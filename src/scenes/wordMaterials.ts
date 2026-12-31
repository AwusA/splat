export type WordMaterialKind =
  | "wet-drip"
  | "fade-ghost"
  | "freeze"
  | "soft-blur"
  | "echo-plate"
  | "metallic-foil"
  | "crystal-facet"
  | "wood-block"
  | "chalk-dust";

export interface WordMaterialRenderer {
  canvas: HTMLCanvasElement;
  isAvailable(): boolean;
  beginWord(width: number, height: number, dpr: number): CanvasRenderingContext2D | null;
  uploadWord(): void;
  render(
    kind: WordMaterialKind,
    steppedProgress: number,
    steppedTimeSec: number,
    width: number,
    height: number,
    dpr: number,
    seedX: number,
    seedY: number,
    isDarkInk: boolean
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

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_wordTex;
uniform vec2 u_resolution;
uniform float u_progress;
uniform float u_time;
uniform float u_dpr;
uniform vec2 u_seed;
uniform int u_mode; // 0 = wet-drip, 1 = fade-ghost, 2 = freeze, 3 = soft-blur, 4 = echo-plate, 5 = metallic-foil, 6 = crystal-facet, 7 = wood-block, 8 = chalk-dust
uniform float u_darkInk; // 1.0 = dark ink on light cardstock, 0.0 = light ink on dark cardstock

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
  vec4 base = texture(u_wordTex, v_uv);
  float p = clamp(u_progress, 0.0, 1.0);
  if (p <= 0.001) {
    fragColor = base;
    return;
  }

  vec2 px = v_uv * u_resolution / max(0.5, u_dpr);
  vec2 texel = 1.0 / max(vec2(1.0), u_resolution);

  // ==================== MODE 0: wet-drip (Capillary Ink Bleed & Blot) ====================
  if (u_mode == 0) {
    float fiber = fbm(px * 0.14 + u_seed);
    float fineFiber = vnoise(px * 0.72 + u_seed * 1.7);
    float wickRadius = (1.1 + 2.4 * fiber) * p * u_dpr;

    vec4 accum = base;
    float maxA = base.a;
    vec3 colorSum = base.rgb;
    float weightSum = max(base.a, 0.0001);

    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.78539816 + (fineFiber - 0.5) * 0.45;
      float r = wickRadius * (0.65 + 0.35 * fract(float(i) * 0.37 + fiber));
      vec2 off = vec2(cos(ang), sin(ang)) * r * texel;
      vec4 s = texture(u_wordTex, clamp(v_uv + off, 0.0, 1.0));
      float w = s.a * (0.55 + 0.45 * fiber);
      maxA = max(maxA, s.a * smoothstep(0.22, 0.86, fiber * 0.75 + fineFiber * 0.35));
      colorSum += s.rgb * w;
      weightSum += w;
    }

    vec3 avgRgb = colorSum / max(weightSum, 0.0001);
    float bleedEdge = max(0.0, maxA - base.a);
    float wetAlpha = clamp(base.a + bleedEdge * (0.48 + 0.38 * p), 0.0, 1.0);
    if (wetAlpha <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }

    vec3 straight = mix(avgRgb, base.rgb / max(base.a, 0.001), clamp(base.a, 0.0, 1.0));
    // Rich capillary pigment pooling along the soaked edge
    float rimPool = smoothstep(0.04, 0.38, bleedEdge) * p;
    if (u_darkInk > 0.5) {
      straight *= 1.0 - 0.18 * rimPool;
    } else {
      straight = mix(straight, straight * 0.82, 0.45 * rimPool);
    }
    // Fine paper tooth modulation
    straight *= 0.94 + 0.10 * fineFiber;
    fragColor = vec4(clamp(straight, 0.0, 1.0) * wetAlpha, wetAlpha);
    return;
  }

  // ==================== MODE 1: fade-ghost (Toner Starve / Solvent Blot) ====================
  if (u_mode == 1) {
    if (base.a <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }
    float blotch = fbm(px * 0.048 + u_seed);
    float grain = fbm(px * 0.24 - u_seed * 0.6);
    float stipple = hash21(floor(px * 0.82) + u_seed * 3.1);

    float erodeField = blotch * 0.50 + grain * 0.30 + stipple * 0.20;
    float threshold = p * 0.82;
    float keepMask = smoothstep(threshold - 0.10, threshold + 0.16, erodeField);
    // Faint ghosted fiber speckles remain so the blotted word stays legible
    float ghostFloor = (0.20 + 0.14 * smoothstep(0.55, 0.92, stipple)) * (1.0 - 0.15 * p);
    float finalMask = max(keepMask, ghostFloor);

    float outA = base.a * finalMask;
    vec3 straight = base.rgb / max(base.a, 0.001);
    // Slight chalky/starved desaturation where ink lifts off
    float luma = dot(straight, vec3(0.2126, 0.7152, 0.0722));
    straight = mix(straight, vec3(luma), (1.0 - keepMask) * 0.42);
    fragColor = vec4(clamp(straight, 0.0, 1.0) * outA, outA);
    return;
  }

  // ==================== MODE 2: freeze (Frosted Vellum / Cracked Wax) ====================
  if (u_mode == 2) {
    float frostNoise = fbm(px * 0.11 + u_seed);
    float crackField = fbm(px * 0.075 - u_seed * 1.3);
    float tooth = hash21(floor(px * 1.05) + u_seed);

    // Detect jagged crystalline frost contour expansion along glyph edges
    float shardRad = (1.0 + 2.6 * p) * u_dpr;
    float edgeFrost = 0.0;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.78539816;
      float spike = 0.45 + 0.55 * step(0.46, vnoise(px * 0.32 + vec2(cos(ang), sin(ang)) * 3.0 + u_seed));
      vec2 off = vec2(cos(ang), sin(ang)) * shardRad * spike * texel;
      edgeFrost = max(edgeFrost, texture(u_wordTex, clamp(v_uv + off, 0.0, 1.0)).a * spike);
    }

    float crystalMask = max(base.a, edgeFrost * smoothstep(0.32, 0.72, frostNoise + 0.18 * p) * p);
    if (crystalMask <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }

    vec3 straight = base.a > 0.002 ? base.rgb / base.a : (u_darkInk > 0.5 ? vec3(0.26, 0.38, 0.46) : vec3(0.84, 0.90, 0.94));
    // Chalky, desaturated cyanotype frost-ink shift
    vec3 frostTint = u_darkInk > 0.5 ? vec3(0.26, 0.38, 0.46) : vec3(0.84, 0.91, 0.95);
    float luma = dot(straight, vec3(0.2126, 0.7152, 0.0722));
    vec3 chalked = mix(vec3(luma), frostTint, 0.72);
    vec3 outRgb = mix(straight, chalked, p * 0.92);

    // Hairline cracked wax veins across the glyph body
    float crackLine = 1.0 - smoothstep(0.0, 0.026, abs(crackField - 0.50));
    vec3 crackColor = u_darkInk > 0.5 ? vec3(0.92, 0.94, 0.96) : vec3(0.20, 0.28, 0.34);
    outRgb = mix(outRgb, crackColor, crackLine * base.a * p * 0.62);

    // Fine frosted vellum grain + bright crystalline shard rim
    float outerShard = max(0.0, crystalMask - base.a);
    vec3 shardCol = u_darkInk > 0.5 ? vec3(0.42, 0.56, 0.66) : vec3(0.90, 0.95, 0.98);
    outRgb = mix(outRgb, shardCol, clamp(outerShard * 1.4, 0.0, 1.0));
    outRgb *= 0.95 + 0.09 * tooth;

    // Keep stepped time live-used cleanly so shader compilers never warn on unused uniforms
    float _stepKeep = 0.0 * u_time;
    float outA = clamp(crystalMask + _stepKeep, 0.0, 1.0);
    fragColor = vec4(clamp(outRgb, 0.0, 1.0) * outA, outA);
    return;
  }

  // ==================== MODE 3: soft-blur (Wet-on-Wet Damp-Paper Ink Feather) ====================
  if (u_mode == 3) {
    float fiber = fbm(px * 0.16 + u_seed);
    float tooth = vnoise(px * 0.68 - u_seed);
    float rad = (1.1 + 2.6 * p) * u_dpr;

    float sumA = base.a * (1.0 - 0.18 * p);
    vec3 sumRgb = base.rgb * (1.0 - 0.18 * p);
    float wTotal = 1.0 - 0.18 * p;

    for (int i = 0; i < 12; i++) {
      float ang = float(i) * 0.52359878 + (fiber - 0.5) * 0.55;
      float ring = (i % 2 == 0) ? 1.0 : 0.56;
      float r = rad * ring * (0.62 + 0.68 * fiber);
      vec2 off = vec2(cos(ang), sin(ang)) * r * texel;
      vec4 s = texture(u_wordTex, clamp(v_uv + off, 0.0, 1.0));
      float w = (0.34 + 0.36 * tooth) * (i % 2 == 0 ? 0.58 : 0.92);
      sumA += s.a * w;
      sumRgb += s.rgb * w;
      wTotal += w;
    }

    float spreadA = sumA / max(wTotal, 0.0001);
    float fiberEdge = smoothstep(0.06, 0.88, spreadA * (0.82 + 0.42 * fiber));
    float outA = clamp(mix(base.a, fiberEdge, 0.62 * p), 0.0, 1.0);
    if (outA <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }

    vec3 avgStraight = sumRgb / max(sumA, 0.0001);
    vec3 baseStraight = base.a > 0.002 ? base.rgb / base.a : avgStraight;
    vec3 straight = mix(avgStraight, baseStraight, clamp(base.a, 0.0, 1.0));
    straight *= 0.93 + 0.11 * tooth;
    float _stepKeep3 = 0.0 * u_time;
    fragColor = vec4(clamp(straight, 0.0, 1.0) * (outA + _stepKeep3), outA + _stepKeep3);
    return;
  }

  // ==================== MODE 4: echo-plate (Risograph Halftone & Paper-Grain Stipple) ====================
  if (u_mode == 4) {
    if (base.a <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }

    vec2 rotPx = mat2(0.7071, -0.7071, 0.7071, 0.7071) * px * 0.42;
    vec2 cell = fract(rotPx) - 0.5;
    float dotDist = length(cell);
    float grain = fbm(px * 0.28 + u_seed);
    float tooth = hash21(floor(px * 0.9) + u_seed);

    // p=0 is near dense plate (~0.85 coverage), p=1 is far trailing plate (~0.45 coverage)
    float targetCov = mix(0.85, 0.45, p);
    float dotR = mix(0.62, 0.31, p) + (grain - 0.5) * 0.18;
    float dotMask = 1.0 - smoothstep(dotR - 0.11, dotR + 0.09, dotDist);
    float grainBreak = smoothstep(0.14 + 0.34 * p, 0.72 + 0.12 * p, grain * 0.65 + tooth * 0.35);
    float stippleMask = clamp(mix(dotMask, grainBreak, 0.42), 0.0, 1.0);
    float coverage = mix(targetCov, stippleMask, 0.45 + 0.42 * p);

    float outA = clamp(base.a * coverage, 0.0, 1.0);
    vec3 straight = base.rgb / max(base.a, 0.001);
    straight *= 0.94 + 0.10 * tooth;
    float _stepKeep4 = 0.0 * u_time;
    fragColor = vec4(clamp(straight, 0.0, 1.0) * (outA + _stepKeep4), outA + _stepKeep4);
    return;
  }

  // ==================== MODE 5: metallic-foil (Hot-Foil Stamp + Stepped Specular Glint) ====================
  if (u_mode == 5) {
    if (base.a <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }
    vec3 straight = base.rgb / max(base.a, 0.001);
    float grain = fbm(px * 0.32 + u_seed);
    float tooth = hash21(floor(px * 1.15) + u_seed * 1.9);
    float pit = smoothstep(0.18, 0.62, grain * 0.65 + tooth * 0.35);
    // Foil barely misses tiny cardstock pits
    float outA = base.a * mix(1.0, 0.80 + 0.20 * pit, p);

    // Subtle metallic satin sheen modulation + stepped diagonal glint sweep (u_time is on 3s)
    float diag = v_uv.x * 0.82 + v_uv.y * 0.42;
    float sweep = fract(u_time * 0.58 + 0.12) * 1.55 - 0.22;
    float dMain = diag - sweep;
    float bandMain = exp(-dMain * dMain * 185.0);
    float bandSide = exp(-(dMain + 0.085) * (dMain + 0.085) * 420.0) * 0.62;
    float trough = exp(-(dMain - 0.095) * (dMain - 0.095) * 90.0) * 0.24;
    float glint = clamp(bandMain + bandSide, 0.0, 1.0) * p;

    // Slight top-left hairline highlight rim & opposite deboss shadow edge
    float tlA = texture(u_wordTex, clamp(v_uv + vec2(-1.15, 1.15) * u_dpr * texel, 0.0, 1.0)).a;
    float brA = texture(u_wordTex, clamp(v_uv + vec2(1.15, -1.15) * u_dpr * texel, 0.0, 1.0)).a;
    float hiRim = clamp((base.a - tlA) * 1.8, 0.0, 1.0) * p;
    float loRim = clamp((base.a - brA) * 1.6, 0.0, 1.0) * p;

    float satin = 0.90 + 0.18 * (sin((diag * 9.0 + grain * 1.6)) * 0.5 + 0.5);
    vec3 foilRgb = straight * satin;
    foilRgb *= 1.0 - trough * p;

    // Polarity-aware hot specular highlight so glint reads crisply on dark & light cardstock
    vec3 specCol = mix(straight, vec3(1.0, 0.985, 0.93), u_darkInk > 0.5 ? 0.72 : 0.86);
    foilRgb = mix(foilRgb, specCol, glint * (u_darkInk > 0.5 ? 0.78 : 0.90));
    foilRgb = mix(foilRgb, specCol, hiRim * (u_darkInk > 0.5 ? 0.42 : 0.58));
    foilRgb *= 1.0 - loRim * 0.34;
    foilRgb *= 0.94 + 0.12 * tooth;

    fragColor = vec4(clamp(foilRgb, 0.0, 1.0) * outA, outA);
    return;
  }

  // ==================== MODE 6: crystal-facet (Voronoi Vellum Facets + Refracted Hairlines) ====================
  if (u_mode == 6) {
    if (base.a <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }
    vec2 gPos = px * 0.068 + u_seed * 0.37;
    vec2 gCell = floor(gPos);
    vec2 gFrac = fract(gPos);

    float d1 = 8.0;
    float d2 = 8.0;
    vec2 bestId = vec2(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 neighbor = vec2(float(x), float(y));
        vec2 id = gCell + neighbor;
        vec2 pt = vec2(
          hash21(id + vec2(3.1, 7.7)),
          hash21(id + vec2(17.3, 5.9))
        );
        pt = 0.18 + 0.64 * pt;
        vec2 diff = neighbor + pt - gFrac;
        float dist = dot(diff, diff);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
          bestId = id;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }

    float edgeDist = sqrt(d2) - sqrt(d1);
    float hairline = (1.0 - smoothstep(0.015, 0.075, edgeDist)) * p;
    float facetRand = hash21(bestId * 1.7 + u_seed);
    float tooth = hash21(floor(px * 1.05) + u_seed);

    // Stepped per-facet glint cycling on 3s
    float stepCycle = floor(u_time * 8.0);
    float facetPulse = smoothstep(0.76, 0.96, sin(stepCycle * 0.85 + facetRand * 6.28318));

    vec3 straight = base.rgb / max(base.a, 0.001);
    // Translucent vellum lightness planes per angular facet
    float planeShift = (facetRand - 0.5) * (u_darkInk > 0.5 ? 0.28 : 0.22) * p;
    vec3 prismTint = mix(vec3(0.72, 0.90, 0.98), vec3(0.96, 0.82, 0.90), step(0.5, fract(facetRand * 3.7)));
    vec3 facetRgb = clamp(straight + planeShift, 0.0, 1.0);
    facetRgb = mix(facetRgb, prismTint, (0.14 + 0.16 * facetRand) * p);
    facetRgb = mix(facetRgb, vec3(0.96, 0.99, 1.0), facetPulse * (u_darkInk > 0.5 ? 0.28 : 0.42) * p);

    // Refracted hairline facet border highlights
    vec3 edgeCol = u_darkInk > 0.5 ? vec3(0.94, 0.98, 1.0) : vec3(0.88, 0.96, 1.0);
    vec3 darkEdge = u_darkInk > 0.5 ? vec3(0.24, 0.36, 0.44) : vec3(0.32, 0.46, 0.58);
    vec3 rimCol = mix(edgeCol, darkEdge, u_darkInk > 0.5 ? 0.32 * step(0.52, facetRand) : 0.0);
    facetRgb = mix(facetRgb, rimCol, hairline * 0.78);
    facetRgb *= 0.94 + 0.11 * tooth;

    fragColor = vec4(clamp(facetRgb, 0.0, 1.0) * base.a, base.a);
    return;
  }

  // ==================== MODE 7: wood-block (Hand-Carved Linocut / Woodblock Print) ====================
  if (u_mode == 7) {
    vec2 wobble = vec2(
      fbm(px * 0.14 + u_seed) - 0.5,
      fbm(px * 0.14 - u_seed * 0.8 + vec2(4.2, 1.7)) - 0.5
    ) * 1.5 * p * u_dpr * texel;
    vec4 wSample = texture(u_wordTex, clamp(v_uv + wobble, 0.0, 1.0));
    if (wSample.a <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }

    float fbmWave = fbm(vec2(px.x * 0.042, px.y * 0.12) + u_seed) * 2.6;
    float knot = fbm(vec2(px.x * 0.028 + 3.1, px.y * 0.085 - 1.9) - u_seed * 0.6);
    float rings = abs(sin((px.y * 0.36 + fbmWave + knot * 0.9) * 3.14159));
    // Narrow carved wood-grain channels knocked out of the ink fill
    float groove = smoothstep(0.11, 0.34, rings);
    float fineCheck = smoothstep(0.12, 0.28, vnoise(vec2(px.x * 0.45, px.y * 0.11) + u_seed * 2.1));
    float tooth = hash21(floor(px * 1.05) + u_seed);

    float carvedMask = groove * mix(0.86, 1.0, fineCheck);
    float outA = wSample.a * mix(1.0, 0.20 + 0.80 * carvedMask, p * 0.88);
    vec3 straight = wSample.rgb / max(wSample.a, 0.001);
    // Subtle woodblock ink roller density variation
    straight *= 0.91 + 0.16 * tooth;
    float _stepKeep7 = 0.0 * u_time;
    fragColor = vec4(clamp(straight, 0.0, 1.0) * (outA + _stepKeep7), outA + _stepKeep7);
    return;
  }

  // ==================== MODE 8: chalk-dust (Dry-Medium Porous Pastel / Chalk) ====================
  if (base.a <= 0.002) {
    fragColor = vec4(0.0);
    return;
  }

  float drag = fbm(vec2(px.x * 0.14, px.y * 0.42) + u_seed);
  float pores = vnoise(px * 0.55 - u_seed * 1.3);
  float tooth = hash21(floor(px * 0.85) + u_seed);

  // Sample 4 nearby alpha taps so edges crumble slightly more aggressively than the interior
  vec2 dTap = vec2(1.2 * u_dpr) * texel;
  float aL = texture(u_wordTex, clamp(v_uv + vec2(-dTap.x, 0.0), 0.0, 1.0)).a;
  float aR = texture(u_wordTex, clamp(v_uv + vec2(dTap.x, 0.0), 0.0, 1.0)).a;
  float aU = texture(u_wordTex, clamp(v_uv + vec2(0.0, dTap.y), 0.0, 1.0)).a;
  float aD = texture(u_wordTex, clamp(v_uv + vec2(0.0, -dTap.y), 0.0, 1.0)).a;
  float minNeigh = min(min(aL, aR), min(aU, aD));
  float edgeFactor = clamp(1.0 - minNeigh, 0.0, 1.0);

  float dustField = drag * 0.46 + pores * 0.30 + tooth * 0.24;
  float threshold = mix(0.24, 0.56, edgeFactor);
  float keep = smoothstep(threshold - 0.14, threshold + 0.20, dustField);
  float outA = base.a * mix(1.0, 0.34 + 0.66 * keep, p * 0.92);

  vec3 straight = base.rgb / max(base.a, 0.001);
  // Subtle chalky pastel desaturation + dry-tooth brightness variation
  float luma = dot(straight, vec3(0.2126, 0.7152, 0.0722));
  vec3 dustyTone = u_darkInk > 0.5 ? vec3(luma * 1.05 + 0.05) : vec3(luma * 0.95 + 0.10);
  straight = mix(straight, dustyTone, 0.22 * p);
  straight *= 0.90 + 0.18 * tooth;
  float _stepKeep8 = 0.0 * u_time;
  fragColor = vec4(clamp(straight, 0.0, 1.0) * (outA + _stepKeep8), outA + _stepKeep8);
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
    console.warn("[wordMaterials] shader compile error:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createWordMaterials(): WordMaterialRenderer {
  const canvas = document.createElement("canvas");
  const wordCanvas = document.createElement("canvas");
  const wordCtx = wordCanvas.getContext("2d");

  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });

  if (!gl || !wordCtx) {
    return {
      canvas,
      isAvailable: () => false,
      beginWord: () => null,
      uploadWord: () => {},
      render: () => false,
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
      beginWord: () => null,
      uploadWord: () => {},
      render: () => false,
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
      beginWord: () => null,
      uploadWord: () => {},
      render: () => false,
      destroy: () => {},
    };
  }

  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("[wordMaterials] program link error:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return {
      canvas,
      isAvailable: () => false,
      beginWord: () => null,
      uploadWord: () => {},
      render: () => false,
      destroy: () => {},
    };
  }

  const vao = gl.createVertexArray();
  const wordTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, wordTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);

  const locWordTex = gl.getUniformLocation(program, "u_wordTex");
  const locRes = gl.getUniformLocation(program, "u_resolution");
  const locProgress = gl.getUniformLocation(program, "u_progress");
  const locTime = gl.getUniformLocation(program, "u_time");
  const locDpr = gl.getUniformLocation(program, "u_dpr");
  const locSeed = gl.getUniformLocation(program, "u_seed");
  const locMode = gl.getUniformLocation(program, "u_mode");
  const locDarkInk = gl.getUniformLocation(program, "u_darkInk");

  let curW = 0;
  let curH = 0;

  const modeIndex = (kind: WordMaterialKind): number => {
    switch (kind) {
      case "wet-drip":
        return 0;
      case "fade-ghost":
        return 1;
      case "freeze":
        return 2;
      case "soft-blur":
        return 3;
      case "echo-plate":
        return 4;
      case "metallic-foil":
        return 5;
      case "crystal-facet":
        return 6;
      case "wood-block":
        return 7;
      case "chalk-dust":
        return 8;
    }
  };

  return {
    canvas,
    isAvailable: () => true,
    beginWord(width: number, height: number, dpr: number): CanvasRenderingContext2D | null {
      const tw = Math.max(16, Math.ceil(width * dpr));
      const th = Math.max(16, Math.ceil(height * dpr));
      if (wordCanvas.width !== tw || wordCanvas.height !== th) {
        wordCanvas.width = tw;
        wordCanvas.height = th;
      }
      wordCtx.setTransform(1, 0, 0, 1, 0, 0);
      wordCtx.clearRect(0, 0, tw, th);
      wordCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return wordCtx;
    },
    uploadWord(): void {
      gl.bindTexture(gl.TEXTURE_2D, wordTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wordCanvas);
      gl.bindTexture(gl.TEXTURE_2D, null);
    },
    render(
      kind,
      steppedProgress,
      steppedTimeSec,
      width,
      height,
      dpr,
      seedX,
      seedY,
      isDarkInk
    ): boolean {
      const tw = Math.max(16, Math.ceil(width * dpr));
      const th = Math.max(16, Math.ceil(height * dpr));
      if (tw !== curW || th !== curH) {
        curW = tw;
        curH = th;
        canvas.width = tw;
        canvas.height = th;
        gl.viewport(0, 0, tw, th);
      }

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, wordTex);
      gl.uniform1i(locWordTex, 0);

      gl.uniform2f(locRes, tw, th);
      gl.uniform1f(locProgress, Math.max(0, Math.min(1, steppedProgress)));
      gl.uniform1f(locTime, steppedTimeSec);
      gl.uniform1f(locDpr, dpr);
      gl.uniform2f(locSeed, seedX, seedY);
      gl.uniform1i(locMode, modeIndex(kind));
      gl.uniform1f(locDarkInk, isDarkInk ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      return true;
    },
    destroy(): void {
      if (wordTex) gl.deleteTexture(wordTex);
      if (vao) gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
