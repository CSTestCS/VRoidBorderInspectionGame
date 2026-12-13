// Semi-realistic replacement materials for VRoid characters plus the custom
// shader layers used by the game (skin fx, underwear, conditions, contamination,
// UV-light fluorescence).
import * as THREE from 'three';
import { scaledFabricTextures } from './fabricTextures.js';

// Uniforms shared by every patched material (UV flashlight state etc).
export const GLOBAL_UNIFORMS = {
  hvUvOn: { value: 0 },
  hvUvPos: { value: new THREE.Vector3() },
  hvUvDir: { value: new THREE.Vector3(0, 0, -1) },
  hvUvCos: { value: Math.cos(0.32) },
  hvUvFall: { value: 0.25 }, // distance falloff (pen lights fade fast)
  hvUvGain: { value: 1 },
  hvUvFlood: { value: 0 }, // UV light switch: the whole box below glows
  hvFloodMin: { value: new THREE.Vector3(-6, -1, 9) },
  hvFloodMax: { value: new THREE.Vector3(6, 4, 21) },
  hvScanOn: { value: 0 }, hvScanPos: { value: new THREE.Vector3() }, hvScanDir: { value: new THREE.Vector3(0, 0, -1) }, hvScanCos: { value: Math.cos(0.42) },
  hvXrOn: { value: 0 }, hvXrPos: { value: new THREE.Vector3() }, hvXrDir: { value: new THREE.Vector3(0, 0, -1) }, hvXrCos: { value: Math.cos(0.075) },
  hvTime: { value: 0 },
  hvBlushGain: { value: 1 }, // player setting: how strongly visitors blush
};

const blankTex = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  t.needsUpdate = true;
  return t;
})();
export const BLANK_TEXTURE = blankTex;

const NOISE_GLSL = /* glsl */ `
float hvHash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float hvNoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hvHash(i),hvHash(i+vec2(1,0)),f.x), mix(hvHash(i+vec2(0,1)),hvHash(i+vec2(1,1)),f.x), f.y); }
`;

function addGlowUniforms(u) {
  Object.assign(u, GLOBAL_UNIFORMS);
  u.hvGlowColor = u.hvGlowColor || { value: new THREE.Color(0.35, 1.0, 0.45) };
}

// kind: 'skin' | 'hair' | 'cloth' | 'card' | 'plain'
export function patchMaterial(material, kind, uniforms) {
  const u = uniforms;
  addGlowUniforms(u);
  material.userData.hv = u;
  material.userData.hvKind = kind;
  // per-character values: irradiated (scanner glow), shower line (wet above), bath level (wet below)
  if (['skin', 'cloth', 'hair'].includes(kind)) { u.hvRad = u.hvRad || { value: 0 }; u.hvWashLine = u.hvWashLine || { value: 100 }; u.hvBathLevel = u.hvBathLevel || { value: -100 }; }
  if (kind === 'cloth') {
    const fab = material.userData.fab || {};
    u.hvFabGloss = u.hvFabGloss || { value: fab.gloss || 0 }; u.hvFabFres = u.hvFabFres || { value: fab.fres || 0 }; u.hvFabGlow = u.hvFabGlow || { value: fab.glow || 0 };
    u.hvFabMilk = u.hvFabMilk || { value: fab.milk || 0 }; u.hvFabFire = u.hvFabFire || { value: fab.fire || 0 };
    u.hvCut = u.hvCut || { value: blankTex };
  }
  material.customProgramCacheKey = () => 'hv2-' + kind + (u.hvUw ? '-uw' : '') + (u.hvSkinLayer ? '-sl' : '');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHvWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');

    let decl = `
varying vec3 vHvWorld;
uniform float hvUvOn; uniform vec3 hvUvPos; uniform vec3 hvUvDir; uniform float hvUvCos; uniform float hvTime;
uniform vec3 hvGlowColor;
uniform float hvUvFall; uniform float hvUvGain; uniform float hvUvFlood; uniform vec3 hvFloodMin; uniform vec3 hvFloodMax;
uniform float hvScanOn; uniform vec3 hvScanPos; uniform vec3 hvScanDir; uniform float hvScanCos;
uniform float hvXrOn; uniform vec3 hvXrPos; uniform vec3 hvXrDir; uniform float hvXrCos;
${NOISE_GLSL}
float hvUvSpot(){
  vec3 d = vHvWorld - hvUvPos; float dist = length(d);
  float c = dot(d / max(dist, 1e-4), hvUvDir);
  float spot = hvUvOn * hvUvGain * smoothstep(hvUvCos, hvUvCos + 0.04, c) / (1.0 + dist * dist * hvUvFall);
  vec3 inB = step(hvFloodMin, vHvWorld) * step(vHvWorld, hvFloodMax);
  return max(spot, hvUvFlood * inB.x * inB.y * inB.z * 0.85);
}
float hvConeIn(vec3 p, vec3 dir, float cosA){ vec3 v = vHvWorld - p; return smoothstep(cosA, cosA + 0.01, dot(normalize(v), dir)); }
`;
    if (['skin', 'cloth', 'hair'].includes(kind)) decl += 'uniform float hvRad; uniform float hvWashLine; uniform float hvBathLevel;';
    // X-ray beam: clothes and hair inside it are skipped (screen-door so the edge isn't hard)
    const xrayCut = `if (hvXrOn > 0.5 && hvConeIn(hvXrPos, hvXrDir, hvXrCos) > 0.5 && hvHash(gl_FragCoord.xy) < 0.93) discard;`;
    const radGlow = `totalEmissiveRadiance += vec3(0.62, 0.95, 0.12) * hvRad * hvScanOn * hvConeIn(hvScanPos, hvScanDir, hvScanCos) * 2.4;`;
    let colorCode = '';
    let roughCode = '';
    let emissiveCode = '';
    let lightCode = '';
    let endCode = '';

    if (kind === 'skin') {
      decl += `
uniform sampler2D hvFx; uniform sampler2D hvCond; uniform sampler2D hvGlow;
uniform float hvFxOn; uniform float hvCondOn; uniform vec3 hvMakeup; uniform float hvWetAll;
uniform sampler2D hvDamp; uniform float hvSweat; uniform float hvSoil; uniform float hvBlush; uniform float hvBlushGain; uniform float hvTear; uniform float hvTearWet;
${u.hvUw ? 'uniform sampler2D hvUw; uniform float hvUwOn;' : ''}
${u.hvSkinLayer ? 'uniform sampler2D hvSkinLayer;' : ''}
`;
      colorCode = `
  vec2 hvUv = vMapUv;
  float hvTexL = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  ${u.hvSkinLayer ? `
  // detail layer between the skin and the underwear, tinted to the skin tone
  vec4 hvSL = texture2D(hvSkinLayer, hvUv);
  float hvSkL = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(diffuseColor.rgb, hvSL.rgb * clamp(hvSkL / 0.72, 0.3, 1.15), hvSL.a);` : ''}
  vec4 hvC = texture2D(hvCond, hvUv) * hvCondOn;
  diffuseColor.rgb = mix(diffuseColor.rgb, hvC.rgb * mix(1.0, hvTexL, 0.5), hvC.a);
  vec4 hvF = texture2D(hvFx, hvUv);
  hvF.rgb *= hvFxOn;
  // shower (wet from the top down) and bath (wet from the bottom up); grime rinses off behind the water line
  float hvRinse = max(smoothstep(hvWashLine + 0.05, hvWashLine + 0.3, vHvWorld.y), smoothstep(hvBathLevel - 0.02, hvBathLevel - 0.15, vHvWorld.y));
  hvF.rgb *= 1.0 - hvRinse;
  float hvWet = max(max(hvF.a, hvWetAll), max(smoothstep(hvWashLine - 0.03, hvWashLine + 0.06, vHvWorld.y), step(vHvWorld.y, hvBathLevel)));
  // sweat and soiling soak outward from their regions as the levels rise (see damp.js)
  vec4 hvD = texture2D(hvDamp, hvUv);
  float hvSw = smoothstep(1.0 - hvSweat, 1.07 - hvSweat, hvD.r) * step(0.002, hvSweat);
  float hvSo = smoothstep(1.0 - hvSoil, 1.07 - hvSoil, hvD.g) * step(0.002, hvSoil);
  hvWet = max(hvWet, hvSw * 0.8);
  // tear streaks: revealed from the eye downward as the tear runs, wet until they dry
  float hvTr = smoothstep(1.0 - hvTear, 1.05 - hvTear, hvD.a) * step(0.002, hvTear) * hvTearWet;
  hvWet = max(hvWet, hvTr);
  // embarrassment: the cheeks flush
  // exponential tint so the intensity setting has no ceiling: high gains also push the faint edges of the patch red
  diffuseColor.rgb *= pow(vec3(1.02, 0.66, 0.64), vec3(min(hvD.b * hvBlush * hvBlushGain * 0.75, 60.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, hvMakeup * mix(1.0, hvTexL, 0.7), clamp(hvF.b * 1.15, 0.0, 1.0));
  float hvUwMask = 0.0;
  ${u.hvUw ? `
  vec4 hvU = texture2D(hvUw, hvUv) * hvUwOn;
  float hvUL = dot(hvU.rgb, vec3(0.299, 0.587, 0.114));
  float hvSheer = smoothstep(0.38, 0.82, hvUL);
  float hvUA = hvU.a * (1.0 - hvWet * hvSheer * 0.78);
  vec3 hvUC = hvU.rgb * (1.0 - hvWet * (1.0 - hvSheer) * 0.42) * mix(1.0, hvTexL, 0.55);
  diffuseColor.rgb = mix(diffuseColor.rgb, hvUC, hvUA);
  // soiled underwear: darker with a yellowish stain, but it doesn't turn see-through
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.78, 0.52), hvSo * hvU.a * 0.75);
  hvUwMask = hvU.a;` : ''}
  hvWet = max(hvWet, hvSo);
  float hvN = hvNoise(hvUv * 420.0) * 0.6 + hvNoise(hvUv * 90.0) * 0.4;
  vec3 hvDirtC = mix(vec3(0.26, 0.2, 0.14), vec3(0.11, 0.09, 0.07), hvN);
  diffuseColor.rgb = mix(diffuseColor.rgb, hvDirtC, clamp(hvF.r * (0.7 + 0.6 * hvN), 0.0, 1.0));
  vec3 hvBloodC = mix(vec3(0.36, 0.025, 0.02), vec3(0.16, 0.01, 0.01), hvN);
  diffuseColor.rgb = mix(diffuseColor.rgb, hvBloodC, clamp(hvF.g * 1.1, 0.0, 1.0));
  diffuseColor.rgb *= 1.0 - hvWet * 0.1;
  // a tear track: glassy, a touch darker, with a thin bright line where it catches the light
  diffuseColor.rgb *= 1.0 - hvTr * 0.1;
`;
      roughCode = `
  roughnessFactor = mix(roughnessFactor, 0.28, hvWet);
  roughnessFactor = mix(roughnessFactor, 0.06, hvTr);
  roughnessFactor = mix(roughnessFactor, 0.85, clamp(hvF.r, 0.0, 1.0) * (1.0 - hvWet));
`;
      emissiveCode = `
  totalEmissiveRadiance += hvGlowColor * texture2D(hvGlow, vMapUv).r * hvUvSpot() * 3.0;
  ${radGlow}
  float hvTrV = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
  totalEmissiveRadiance += vec3(0.9, 0.93, 1.0) * hvTr * (0.03 + 0.18 * hvTrV * hvTrV) * smoothstep(0.35, 0.95, hvD.a);
  // cosmetics fluoresce a pale blue-white under UV, giving away concealed skin
  totalEmissiveRadiance += vec3(0.62, 0.7, 1.0) * clamp(texture2D(hvFx, vMapUv).b * hvFxOn * 1.3, 0.0, 1.0) * hvUvSpot() * 1.8;
`;
      lightCode = `
  #ifdef USE_CLEARCOAT
  material.clearcoat = max(hvWet * 0.6, hvTr);
  material.clearcoatRoughness = 0.12;
  #endif
`;
    } else if (kind === 'hair') {
      decl += 'uniform float hvHairWet;';
      colorCode = `${xrayCut}
  float hvHW = max(hvHairWet, max(step(hvWashLine, vHvWorld.y), step(vHvWorld.y, hvBathLevel)));
  diffuseColor.rgb *= 1.0 - hvHW * 0.38;`;
      roughCode = 'roughnessFactor = mix(roughnessFactor, 0.22, hvHW);';
    } else if (kind === 'cloth') {
      decl += 'uniform float hvFabGloss; uniform float hvFabFres; uniform float hvFabGlow; uniform float hvFabMilk; uniform float hvFabFire;';
      endCode = `
  // clear materials: reflections and glancing edges stay visible on a nearly invisible surface
  if (hvFabGloss + hvFabFres > 0.0) {
    float hvSpecL = dot(reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(0.333));
    #ifdef USE_CLEARCOAT
    hvSpecL += dot(clearcoatSpecularDirect + clearcoatSpecularIndirect, vec3(0.333)) * material.clearcoat;
    #endif
    float hvFr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
    gl_FragColor.a = min(1.0, gl_FragColor.a + hvFabFres * hvFr + hvFabGloss * hvSpecL);
  }`;
      decl += 'uniform sampler2D hvOverlay; uniform sampler2D hvGlow; uniform float hvOverlayOn; uniform float hvHighlight; uniform float hvClothWet; uniform float hvWetDark; uniform float hvWetSheer; uniform sampler2D hvDamp; uniform float hvSweat; uniform float hvSoil; uniform sampler2D hvCut;';
      colorCode = `
  ${xrayCut}
  // tears and holes: the mask's core is cut away; its soft rim frays into loose threads
  float hvCt = texture2D(hvCut, vMapUv).r;
  if (hvCt > 0.003) {
    float hvTh = hvNoise(vMapUv * vec2(1400.0, 330.0)) * 0.55 + hvNoise(vMapUv * vec2(330.0, 1400.0)) * 0.45;
    if (hvCt > 0.36 + 0.42 * hvTh) discard;
    diffuseColor.rgb *= 1.0 - smoothstep(0.04, 0.5, hvCt) * 0.32;
  }
  #ifdef USE_NORMALMAP
  diffuseColor.rgb *= 0.86 + 0.28 * texture2D(normalMap, vNormalMapUv).a;
  #endif
  vec4 hvO = texture2D(hvOverlay, vMapUv) * hvOverlayOn;
  diffuseColor.rgb = mix(diffuseColor.rgb, hvO.rgb, hvO.a);
  // dirt and residue on a clear lens are opaque, even though the lens is not
  diffuseColor.a = max(diffuseColor.a, hvO.a);
  // wet fabric: cloth darkens; light soft cloth turns semi-transparent
  float hvCL = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.a *= 1.0 - hvClothWet * hvWetSheer * smoothstep(0.4, 0.85, hvCL) * 0.62;
  diffuseColor.rgb *= 1.0 - hvClothWet * hvWetDark * 0.36;
  // sweat patches and soiling soaked through from the skin (fabrics only; leather and metal stay dry)
  vec4 hvD = texture2D(hvDamp, vMapUv);
  float hvSw = smoothstep(1.0 - hvSweat, 1.07 - hvSweat, hvD.r) * step(0.002, hvSweat) * hvWetDark;
  float hvSo = smoothstep(1.0 - hvSoil, 1.07 - hvSoil, hvD.g) * step(0.002, hvSoil) * hvWetDark;
  diffuseColor.rgb *= 1.0 - hvSw * (1.0 - hvClothWet) * 0.4;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.72, 0.5), hvSo * 0.85);
  float hvDampW = max(hvSw, hvSo);
  // opal: a milky, pale body whatever its tint
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95) * (0.75 + 0.25 * diffuseColor.rgb / max(0.05, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)))), hvFabMilk);
`;
      roughCode = 'roughnessFactor = mix(roughnessFactor, 0.35, step(0.5, hvO.a) * hvO.a * 0.6); roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.55, max(hvClothWet * hvWetDark, hvDampW));';
      emissiveCode = `
  float hvGl = texture2D(hvGlow, vMapUv).r * hvUvSpot() * hvOverlayOn;
  totalEmissiveRadiance += hvGlowColor * hvGl * 3.0;
  diffuseColor.a = max(diffuseColor.a, min(1.0, hvGl * 1.5)); // glowing residue shows on clear lenses too
  totalEmissiveRadiance += vec3(0.25, 0.55, 0.9) * hvHighlight * (0.55 + 0.45 * sin(hvTime * 6.0));
  // glowing crystal: its own colour, brightened so dark tints still glow
  vec3 hvGc = diffuseColor.rgb / max(0.08, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
  totalEmissiveRadiance += hvGc * hvFabGlow * 0.55 * (0.9 + 0.1 * sin(hvTime * 1.7));
  // play of colour (opal fire, crystal dispersion): a rainbow that shifts with the viewing angle
  if (hvFabFire > 0.0) {
    float hvVf = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
    float hvPh = hvVf * 2.2 + dot(vHvWorld, vec3(3.1, 4.7, 2.3));
    vec3 hvRb = 0.5 + 0.5 * cos(6.2832 * (hvPh + vec3(0.0, 0.33, 0.67)));
    totalEmissiveRadiance += hvRb * hvFabFire * (0.06 + 0.25 * hvVf * hvVf);
  }
  ${radGlow}
`;
    } else if (kind === 'iris') {
      decl += 'uniform vec2 hvEyeC0; uniform vec2 hvEyeC1; uniform vec2 hvEyeR0; uniform vec2 hvEyeR1; uniform float hvPupil;';
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
  #ifdef USE_MAP
  vec2 hvUvI = vMapUv;
  vec2 hvD0 = (hvUvI - hvEyeC0) / hvEyeR0; vec2 hvD1 = (hvUvI - hvEyeC1) / hvEyeR1;
  vec2 hvC = hvEyeC0; vec2 hvR = hvEyeR0; vec2 hvD = hvD0;
  if (dot(hvD1, hvD1) < dot(hvD0, hvD0)) { hvC = hvEyeC1; hvR = hvEyeR1; hvD = hvD1; }
  float hvRr = length(hvD);
  // pupil size: exponent < 1 pulls iris texture inward (constricted pupil)
  if (hvRr < 1.0 && hvRr > 1e-4) hvUvI = hvC + hvD / hvRr * pow(hvRr, hvPupil) * hvR;
  vec4 sampledDiffuseColor = texture2D(map, hvUvI);
  diffuseColor *= sampledDiffuseColor;
  #endif
`);
    } else if (kind === 'card') {
      decl += 'uniform sampler2D hvGlow;';
      emissiveCode = 'totalEmissiveRadiance += hvGlowColor * texture2D(hvGlow, vMapUv).r * hvUvSpot() * 2.5;';
    }

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + decl)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + colorCode)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + roughCode)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + emissiveCode)
      .replace('#include <lights_physical_fragment>', ANISO_FRAME + '#include <lights_physical_fragment>\n' + lightCode)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + endCode);
  };
  material.needsUpdate = true;
  return material;
}

function readMToon(src) {
  const g = (k) => (src[k] !== undefined ? src[k] : src.uniforms?.[k]?.value);
  return {
    map: g('map') || null,
    normalMap: g('normalMap') || null,
    color: (g('color') || new THREE.Color(1, 1, 1)).clone?.() || new THREE.Color(1, 1, 1),
    transparent: !!src.transparent,
    alphaTest: src.alphaTest || 0,
    side: src.side ?? THREE.FrontSide,
    depthWrite: src.depthWrite !== false,
    name: (src.name || '').replace(/\s*\(Instance\)\s*/g, '').trim(),
  };
}

export function roleFromName(name) {
  if (/EyeHighlight/i.test(name)) return 'eyeHighlight';
  if (/EyeWhite/i.test(name)) return 'eyeWhite';
  if (/EyeIris/i.test(name)) return 'eyeIris';
  if (/EyeExtra/i.test(name)) return 'eyeHighlight';
  if (/_SKIN/i.test(name) && /Face/i.test(name)) return 'faceSkin';
  if (/_SKIN/i.test(name)) return 'bodySkin';
  if (/_FACE/i.test(name) || /Face(Mouth|Brow|Eyeline|Eyelash)/i.test(name)) return 'faceDetail';
  if (/_HAIR/i.test(name) || /Hair/i.test(name)) return 'hair';
  if (/_CLOTH/i.test(name) || /(Tops|Bottoms|Shoes|Onepiece|Accessory|Socks)/i.test(name)) return 'cloth';
  return 'other';
}

// Build a fresh physically based material for the given role.
export function convertMaterial(src, role) {
  const p = readMToon(src);
  const base = {
    name: p.name,
    map: p.map,
    color: new THREE.Color(1, 1, 1),
    transparent: p.transparent,
    alphaTest: p.alphaTest,
    side: p.side,
    depthWrite: p.depthWrite,
  };
  let m;
  switch (role) {
    case 'bodySkin':
    case 'faceSkin':
      m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.58, metalness: 0, sheen: 0.2, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.9, 0.45, 0.4), clearcoat: 0.01, clearcoatRoughness: 0.2 });
      m.side = THREE.FrontSide;
      break;
    case 'hair':
      m = new THREE.MeshPhysicalMaterial({ ...base, normalMap: p.normalMap, roughness: 0.58, metalness: 0, sheen: 0.12, sheenRoughness: 0.5, sheenColor: new THREE.Color(1, 1, 1), specularIntensity: 0.6 });
      m.side = THREE.DoubleSide;
      break;
    case 'eyeIris':
      m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 });
      break;
    case 'eyeWhite':
      m = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.05 });
      break;
    case 'eyeHighlight':
      m = new THREE.MeshBasicMaterial({ ...base, color: new THREE.Color(0.85, 0.85, 0.85), transparent: true, depthWrite: false });
      break;
    case 'faceDetail':
      m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.6, metalness: 0 });
      break;
    case 'cloth':
      m = new THREE.MeshPhysicalMaterial({ ...base, normalMap: p.normalMap, roughness: 0.88, metalness: 0, sheen: 0.6, sheenRoughness: 0.8, sheenColor: new THREE.Color(1, 1, 1) });
      m.side = THREE.DoubleSide;
      break;
    default:
      m = new THREE.MeshStandardMaterial({ ...base, roughness: 0.7, metalness: 0 });
  }
  // double-sided surfaces self-shadow badly (striped "acne"); cast from back faces
  if (m.side === THREE.DoubleSide) m.shadowSide = THREE.BackSide;
  m.userData.role = role;
  m.userData.baseColor = p.color;
  return m;
}

// ---- clothing fabric presets -------------------------------------------------
export const FABRICS = [
  ['cotton', 'Soft cloth (cotton)'], ['knit', 'Knit / wool'], ['denim', 'Denim / canvas'], ['silk', 'Silk / satin'],
  ['sheer', 'Sheer cloth (see-through)'], ['leather', 'Leather'], ['latex', 'Latex / vinyl'], ['rubber', 'Rubber'],
  ['plastic', 'Plastic'], ['metal', 'Metal'], ['glass', 'Glass / clear lens'],
  ['sheerThick', 'Thick sheer cloth (mostly opaque)'], ['tinted', 'Tinted glass'], ['crystal', 'Crystal'],
  ['glowcrystal', 'Glowing crystal'], ['opal', 'Opal'],
];
const P = {
  cotton: { roughness: 0.9, metalness: 0, sheen: 0.25, sheenRoughness: 0.75, clearcoat: 0, normal: 0.35, anisotropy: 0 },
  knit: { roughness: 0.95, metalness: 0, sheen: 0.35, sheenRoughness: 0.7, clearcoat: 0, normal: 1.0, anisotropy: 0 },
  denim: { roughness: 0.88, metalness: 0, sheen: 0.2, sheenRoughness: 0.7, clearcoat: 0, normal: 0.6, anisotropy: 0 },
  silk: { roughness: 0.32, metalness: 0, sheen: 0.6, sheenRoughness: 0.3, clearcoat: 0, normal: 0.25, anisotropy: 0.6 },
  sheer: { roughness: 0.6, metalness: 0, sheen: 0.35, sheenRoughness: 0.5, clearcoat: 0, normal: 0.2, anisotropy: 0, opacity: 0.42 },
  leather: { roughness: 0.48, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.45, normal: 0.5, anisotropy: 0 },
  latex: { roughness: 0.14, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.05, normal: 0.15, anisotropy: 0 },
  rubber: { roughness: 0.7, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 0.1, clearcoatRoughness: 0.6, normal: 0.4, anisotropy: 0 },
  plastic: { roughness: 0.35, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.2, normal: 0.3, anisotropy: 0 },
  // see-through: opacity is the base alpha; gloss lets reflections show on the clear surface, fres makes
  // edges at a glancing angle visible, glow makes it shine with its own colour
  sheerThick: { roughness: 0.62, metalness: 0, sheen: 0.35, sheenRoughness: 0.55, clearcoat: 0, normal: 0.2, anisotropy: 0, opacity: 0.8 },
  glass: { roughness: 0.03, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.02, normal: 0, anisotropy: 0, opacity: 0.1, gloss: 1.4, fres: 0.4, ior: 1.5 },
  tinted: { roughness: 0.04, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03, normal: 0, anisotropy: 0, opacity: 0.55, gloss: 1.2, fres: 0.3, ior: 1.5 },
  crystal: { roughness: 0.02, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.01, normal: 1, anisotropy: 0, opacity: 0.3, gloss: 1.8, fres: 0.5, ior: 2.4, iridescence: 0.5, iridescenceIOR: 1.8, fire: 0.5 },
  glowcrystal: { roughness: 0.03, metalness: 0, sheen: 0, sheenRoughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.02, normal: 1, anisotropy: 0, opacity: 0.6, gloss: 1.2, fres: 0.45, ior: 2.0, iridescence: 0.2, glow: 1.0 },
  opal: { roughness: 0.14, metalness: 0, sheen: 0.4, sheenRoughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.06, normal: 0.6, anisotropy: 0, opacity: 0.9, gloss: 0.5, fres: 0.1, ior: 1.45, iridescence: 1, iridescenceIOR: 1.5, milk: 0.6, fire: 1 },
  metal: { roughness: 0.3, metalness: 0.9, sheen: 0, sheenRoughness: 0.5, clearcoat: 0, normal: 0.4, anisotropy: 0.2 },
};
// fabrics drawn see-through (blended) rather than opaque
export const isSeeThrough = (fabric) => P[fabric]?.opacity != null;

export function defaultFabric(category) {
  return { shoes: 'leather', socks: 'cotton', gloves: 'cotton', hat: 'cotton', outer: 'denim', bottom: 'cotton', top: 'cotton', onepiece: 'cotton', accessory: 'cotton' }[category] || 'cotton';
}
// Directional highlights (silk, metal) need a direction along the surface. Without tangents in
// the mesh, three.js guesses one per triangle from screen-space derivatives, so the highlight
// breaks at every triangle edge (faceted, not smooth); tangent attributes on these skinned meshes
// render black. Instead the direction is taken from the smoothly interpolated normal: around the
// body (across world 'up'), so the sheen runs smoothly over the whole garment.
const ANISO_FRAME = `
#ifdef USE_ANISOTROPY
{
  vec3 hvUpV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 hvT = cross(hvUpV, normal);
  if (dot(hvT, hvT) < 1e-4) hvT = cross(normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz), normal);
  hvT = normalize(hvT);
  tbn = mat3(hvT, cross(normal, hvT), normal);
}
#endif
// specular anti-aliasing: where the bump detail (weave, brushing) changes faster than a pixel can
// show, glossy highlights turn into jagged sparkling lines that multisampling can't smooth. Widen
// the highlight a little there instead (normal-variance roughening).
#ifdef USE_NORMALMAP
{
  vec3 hvDn = fwidth(normal);
  roughnessFactor = sqrt(clamp(roughnessFactor * roughnessFactor + min(dot(hvDn, hvDn) * 2.0, 0.2), 0.0, 1.0));
}
#endif
`;
export function applyFabric(m, fabric) {
  const p = P[fabric] || P.cotton;
  m.roughness = p.roughness;
  m.metalness = p.metalness;
  m.sheen = p.sheen;
  m.sheenRoughness = p.sheenRoughness;
  m.clearcoat = p.clearcoat;
  m.clearcoatRoughness = p.clearcoatRoughness ?? 0.2;
  m.anisotropy = p.anisotropy;
  m.ior = p.ior ?? 1.5;
  m.iridescence = p.iridescence ?? 0;
  m.iridescenceIOR = p.iridescenceIOR ?? 1.3;
  if (m.iridescenceThicknessRange) { m.iridescenceThicknessRange[0] = 150; m.iridescenceThicknessRange[1] = p.iridescence ? 800 : 400; }
  m.userData.fab = { gloss: p.gloss || 0, fres: p.fres || 0, glow: p.glow || 0, milk: p.milk || 0, fire: p.fire || 0 };
  const hv = m.userData.hv;
  if (hv?.hvFabGloss) { hv.hvFabGloss.value = p.gloss || 0; hv.hvFabFres.value = p.fres || 0; hv.hvFabGlow.value = p.glow || 0; hv.hvFabMilk.value = p.milk || 0; hv.hvFabFire.value = p.fire || 0; }
  const ft = scaledFabricTextures(fabric, m.userData.uvDensity);
  m.normalMap = ft.flat ? null : ft.normal;
  m.roughnessMap = ft.flat ? null : ft.rough;
  if (m.normalScale) m.normalScale.setScalar(ft.flat ? 1 : 0.9);
  const sheer = p.opacity != null;
  if (m.userData.baseAlphaTest === undefined) m.userData.baseAlphaTest = m.alphaTest;
  m.transparent = sheer;
  m.opacity = sheer ? p.opacity : 1;
  m.depthWrite = !sheer;
  m.alphaTest = sheer ? 0.02 : m.userData.baseAlphaTest;
  m.userData.fabric = fabric;
  m.needsUpdate = true;
}
