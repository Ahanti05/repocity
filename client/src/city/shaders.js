// The look of the city. Everything here runs on the graphics card.
import { Color } from 'three';

export const KIND_COLORS = {
  code: '#4cc3ff', page: '#a78bff', docs: '#f3e6bd', data: '#4fe0a0', test: '#ff86b0', media: '#6f86ff', other: '#9db0c9',
};
export const FOG = '#151b3a';

const FOG_GLSL = `
  uniform vec3 uFog; uniform float uMist;
  vec3 fogged(vec3 c, float dist) { return mix(uFog, c, exp(-pow(dist * (0.0030 + uMist), 2.0))); }
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`;

function vec(hex) {
  const c = new Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

export const BUILDING_VERT = `
  attribute vec4 aPlot; attribute vec3 aTint; attribute vec3 aMeta; attribute vec3 aLive; attribute float aShow;
  uniform float uPick;
  varying vec2 vWall; varying vec3 vTint; varying vec3 vN; varying vec3 vLive; varying vec2 vTop, vSizeXZ; varying float vSeed, vDist, vPick, vH, vShow, vId;
  void main() {
    float h = max(aLive.x, 0.0);
    vec3 p = vec3(position.x * aPlot.z + aPlot.x, position.y * h + aMeta.x, position.z * aPlot.w + aPlot.y);
    if (h < 0.03) p = vec3(0.0, -50.0, 0.0);
    vWall = vec2(abs(normal.x) > 0.5 ? (position.z + 0.5) * aPlot.w : (position.x + 0.5) * aPlot.z, position.y * h);
    vTop = position.xz * aPlot.zw; vSizeXZ = aPlot.zw;
    vTint = aTint; vN = normal; vLive = aLive; vSeed = aMeta.y; vH = h;
    vShow = aShow; vPick = step(abs(aMeta.z - uPick), 0.5); vId = aMeta.z;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

export const BUILDING_FRAG = `
  uniform float uTime, uHover;
  varying vec2 vWall; varying vec3 vTint; varying vec3 vN; varying vec3 vLive; varying vec2 vTop, vSizeXZ; varying float vSeed, vDist, vPick, vH, vShow, vId;
  ${FOG_GLSL}
  void main() {
    vec3 hot = vec3(1.0, 0.30, 0.05);
    float heat = vLive.y;
    vec3 col;
    if (vN.y > 0.5) {
      float edge = 1.0 - smoothstep(0.0, 0.2, min(0.5 * vSizeXZ.x - abs(vTop.x), 0.5 * vSizeXZ.y - abs(vTop.y)));
      col = vec3(0.012, 0.02, 0.045) + vTint * 0.05 + mix(vTint * 0.7, hot * 2.6, heat) * edge * (0.45 + heat);
      col += hot * heat * 0.25;
    } else {
      float side = 0.55 + 0.45 * abs(vN.x);
      col = (vec3(0.010, 0.018, 0.042) + vTint * 0.035) * side;
      vec2 g = vec2(vWall.x / 0.62, vWall.y / 0.95);
      vec2 cell = floor(g), f = fract(g);
      float r = hash(cell + vSeed * 91.7);
      float shift = hash(cell + floor(uTime * 0.12 + r * 9.0) + vSeed);
      float lit = step(0.60 - heat * 0.28, mix(r, shift, 0.35));
      float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.78);
      // Far away, windows are smaller than a pixel. Use their average so they do not shimmer.
      float blur = smoothstep(0.35, 1.1, max(fwidth(g.x), fwidth(g.y)));
      float w = mix(win * lit, 0.13 + heat * 0.09, blur);
      vec3 lamp = mix(vTint, vec3(1.0, 0.78, 0.48), 0.25 + 0.4 * r);
      col += mix(lamp, hot * 1.5, heat * 0.65) * w * (0.75 + 0.8 * r) * side;
      col += hot * heat * heat * (0.12 + 0.55 * exp(-(vH - vWall.y) * 0.35) + 0.3 * exp(-vWall.y * 0.5));
    }
    col += (vTint * 0.8 + 0.12) * vLive.z * vLive.z * 0.38;
    col += (vTint * 0.35 + 0.1) * step(abs(vId - uHover), 0.5);
    col = mix(vec3(0.008, 0.013, 0.028), col, 0.06 + 0.94 * vShow);
    col += vec3(0.7, 1.0, 0.95) * vPick * (0.35 + 0.2 * sin(uTime * 5.0));
    gl_FragColor = vec4(fogged(col, vDist), 1.0);
  
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const BEAM_VERT = `
  attribute vec4 aPlot; attribute vec3 aTint; attribute vec3 aMeta; attribute vec3 aLive;
  varying float vA; varying vec3 vTint;
  void main() {
    float s = aLive.z;
    vec3 p = vec3(position.x * min(aPlot.z, 1.1) * 0.6 + aPlot.x, aMeta.x + aLive.x + position.y * 38.0 * s, position.z * min(aPlot.w, 1.1) * 0.6 + aPlot.y);
    if (s < 0.02) p = vec3(0.0, -50.0, 0.0);
    vA = (1.0 - position.y) * s; vTint = aTint;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;
export const BEAM_FRAG = `varying float vA; varying vec3 vTint;
  void main() { gl_FragColor = vec4(vTint * vA * vA * 0.32, 1.0); 
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const PLATE_VERT = `
  attribute vec4 aRect; attribute float aDepth;
  varying vec2 vIn, vSizeXZ; varying float vDepth, vDist, vUp;
  void main() {
    vec3 p = vec3(position.x * aRect.z + aRect.x, position.y * 0.25 * (aDepth + 1.0), position.z * aRect.w + aRect.y);
    vIn = position.xz * aRect.zw; vSizeXZ = aRect.zw; vDepth = aDepth; vUp = normal.y;
    vec4 mv = modelViewMatrix * vec4(p, 1.0); vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
export const PLATE_FRAG = `
  varying vec2 vIn, vSizeXZ; varying float vDepth, vDist, vUp;
  ${FOG_GLSL}
  void main() {
    float d = min(0.5 * vSizeXZ.x - abs(vIn.x), 0.5 * vSizeXZ.y - abs(vIn.y));
    float line = vUp > 0.5 ? 1.0 - smoothstep(0.05, 0.05 + max(0.12, fwidth(d)), d) : 0.6;
    vec3 col = vec3(0.012, 0.021, 0.045) * (1.0 + vDepth * 0.35) + vec3(0.05, 0.42, 0.40) * line * (0.75 / (1.0 + vDepth));
    gl_FragColor = vec4(fogged(col, vDist), 1.0);
  
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const GROUND_FRAG = `
  uniform float uTime; varying vec3 vP; varying float vDist;
  ${FOG_GLSL}
  void main() {
    vec2 g = abs(fract(vP.xz / 12.0) - 0.5) * 12.0;
    float d = 6.0 - max(g.x, g.y);
    float line = 1.0 - smoothstep(0.0, max(0.12, fwidth(vP.x) + fwidth(vP.z)), d);
    float r = length(vP.xz);
    float wave = exp(-pow((r - mod(uTime * 32.0, 420.0)) * 0.09, 2.0));
    vec3 col = vec3(0.006, 0.011, 0.026) + vec3(0.02, 0.10, 0.13) * line * (0.35 + 2.2 * wave) + vec3(0.09, 0.035, 0.012) * exp(-r * 0.012);
    gl_FragColor = vec4(fogged(col, vDist), 1.0);
  
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export const SKY_FRAG = `
  uniform float uTime, uDawn, uFlash; varying vec3 vP;
  ${FOG_GLSL}
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  void main() {
    vec3 d = normalize(vP);
    float up = d.y, ang = atan(d.z, d.x);
    vec3 col = mix(${vec('#16254d')}, ${vec('#03060f')}, smoothstep(0.0, 0.55, up));
    col += vec3(0.30, 0.115, 0.035) * exp(-max(up, 0.0) * 11.0);
    vec2 s = vec2(ang * 95.0, up * 130.0), c = floor(s);
    float star = hash(c);
    float dotp = smoothstep(0.32, 0.0, length(fract(s) - 0.5));
    col += vec3(0.75, 0.88, 1.0) * dotp * step(0.975, star) * (0.55 + 0.45 * sin(uTime * (1.0 + star * 3.0) + star * 600.0)) * smoothstep(0.05, 0.3, up);
    // Curtains of light that drift slowly.
    float band = noise(vec2(d.x * 3.2 + uTime * 0.035, d.z * 3.2)) + 0.5 * noise(vec2(d.x * 8.0 - uTime * 0.06, d.z * 8.0));
    float ray = 0.6 + 0.4 * noise(vec2(ang * 34.0 + uTime * 0.25, 1.0));
    col += mix(vec3(0.02, 0.34, 0.27), vec3(0.10, 0.10, 0.42), smoothstep(0.2, 0.6, up)) * smoothstep(0.78, 1.15, band) * ray * smoothstep(0.06, 0.25, up) * smoothstep(0.9, 0.4, up) * 0.62;
    vec3 dawn = mix(vec3(0.62, 0.27, 0.16), vec3(0.10, 0.14, 0.34), smoothstep(0.0, 0.42, up));
    col = mix(col, dawn, uDawn * 0.85) + vec3(0.32, 0.38, 0.6) * uFlash;
    vec3 m = normalize(vec3(-0.62, 0.36, -0.70));
    float md = dot(d, m);
    float disc = smoothstep(0.99885, 0.99905, md);
    col = mix(col, vec3(1.0, 0.93, 0.80) * (0.75 + 0.35 * noise(d.xy * 60.0)), disc) + vec3(0.30, 0.26, 0.2) * pow(max(md, 0.0), 260.0) * 0.6;
    // Two rows of far-away towers.
    for (int k = 0; k < 2; k++) {
      float n = k == 0 ? 74.0 : 46.0;
      float a = (ang + 3.1416) / 6.2832 * n * 3.0;
      float top = 0.012 + (k == 0 ? 0.075 : 0.05) * pow(hash(vec2(floor(a), float(k) + 3.0)), 1.8);
      if (up < top) {
        vec2 q = vec2(a * 7.0, up * 420.0);
        float w = step(0.72, hash(floor(q))) * step(0.35, fract(q.x)) * step(0.4, fract(q.y)) * smoothstep(-0.005, 0.02, up);
        col = (k == 0 ? ${vec('#111b38')} : ${vec('#0b1228')}) + vec3(0.85, 0.55, 0.26) * w * 0.4;
      }
    }
    gl_FragColor = vec4(mix(col, uFog, smoothstep(0.012, -0.02, up)), 1.0);
  
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
export const WORLD_VERT = `varying vec3 vP; varying float vDist;
  void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv; }`;
export const SKY_VERT = `varying vec3 vP;
  void main() { vP = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }`;

// Cars drive around the edge of each district. The position is worked out on the graphics card.
export const CAR_VERT = `
  attribute vec4 aRect; attribute vec3 aCar; uniform float uTime, uSize; varying vec3 vC;
  void main() {
    float L = 2.0 * (aRect.z + aRect.w), dir = sign(aCar.y);
    float s = mod(aCar.x * L + uTime * aCar.y - dir * aCar.z * 0.55, L);
    vec2 p;
    if (s < aRect.z) p = vec2(s, 0.0);
    else if (s < aRect.z + aRect.w) p = vec2(aRect.z, s - aRect.z);
    else if (s < 2.0 * aRect.z + aRect.w) p = vec2(2.0 * aRect.z + aRect.w - s, aRect.w);
    else p = vec2(0.0, L - s);
    float fade = 1.0 - aCar.z / 7.0;
    vC = (dir > 0.0 ? vec3(1.0, 0.86, 0.6) : vec3(1.0, 0.10, 0.06)) * fade * fade * 1.7;
    vec4 mv = modelViewMatrix * vec4(p.x + aRect.x, 0.45, p.y + aRect.y, 1.0);
    gl_PointSize = clamp(uSize * 0.62 / -mv.z, 1.0, 9.0) * (0.6 + 0.4 * fade);
    gl_Position = projectionMatrix * mv;
  }`;
export const CAR_FRAG = `varying vec3 vC; void main() { float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vC * a, 1.0); 
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;


export const LAMP_VERT = `varying float vY; void main() { vY = position.y / 170.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const LAMP_FRAG = `varying float vY; void main() { gl_FragColor = vec4(vec3(0.35, 0.6, 0.75) * pow(1.0 - vY, 1.6) * 0.075, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Light travels from the file that imports to the file it uses.
export const LINK_VERT = `
  attribute vec3 aLink; uniform float uPick; varying float vT, vOn, vSeed;
  void main() {
    vT = aLink.z; vSeed = fract(aLink.x * 0.618);
    float mine = max(step(abs(aLink.x - uPick), 0.5), step(abs(aLink.y - uPick), 0.5));
    vOn = uPick < -0.5 ? 0.32 : mine;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
export const LINK_FRAG = `
  uniform float uTime; varying float vT, vOn, vSeed;
  void main() {
    if (vOn < 0.01) discard;
    float pulse = exp(-pow((fract(vT - uTime * 0.35 + vSeed) - 0.5) * 9.0, 2.0));
    gl_FragColor = vec4(mix(vec3(0.05, 0.55, 0.50), vec3(1.0, 0.45, 0.12), vT) * (0.35 + 1.8 * pulse) * vOn, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Rain and snow live in a box that moves with the camera. Drops that leave one side come back on the other.
export const WEATHER_VERT = `
  attribute vec3 aDrop; uniform float uTime, uSnow, uSize; uniform vec3 uCam; varying float vA;
  void main() {
    vec3 area = vec3(150.0, 90.0, 150.0);
    vec3 q = aDrop * area;
    q.y -= uTime * mix(95.0, 9.0, uSnow) * (0.75 + 0.5 * fract(aDrop.x * 57.0));
    q.x += uSnow * sin(uTime * 0.8 + aDrop.z * 40.0) * 2.5 - (1.0 - uSnow) * uTime * 8.0;
    vec3 w = uCam + mod(q - uCam, area) - area * 0.5;
    w.y += position.y * 2.6 * (1.0 - uSnow);
    vA = step(0.0, w.y) * (0.35 + 0.65 * position.y);
    vec4 mv = viewMatrix * vec4(w, 1.0);
    gl_PointSize = clamp(uSize * 0.32 / -mv.z, 1.0, 9.0);
    gl_Position = projectionMatrix * mv;
  }`;
export const WEATHER_FRAG = `
  uniform float uSnow; varying float vA;
  void main() {
    float round = uSnow > 0.5 ? smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) : 1.0;
    gl_FragColor = vec4(mix(vec3(0.22, 0.32, 0.45) * 0.55, vec3(0.75, 0.82, 0.95), uSnow) * vA * round, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
