/*
 * Shared Core — Art styles
 * What it does: Lists the eight art styles and holds the graphics-card program that paints them.
 * Branch: main
 * Connects to: ./art-engine.js, ../workshop/studio.js, ../explore/learn-stage.js
 */

// `code` is the number the graphics-card program below uses to pick a style.
export const ART_STYLES = [
  { id: 'natural', code: 0, name: 'Realistic', note: 'Soft light, real shadows and glow' },
  { id: 'cartoon', code: 1, name: 'Cartoon', note: 'Flat colours, ink lines and comic dots' },
  { id: 'retro', code: 2, name: 'Retro TV', note: 'Old television lines and colour bleed' },
  { id: 'pixel', code: 3, name: 'Pixel art', note: 'Big square pixels and few colours' },
  { id: 'painting', code: 4, name: 'Oil painting', note: 'Brush strokes on canvas' },
  { id: 'sketch', code: 5, name: 'Pencil sketch', note: 'Pencil lines on paper' },
  { id: 'neon', code: 6, name: 'Neon', note: 'Glowing edges in the dark' },
  { id: 'dream', code: 7, name: 'Dream', note: 'Flowing shapes and rainbow light, like AI art' },
];

export function artStyle(id) {
  return ART_STYLES.find((style) => style.id === id) || ART_STYLES[0];
}

// Picture settings the Studio can change. Each entry: lowest, highest, starting value.
export const PICTURE_SETTINGS = {
  brightness: [-1, 1, 0],
  contrast: [0, 2, 1],
  saturation: [0, 2, 1],
  warmth: [-1, 1, 0],
  blur: [0, 1, 0],
  vignette: [0, 1, 0],
};

// How a scene can be shown to explain colour blindness.
export const COLOUR_VISION = { full: 0, protan: 1, deutan: 2, tritan: 3 };

export const PAINT_VERTEX = `
out vec2 place;
void main() {
  place = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const PAINT_FRAGMENT = `
precision highp float;
precision highp int;
uniform sampler2D picture;
uniform bool simplifiedGlow;
uniform vec2 size;
uniform float time;
uniform float strength;
uniform float pixelRows;
uniform int style;
uniform bool fromLight;
uniform bool flipped;
uniform float brightness;
uniform float contrast;
uniform float saturation;
uniform float warmth;
uniform float blur;
uniform float vignette;
uniform float haze;
uniform int vision;
uniform vec3 keyColour;
uniform float keyReach;
in vec2 place;
out vec4 painted;

float grey(vec3 colour) { return dot(colour, vec3(0.299, 0.587, 0.114)); }
float random(vec2 spot) { return fract(sin(dot(spot, vec2(12.9898, 78.233))) * 43758.5453); }
float softNoise(vec2 spot) {
  vec2 cell = floor(spot);
  vec2 inside = fract(spot);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(random(cell), random(cell + vec2(1, 0)), inside.x),
             mix(random(cell + vec2(0, 1)), random(cell + vec2(1, 1)), inside.x), inside.y);
}
float cloudNoise(vec2 spot) {
  float total = 0.0;
  float weight = 0.5;
  for (int i = 0; i < 4; i++) {
    total += weight * softNoise(spot);
    spot = spot * 2.03 + 17.0;
    weight *= 0.5;
  }
  return total;
}
vec3 rainbow(float amount) { return 0.5 + 0.5 * cos(6.28318 * (amount + vec3(0.0, 0.33, 0.67))); }

// Turns bright 3D light into colours a screen can show (the ACES film curve).
vec3 filmLight(vec3 light) {
  light *= 0.86;
  return clamp((light * (2.51 * light + 0.03)) / (light * (2.43 * light + 0.59) + 0.14), 0.0, 1.0);
}

vec4 rawAt(vec2 spot, float level) {
  spot = clamp(spot, vec2(0.0), vec2(1.0));
  if (flipped) spot.y = 1.0 - spot.y;
  return textureLod(picture, spot, level);
}

// The colour at a spot, after the light curve and the picture settings.
vec3 colourAt(vec2 spot, float level) {
  vec4 raw = rawAt(spot, level + blur * 5.0 + haze * 6.0);
  vec3 colour = raw.rgb;
  if (fromLight) colour = pow(filmLight(colour), vec3(0.4545));
  colour += brightness * 0.5;
  colour = (colour - 0.5) * contrast + 0.5;
  colour = mix(vec3(grey(colour)), colour, saturation);
  colour += vec3(0.16, 0.03, -0.16) * warmth;
  return clamp(colour, 0.0, 1.0);
}
vec3 colourAt(vec2 spot) { return colourAt(spot, 0.0); }

// How sharply brightness changes here. High on outlines.
float edgeAt(vec2 spot, vec2 reach) {
  float topLeft = grey(colourAt(spot + reach * vec2(-1, 1)));
  float top = grey(colourAt(spot + reach * vec2(0, 1)));
  float topRight = grey(colourAt(spot + reach * vec2(1, 1)));
  float left = grey(colourAt(spot + reach * vec2(-1, 0)));
  float right = grey(colourAt(spot + reach * vec2(1, 0)));
  float lowLeft = grey(colourAt(spot + reach * vec2(-1, -1)));
  float low = grey(colourAt(spot + reach * vec2(0, -1)));
  float lowRight = grey(colourAt(spot + reach * vec2(1, -1)));
  float across = topRight + 2.0 * right + lowRight - topLeft - 2.0 * left - lowLeft;
  float along = topLeft + 2.0 * top + topRight - lowLeft - 2.0 * low - lowRight;
  return length(vec2(across, along));
}

// Collects bright spots from a round area, so light spreads as a soft circle.
vec3 glowAt(vec2 spot) {
  vec3 glow = vec3(0.0);
  float reach = size.y * 0.075;
  // A moving background needs fewer samples. Keep the same total brightness.
  int samples = simplifiedGlow ? 6 : 20;
  for (int i = 0; i < samples; i++) {
    float part = (float(i) + 0.5) / float(samples);
    // 2.4 radians per step spreads the samples like sunflower seeds.
    float turn = float(i) * 2.4;
    vec2 away = vec2(cos(turn), sin(turn)) * sqrt(part) * reach / size;
    glow += max(colourAt(spot + away, 2.5 + part * 2.0) - 0.6, 0.0) * (1.0 - part);
  }
  return glow * (3.4 / float(samples));
}

// Smooths each spot into the calmest of its four neighbour blocks. This makes brush strokes.
vec3 brushAt(vec2 spot, float reach) {
  vec2 stroke = reach / size;
  vec3 best = vec3(0.0);
  float calmest = 1000.0;
  for (int block = 0; block < 4; block++) {
    vec2 side = vec2(block == 0 || block == 3 ? -1.0 : 1.0, block < 2 ? -1.0 : 1.0);
    vec3 total = vec3(0.0);
    vec3 squares = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      for (int j = 0; j < 4; j++) {
        vec3 colour = colourAt(spot + side * vec2(float(i), float(j)) * stroke);
        total += colour;
        squares += colour * colour;
      }
    }
    total /= 16.0;
    vec3 spread = abs(squares / 16.0 - total * total);
    float busy = spread.r + spread.g + spread.b;
    if (busy < calmest) { calmest = busy; best = total; }
  }
  return best;
}

vec3 paintNatural(vec2 spot) {
  vec3 colour = colourAt(spot);
  if (fromLight) colour = 1.0 - (1.0 - colour) * (1.0 - glowAt(spot));
  return colour;
}

vec3 paintCartoon(vec2 spot) {
  vec2 reach = vec2(max(1.0, size.y / 620.0)) / size;
  vec3 colour = colourAt(spot, 0.6);
  float light = grey(colour);
  float step1 = floor(light * 4.0 + 0.5) / 4.0;
  vec3 flatColour = colour * (step1 + 0.12) / max(light, 0.06);
  flatColour = clamp(mix(vec3(grey(flatColour)), flatColour, 1.4), 0.0, 1.0);
  vec2 dotCell = mat2(0.8, -0.6, 0.6, 0.8) * spot * size / max(5.0, size.y / 110.0);
  float dots = smoothstep(0.32, 0.26, length(fract(dotCell) - 0.5));
  flatColour *= 1.0 - dots * 0.16 * smoothstep(0.55, 0.2, light);
  float ink = smoothstep(0.28, 0.62, edgeAt(spot, reach));
  return mix(flatColour, vec3(0.07, 0.05, 0.13), ink);
}

vec3 paintRetro(vec2 spot) {
  vec2 middle = spot - 0.5;
  spot += middle * dot(middle, middle) * 0.12;
  if (spot.x < 0.0 || spot.y < 0.0 || spot.x > 1.0 || spot.y > 1.0) return vec3(0.02);
  float rows = 300.0;
  vec2 cell = vec2(rows * size.x / size.y, rows);
  vec2 snapped = (floor(spot * cell) + 0.5) / cell;
  float wobble = (softNoise(vec2(time * 6.0, spot.y * 18.0)) - 0.5) * 0.0016;
  vec3 colour = vec3(colourAt(snapped + vec2(0.0032 + wobble, 0)).r, colourAt(snapped).g, colourAt(snapped - vec2(0.0032 - wobble, 0)).b);
  colour += glowAt(spot) * 0.7;
  colour = floor(colour * 10.0 + 0.5) / 10.0;
  colour *= 0.86 + 0.2 * sin(spot.y * rows * 6.28318);
  float stripe = mod(gl_FragCoord.x, 3.0);
  colour *= 0.9 + 0.2 * vec3(step(stripe, 1.0), step(1.0, stripe) * step(stripe, 2.0), step(2.0, stripe));
  colour += (random(spot + fract(time)) - 0.5) * 0.045;
  return colour * vec3(1.1, 1.04, 0.98) * (1.0 - dot(middle, middle) * 0.9);
}

vec3 paintPixel(vec2 spot) {
  float rows = min(pixelRows, size.y);
  vec2 cell = vec2(floor(rows * size.x / size.y), rows);
  vec2 block = floor(spot * cell);
  vec3 colour = colourAt((block + 0.5) / cell, 1.0);
  colour = clamp(mix(vec3(grey(colour)), colour, 1.35), 0.0, 1.0);
  // A 4 by 4 pattern of thresholds mixes two colours like old consoles did.
  int column = int(mod(block.x, 4.0));
  int row = int(mod(block.y, 4.0));
  int pattern[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  float threshold = (float(pattern[row * 4 + column]) + 0.5) / 16.0 - 0.5;
  colour = floor(colour * 6.0 + 0.5 + threshold * 0.62) / 6.0;
  vec2 inside = fract(spot * cell);
  float gap = step(0.07, inside.x) * step(0.07, inside.y);
  return colour * mix(0.93, 1.0, gap);
}

vec3 paintOil(vec2 spot) {
  float flow = cloudNoise(spot * 7.0) * 6.28318;
  vec2 bend = vec2(cos(flow), sin(flow)) * 0.0022;
  vec3 colour = brushAt(spot + bend, max(1.4, size.y / 380.0));
  colour = clamp(mix(vec3(grey(colour)), colour, 1.28), 0.0, 1.0);
  float stroke = softNoise(vec2(dot(spot, vec2(cos(flow), sin(flow))) * 60.0, dot(spot, vec2(-sin(flow), cos(flow))) * 420.0));
  float weave = softNoise(spot * size * 0.5);
  return colour * (0.9 + stroke * 0.16) + (weave - 0.5) * 0.05;
}

vec3 paintSketch(vec2 spot) {
  vec2 reach = vec2(max(1.0, size.y / 560.0)) / size;
  spot += (vec2(softNoise(spot * 34.0), softNoise(spot * 34.0 + 9.0)) - 0.5) * 0.003;
  vec3 colour = colourAt(spot, 0.8);
  float light = grey(colour);
  vec2 dotPlace = spot * size / max(1.0, size.y / 640.0);
  float shade = 1.0;
  float hatchOne = smoothstep(0.2, 0.75, abs(sin((dotPlace.x + dotPlace.y) * 0.62)));
  float hatchTwo = smoothstep(0.2, 0.75, abs(sin((dotPlace.x - dotPlace.y) * 0.62)));
  float hatchThree = smoothstep(0.2, 0.75, abs(sin(dotPlace.y * 0.8)));
  shade -= (1.0 - hatchOne) * 0.4 * smoothstep(0.72, 0.42, light);
  shade -= (1.0 - hatchTwo) * 0.36 * smoothstep(0.46, 0.22, light);
  shade -= (1.0 - hatchThree) * 0.3 * smoothstep(0.26, 0.08, light);
  shade -= smoothstep(0.12, 0.5, edgeAt(spot, reach)) * 0.85;
  vec3 paper = vec3(0.97, 0.95, 0.9) - (cloudNoise(spot * size * 0.4) - 0.5) * 0.07;
  return paper * mix(vec3(0.17, 0.16, 0.24), vec3(1.0), clamp(shade, 0.0, 1.0)) * mix(vec3(1.0), colour * 0.8 + 0.42, 0.42);
}

vec3 paintNeon(vec2 spot) {
  vec2 reach = vec2(max(1.0, size.y / 560.0)) / size;
  vec3 colour = colourAt(spot, 1.0);
  float line = smoothstep(0.14, 0.62, edgeAt(spot, reach));
  float halo = edgeAt(spot, reach * 4.0) * 0.32;
  vec3 tint = mix(vec3(0.1, 0.9, 1.0), vec3(1.0, 0.18, 0.78), smoothstep(0.1, 0.9, spot.y + (colour.r - colour.b) * 0.6));
  tint = mix(tint, normalize(colour + 0.08) * 1.35, 0.5);
  vec3 base = colour * colour * 0.42 * vec3(0.55, 0.45, 1.0);
  return base + tint * (line * 1.25 + halo) + glowAt(spot) * tint;
}

vec3 paintDream(vec2 spot) {
  vec2 slow = vec2(time * 0.05, -time * 0.04);
  vec2 drift = vec2(cloudNoise(spot * 3.2 + slow), cloudNoise(spot * 3.2 - slow + 5.0)) - 0.5;
  vec2 deeper = vec2(cloudNoise(spot * 6.0 + drift * 4.0 + slow), cloudNoise(spot * 6.0 - drift * 4.0)) - 0.5;
  vec3 colour = brushAt(spot + drift * 0.028 + deeper * 0.016, max(1.2, size.y / 460.0));
  float light = grey(colour);
  vec3 sheen = rainbow(light * 0.8 + drift.x * 1.6 + time * 0.015);
  colour = mix(colour, colour * (0.45 + sheen * 1.05), 0.6);
  colour += colourAt(spot + drift * 0.05, 5.0) * 0.24;
  float sparkle = smoothstep(0.992, 1.0, random(floor(spot * size / 3.0)) * (0.99 + 0.01 * sin(time * 2.0 + spot.x * 90.0)));
  return colour + sparkle * light * 0.6;
}

// Shows roughly what people with each kind of colour blindness see.
vec3 seenAs(vec3 colour) {
  if (vision == 1) return mat3(0.152, 0.115, -0.004, 1.053, 0.786, -0.048, -0.205, 0.099, 1.052) * colour;
  if (vision == 2) return mat3(0.367, 0.280, -0.012, 0.861, 0.673, 0.043, -0.228, 0.047, 0.969) * colour;
  if (vision == 3) return mat3(1.256, -0.078, 0.005, -0.077, 0.931, 0.691, -0.179, 0.148, 0.304) * colour;
  return colour;
}

void main() {
  vec4 raw = rawAt(place, 0.0);
  float solid = raw.a;
  if (keyReach > 0.0) {
    // Compare colour only, not brightness, so shadows on a green screen vanish too.
    vec3 here = raw.rgb - grey(raw.rgb);
    vec3 key = keyColour - grey(keyColour);
    solid *= smoothstep(keyReach * 0.5, keyReach * 0.5 + 0.12, distance(here, key));
  }
  vec3 plain = fromLight ? paintNatural(place) : colourAt(place);
  vec3 colour = plain;
  if (style == 1) colour = paintCartoon(place);
  else if (style == 2) colour = paintRetro(place);
  else if (style == 3) colour = paintPixel(place);
  else if (style == 4) colour = paintOil(place);
  else if (style == 5) colour = paintSketch(place);
  else if (style == 6) colour = paintNeon(place);
  else if (style == 7) colour = paintDream(place);
  colour = mix(plain, colour, strength);
  colour = seenAs(clamp(colour, 0.0, 1.0));
  vec2 middle = place - 0.5;
  colour *= 1.0 - vignette * smoothstep(0.12, 0.62, dot(middle, middle) * 1.6);
  painted = vec4(clamp(colour, 0.0, 1.0) * solid, solid);
}`;
