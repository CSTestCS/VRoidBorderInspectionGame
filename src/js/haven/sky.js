// Time of day and weather for the Haven: sky dome, sun / moon, ambient light, fog, rain and wind.
import * as THREE from 'three';

export const TIMES = ['morning', 'afternoon', 'evening', 'night'];
export const TIME_LABEL = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' };
export const WEATHERS = ['clear', 'cloudy', 'rain', 'wind', 'fog', 'snow', 'storm'];
export const WEATHER_LABEL = { clear: 'Clear', cloudy: 'Overcast', rain: 'Rain', wind: 'Windy', fog: 'Fog', snow: 'Snow', storm: 'Thunderstorm' };
export const WET_WEATHER = ['rain', 'storm'];

const C = (h) => new THREE.Color(h);
// sky top / horizon, sun colour and height, light levels
const TIME_SET = {
  morning: { top: C(0x6f9fd8), hor: C(0xf2d2b0), sun: C(0xffe0b8), elev: 0.32, az: -0.9, sunI: 2.2, hemi: 0.75, exp: 1.0, lamps: 0 },
  afternoon: { top: C(0x4f86d0), hor: C(0xcfe0ee), sun: C(0xfff4e2), elev: 0.95, az: 0.4, sunI: 2.8, hemi: 0.9, exp: 1.0, lamps: 0 },
  evening: { top: C(0x35487a), hor: C(0xf09a5a), sun: C(0xff9a58), elev: 0.12, az: 1.9, sunI: 1.5, hemi: 0.45, exp: 1.05, lamps: 0.6 },
  night: { top: C(0x060a16), hor: C(0x1a2236), sun: C(0x9bb2e0), elev: 0.7, az: -2.4, sunI: 0.28, hemi: 0.12, exp: 1.15, lamps: 1 },
};

const skyVert = 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }';
const skyFrag = `
uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float cloud; uniform float stars; uniform float time; uniform float moon; uniform float flash;
varying vec3 vDir;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 col = mix(hor, top, pow(y, 0.55));
  float s = max(dot(d, sunDir), 0.0);
  // sun disc and glow (a small cool moon at night)
  col += sunCol * (moon > 0.5 ? (smoothstep(0.9993, 0.9996, s) * 1.6 + pow(s, 200.0) * 0.15) : (smoothstep(0.9990, 0.9995, s) * 6.0 + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.12)) * (1.0 - cloud * 0.85);
  // stars
  if (stars > 0.0) { vec2 sp = d.xz / (d.y + 0.3) * 160.0; float st = step(0.9965, h(floor(sp))) * smoothstep(0.0, 0.25, d.y); col += vec3(st) * stars * (0.6 + 0.4 * sin(time * 3.0 + h(floor(sp)) * 40.0)) * (1.0 - cloud); }
  // clouds: drifting fbm on a dome
  vec2 cp = d.xz / (d.y + 0.12) * 1.4 + vec2(time * 0.012, time * 0.004);
  float c = smoothstep(0.42 - cloud * 0.32, 0.78, fbm(cp));
  vec3 cc = mix(hor * 0.95 + 0.08, top * 0.6 + hor * 0.3, 0.4) * (0.55 + 0.45 * (1.0 - cloud)) + sunCol * pow(s, 6.0) * 0.25;
  col = mix(col, cc, c * smoothstep(0.0, 0.12, d.y) * (0.45 + cloud * 0.55));
  // below the horizon: dark ground haze
  col = mix(col, hor * 0.55, smoothstep(0.0, -0.08, d.y));
  col += vec3(0.75, 0.8, 1.0) * flash * (0.4 + 0.6 * c);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.u = { top: { value: C(0) }, hor: { value: C(0) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: C(0) }, cloud: { value: 0 }, stars: { value: 0 }, time: { value: 0 }, moon: { value: 0 }, flash: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 24), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false }));
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x4a4036, 1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -22; sc.right = sc.top = 22; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);
    this.rain = this._rain();
    scene.add(this.rain);
    this.snow = this._snow();
    scene.add(this.snow);
    this.flash = 0; this.nextBolt = 4;
    this.wind = new THREE.Vector2();
    this.gust = 0;
    this.t = 0;
    this.lampLevel = 0;
  }

  _rain() {
    const N = 2600, pos = new Float32Array(N * 6);
    this._rainSeed = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this._rainSeed[i * 3] = Math.random() * 24 - 12; this._rainSeed[i * 3 + 1] = Math.random() * 14; this._rainSeed[i * 3 + 2] = Math.random() * 24 - 12; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab8c8, transparent: true, opacity: 0.35, depthWrite: false }));
    m.frustumCulled = false; m.visible = false;
    return m;
  }

  _snow() {
    const N = 2200, pos = new Float32Array(N * 3);
    this._snowSeed = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { const s = this._snowSeed; s[i * 4] = Math.random() * 30 - 15; s[i * 4 + 1] = Math.random() * 12; s[i * 4 + 2] = Math.random() * 30 - 15; s[i * 4 + 3] = Math.random() * 6.28; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.07, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.9 }));
    m.frustumCulled = false; m.visible = false;
    return m;
  }

  // indoor: no dome or sun; the light that falls in through windows still follows the time
  set(time, weather, { indoor = false, renderer = null, scene = this.scene } = {}) {
    this.time = time; this.weather = weather; this.indoor = indoor;
    const T = TIME_SET[time];
    const cloud = { clear: 0.12, cloudy: 0.85, rain: 1, wind: 0.45, fog: 0.7, snow: 0.9, storm: 1 }[weather];
    const dim = (1 - cloud * 0.55) * (weather === 'storm' ? 0.7 : 1);
    const grey = (c, k) => c.clone().lerp(new THREE.Color(c.r * 0.3 + c.g * 0.59 + c.b * 0.11, c.r * 0.3 + c.g * 0.59 + c.b * 0.11, c.r * 0.3 + c.g * 0.59 + c.b * 0.11), k);
    this.u.top.value.copy(grey(T.top, cloud * 0.75)).multiplyScalar(0.7 + dim * 0.3);
    this.u.hor.value.copy(grey(T.hor, cloud * 0.6)).multiplyScalar(0.75 + dim * 0.25);
    this.u.sunCol.value.copy(T.sun);
    this.u.cloud.value = cloud;
    this.u.stars.value = time === 'night' ? 1 : 0;
    this.u.moon.value = time === 'night' ? 1 : 0;
    const el = T.elev, az = T.az;
    this.sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    this.u.sunDir.value.copy(this.sunDir);
    this.sun.color.copy(T.sun);
    this.sun.intensity = indoor ? 0 : T.sunI * (1 - cloud * 0.8);
    this.sun.castShadow = !indoor && cloud < 0.9;
    this.hemi.color.copy(this.u.top.value).lerp(C(0xffffff), 0.35);
    this.hemi.groundColor.set(0x3a342c).multiplyScalar(T.hemi + 0.2);
    this.hemi.intensity = indoor ? T.hemi * 0.25 + 0.15 : T.hemi * (0.85 + cloud * 0.45);
    this.dome.visible = !indoor;
    this.rain.visible = !indoor && WET_WEATHER.includes(weather);
    this.rain.material.opacity = weather === 'storm' ? 0.5 : 0.35;
    this.snow.visible = !indoor && weather === 'snow';
    this.flash = 0; this.nextBolt = 2 + Math.random() * 5;
    this.lampLevel = Math.max(T.lamps, ['rain', 'fog', 'storm', 'snow'].includes(weather) ? (time === 'afternoon' ? 0.2 : weather === 'storm' ? 0.6 : 0.4) : 0);
    // fog: always a little haze outdoors, thick in fog and rain
    const fogCol = this.u.hor.value.clone().lerp(this.u.top.value, 0.25).multiplyScalar(time === 'night' ? 0.8 : 0.95);
    if (indoor) scene.fog = new THREE.Fog(0x0b0b0c, 30, 60);
    else scene.fog = new THREE.Fog(fogCol, { fog: 2, rain: 8, storm: 5, snow: 6 }[weather] ?? 25, { fog: 22, rain: 45, storm: 36, snow: 55 }[weather] ?? 110);
    scene.background = indoor ? C(0x050505) : fogCol;
    scene.environmentIntensity = indoor ? 0.25 : 0.25 + T.hemi * 0.4 * dim;
    if (renderer) renderer.toneMappingExposure = T.exp;
    this.windBase = { wind: 1, storm: 1.25, rain: 0.35, snow: 0.22, cloudy: 0.15 }[weather] ?? 0.06;
    this.hemiBase = this.hemi.intensity;
    this.windDir = new THREE.Vector2(Math.cos(az * 1.7 + 0.5), Math.sin(az * 1.7 + 0.5)).normalize();
    // the colour windows glow with from inside
    this.windowColor = this.u.hor.value.clone().lerp(this.u.top.value, 0.5).multiplyScalar(time === 'night' ? 0.25 : 1.2);
  }

  // rain is wet and the wind gusts
  get raining() { return WET_WEATHER.includes(this.weather) && !this.indoor; }
  get snowing() { return this.weather === 'snow' && !this.indoor; }

  update(dt, center) {
    this.t += dt;
    this.u.time.value = this.t;
    // wind: a base level with gusts
    const g = 0.5 + 0.5 * Math.sin(this.t * 0.7) * Math.sin(this.t * 1.9 + 1.3);
    this.gust = this.windBase * (0.45 + 0.9 * g * g);
    this.wind.copy(this.windDir).multiplyScalar(this.indoor ? 0 : this.gust);
    if (center && !this.indoor) {
      // keep the sun's shadow box around the player
      this.sun.position.copy(center).addScaledVector(this.sunDir, 40);
      this.sun.target.position.copy(center);
    }
    // lightning: a flash, then thunder a moment later (indoors it only shows at the windows)
    if (this.weather === 'storm') {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.flash = 1; this.nextBolt = 5 + Math.random() * 12;
        const far = Math.random();
        setTimeout(() => this.onThunder?.(far), 300 + far * 2500);
      }
      // a bolt flickers: two or three quick pulses as it fades
      this.flash = Math.max(0, this.flash - dt * 2.6);
      const f = this.flash * (0.6 + 0.4 * Math.sin(this.t * 60));
      this.u.flash.value = this.indoor ? 0 : f;
      this.hemi.intensity = this.hemiBase + f * (this.indoor ? 0.6 : 3);
      this.flashLevel = f;
    }
    if (this.snow.visible && center) {
      const a = this.snow.geometry.attributes.position, p = a.array, s = this._snowSeed;
      const wx = this.wind.x * 1.5, wz = this.wind.y * 1.5;
      for (let i = 0; i < s.length / 4; i++) {
        let y = s[i * 4 + 1] - 0.9 * dt;
        if (y < 0) y += 12;
        s[i * 4 + 1] = y;
        s[i * 4] += wx * dt; s[i * 4 + 2] += wz * dt;
        if (s[i * 4] > 15) s[i * 4] -= 30; if (s[i * 4] < -15) s[i * 4] += 30;
        if (s[i * 4 + 2] > 15) s[i * 4 + 2] -= 30; if (s[i * 4 + 2] < -15) s[i * 4 + 2] += 30;
        const ph = s[i * 4 + 3] + this.t * 1.3;
        p[i * 3] = center.x + s[i * 4] + Math.sin(ph) * 0.25; p[i * 3 + 1] = y; p[i * 3 + 2] = center.z + s[i * 4 + 2] + Math.cos(ph * 0.8) * 0.25;
      }
      a.needsUpdate = true;
    }
    if (this.rain.visible && center) {
      const a = this.rain.geometry.attributes.position, p = a.array, s = this._rainSeed;
      const fall = this.weather === 'storm' ? 15 : 11, wx = this.wind.x * 3, wz = this.wind.y * 3;
      for (let i = 0; i < s.length / 3; i++) {
        let y = s[i * 3 + 1] - fall * dt;
        if (y < 0) y += 14;
        s[i * 3 + 1] = y;
        const x = center.x + s[i * 3], z = center.z + s[i * 3 + 2];
        p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
        p[i * 6 + 3] = x + wx * 0.04; p[i * 6 + 4] = y + 0.45; p[i * 6 + 5] = z + wz * 0.04;
      }
      a.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.remove(this.dome, this.hemi, this.sun, this.sun.target, this.rain, this.snow);
    this.snow.geometry.dispose(); this.snow.material.map.dispose(); this.snow.material.dispose();
    this.dome.geometry.dispose(); this.dome.material.dispose();
    this.rain.geometry.dispose(); this.rain.material.dispose();
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.sun.dispose?.(); this.hemi.dispose?.();
  }
}
