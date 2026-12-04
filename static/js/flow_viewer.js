// Steer2Flow website: generated video (left) and 3D object flow on the SceneFun3D laser scan (right),
// driven by one time slider. Data: static/viewer/<scene>/ (scripts/website/build_flow_viewer.py).
// Classic script (global THREE, THREE.OrbitControls) with data loaded by <script> tags, so the page
// also works when opened from disk (file://), where ES modules and fetch() are blocked.
(function () {

const ROOT = './static/viewer';
const MODES = {
  steer2flow: { label: 'Steer2Flow (ours)', video: true },
  dream2flow: { label: 'Dream2Flow', video: true },
  gt: { label: 'Ground truth', video: false },
};
const TINT = { target: [0.13, 0.80, 0.33] };
const TINT_GT = [1.0, 0.55, 0.1];
const TRAILS_PER_SET = 140;
// A target point's trail starts once it is this far from its frame-0 position,
// the motion threshold of the evaluation (MOTION_THRESHOLD_M in dream2flow/flow/eval.py).
const MOVE_THRESHOLD_MM = 30;

const el = document.getElementById('flow-viewer');
const $ = (s) => el.querySelector(s);
const state = { scene: null, mode: 'steer2flow', t: 0, playing: true, mask: true, tracks: false, trails: true };
const cache = {};

// ---------- three.js setup ----------
const canvasBox = $('.fv-3d');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
canvasBox.prepend(renderer.domElement);
const scene3 = new THREE.Scene();
scene3.background = new THREE.Color(0x16181b);
const camera = new THREE.PerspectiveCamera(50, 2 / 3, 0.02, 100);
let controls = null;
let staticPts = null, movingPts = null, trailLines = null, home = null;

function resize() {
  const w = canvasBox.clientWidth, h = canvasBox.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvasBox);
renderer.setAnimationLoop(() => { if (controls) controls.update(); renderer.render(scene3, camera); });

// ---------- data loading ----------
const TYPED = { int16: Int16Array, uint8: Uint8Array, uint32: Uint32Array };
async function loadScene(id) {
  if (cache[id]) return cache[id];
  const base = `${ROOT}/${id}`;
  await new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = `${base}/scene.js`;
    tag.onload = resolve;
    tag.onerror = () => reject(new Error(`could not load ${tag.src}`));
    document.head.appendChild(tag);
  });
  const raw = window.FV_DATA[id], info = raw.info;
  const bin = atob(raw.bin), buf = new ArrayBuffer(bin.length), bytes = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  delete window.FV_DATA[id];
  const arr = (name) => { const l = info.layout[name]; return new TYPED[l.dtype](buf, l.offset, l.length); };
  const mm = (a) => Float32Array.from(a, (v) => v / 1000);
  const d = { info, base, staticPos: mm(arr('static_pos')), staticRgb: arr('static_rgb'),
              movingPos: mm(arr('moving_pos')), movingRgb: arr('moving_rgb'), modes: {} };
  for (const [mode, entries] of Object.entries(info.modes)) {
    d.modes[mode] = entries.map((e) => ({ kind: e.kind, n: e.n, idx: arr(`${mode}_${e.kind}_idx`), traj: arr(`${mode}_${e.kind}_traj`) }));
  }
  // Preload the sprite sheets.
  ['steer2flow_rgb', 'dream2flow_rgb', 'steer2flow_tracks', 'dream2flow_tracks', 'steer2flow_mask', 'input']
    .forEach((n) => { new Image().src = `${base}/${n}.jpg`; });
  cache[id] = d;
  return d;
}

function pointsObject(pos, rgb, size) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(rgb, (v) => v / 255), 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size, vertexColors: true, sizeAttenuation: true }));
}

function setHomeCamera(info) {
  // OpenCV camera (x right, y down, z forward) -> three.js camera (y up, looking along -z).
  const m = info.cam_to_world;
  const c2w = new THREE.Matrix4().set(...m[0], ...m[1], ...m[2], ...m[3]);
  const flip = new THREE.Matrix4().makeScale(1, -1, -1);
  const pose = c2w.multiply(flip);
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
  pose.decompose(pos, quat, scl);
  const [fy, h] = [info.intrinsics[1][1], info.frame_hw[0]];
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
  const dist = Math.max(0.3, -pos.dot(forward));
  home = { pos, quat, fov: THREE.MathUtils.radToDeg(2 * Math.atan(h / 2 / fy)), target: pos.clone().addScaledVector(forward, dist) };
  // Orbit around the input camera's own up axis, so the start view matches the image exactly.
  // OrbitControls reads camera.up when it is created, hence a new one per scene.
  camera.up.set(0, 1, 0).applyQuaternion(quat);
  if (controls) controls.dispose();
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  resetView();
}
function resetView() {
  if (!home) return;
  camera.position.copy(home.pos);
  camera.quaternion.copy(home.quat);
  camera.fov = home.fov;
  camera.updateProjectionMatrix();
  controls.target.copy(home.target);
  controls.update();
}

// ---------- per-mode geometry ----------
function buildMode(d) {
  if (movingPts) { scene3.remove(movingPts); movingPts.geometry.dispose(); }
  if (trailLines) { scene3.remove(trailLines); trailLines.geometry.dispose(); }
  const entries = d.modes[state.mode];
  // Moving points keep the scan's colours.
  d.baseRgb = d.baseRgb || Float32Array.from(d.movingRgb, (v) => v / 255);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.movingPos.slice(), 3));
  g.setAttribute('color', new THREE.BufferAttribute(d.baseRgb.slice(), 3));
  movingPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.012, vertexColors: true }));
  scene3.add(movingPts);

  // Trails (target only): frame-major line segments for a subset of its points, starting only once
  // the point has moved past the threshold. frameEnd[t] = vertices to draw at frame t.
  const T = d.info.n_frames, segs = [], cols = [], frameEnd = [0];
  const moved = (e, f, i) => {
    const o = (f * e.n + i) * 3, o0 = i * 3;
    return Math.hypot(e.traj[o] - e.traj[o0], e.traj[o + 1] - e.traj[o0 + 1], e.traj[o + 2] - e.traj[o0 + 2]) > MOVE_THRESHOLD_MM;
  };
  const trailed = entries.filter((e) => e.kind === 'target');
  const started = trailed.map((e) => new Uint8Array(e.n));
  for (let f = 1; f < T; f++) {
    trailed.forEach((e, k) => {
      const step = Math.max(1, Math.floor(e.n / TRAILS_PER_SET));
      const color = state.mode === 'gt' ? TINT_GT : TINT.target;
      for (let i = 0; i < e.n; i += step) {
        if (!started[k][i] && moved(e, f, i)) started[k][i] = 1;
        if (!started[k][i]) continue;
        for (const ff of [f - 1, f]) {
          const o = (ff * e.n + i) * 3;
          segs.push(e.traj[o] / 1000, e.traj[o + 1] / 1000, e.traj[o + 2] / 1000);
          cols.push(...color);
        }
      }
    });
    frameEnd.push(segs.length / 3);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs), 3));
  lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols), 3));
  trailLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true }));
  trailLines.userData.frameEnd = frameEnd;
  scene3.add(trailLines);
}

function applyFrame() {
  const d = cache[state.scene];
  if (!d || !movingPts) return;
  const t = state.t, pos = movingPts.geometry.attributes.position;
  pos.array.set(d.movingPos);
  for (const e of d.modes[state.mode]) {
    const off = t * e.n * 3;
    for (let i = 0; i < e.n; i++) {
      const j = 3 * e.idx[i], o = off + 3 * i;
      const x = e.traj[o], y = e.traj[o + 1], z = e.traj[o + 2];
      pos.array[j] = x / 1000; pos.array[j + 1] = y / 1000; pos.array[j + 2] = z / 1000;
    }
  }
  pos.needsUpdate = true;
  trailLines.visible = state.trails;
  trailLines.geometry.setDrawRange(0, trailLines.userData.frameEnd[t]);

  // Left panel.
  const info = d.info, [cols, rows] = info.sprite_grid;
  const video = MODES[state.mode].video;
  const frame = $('.fv-frame'), maskEl = $('.fv-mask');
  if (video) {
    const sheet = `${d.base}/${state.mode}_${state.tracks ? 'tracks' : 'rgb'}.jpg`;
    const pos2 = `${(t % cols) / (cols - 1) * 100}% ${Math.floor(t / cols) / (rows - 1) * 100}%`;
    frame.style.backgroundImage = `url(${sheet})`;
    frame.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
    frame.style.backgroundPosition = pos2;
    const showMask = state.mode === 'steer2flow' && state.mask;
    maskEl.style.display = showMask ? '' : 'none';
    if (showMask) {
      maskEl.style.backgroundImage = `url(${d.base}/steer2flow_mask.jpg)`;
      maskEl.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
      maskEl.style.backgroundPosition = pos2;
    }
  } else {
    frame.style.backgroundImage = `url(${d.base}/input.jpg)`;
    frame.style.backgroundSize = '100% 100%';
    frame.style.backgroundPosition = '0 0';
    maskEl.style.display = 'none';
  }
  frame.classList.toggle('is-gt', !video);
  $('.fv-gt-note').style.display = video ? 'none' : '';
  $('.fv-video-label').textContent = video ? `Generated video · ${MODES[state.mode].label}` : 'Input image (no generated video for the ground truth)';
  $('.fv-slider').value = t;
  $('.fv-time').textContent = `frame ${t} / ${info.n_frames - 1}`;
}

// ---------- UI ----------
async function selectScene(id) {
  state.scene = id;
  el.querySelectorAll('.fv-scenes li').forEach((li) => li.classList.toggle('is-active', li.dataset.scene === id));
  const loading = $('.fv-loading');
  loading.textContent = 'Loading scene\u2026';
  loading.style.display = '';
  let d;
  try {
    d = await loadScene(id);
  } catch (err) {
    console.error(err);
    loading.textContent = 'Could not load this scene.';
    return;
  }
  if (state.scene !== id) return;
  $('.fv-loading').style.display = 'none';
  $('.fv-prompt').textContent = d.info.prompt;
  if (staticPts) { scene3.remove(staticPts); staticPts.geometry.dispose(); }
  staticPts = pointsObject(d.staticPos, d.staticRgb, 0.014);
  scene3.add(staticPts);
  $('.fv-slider').max = d.info.n_frames - 1;
  state.t = 0;
  setHomeCamera(d.info);
  buildMode(d);
  applyFrame();
}
function selectMode(mode) {
  state.mode = mode;
  el.querySelectorAll('.fv-modes button').forEach((b) => b.classList.toggle('is-selected', b.dataset.mode === mode));
  el.querySelectorAll('.fv-video-opt').forEach((o) => o.classList.toggle('is-disabled', !MODES[mode].video));
  $('.fv-mask-opt').classList.toggle('is-disabled', mode !== 'steer2flow');
  if (cache[state.scene]) { buildMode(cache[state.scene]); applyFrame(); }
}

el.querySelectorAll('.fv-scenes li').forEach((li) => li.addEventListener('click', () => selectScene(li.dataset.scene)));
el.querySelectorAll('.fv-modes button').forEach((b) => b.addEventListener('click', () => selectMode(b.dataset.mode)));
$('.fv-slider').addEventListener('input', (e) => { state.t = +e.target.value; setPlaying(false); applyFrame(); });
$('.fv-reset').addEventListener('click', resetView);
const toggles = { '.fv-opt-mask': 'mask', '.fv-opt-tracks': 'tracks', '.fv-opt-trails': 'trails' };
for (const [sel, key] of Object.entries(toggles)) $(sel).addEventListener('change', (e) => { state[key] = e.target.checked; applyFrame(); });

let timer = null;
function setPlaying(on) {
  state.playing = on;
  $('.fv-play i').className = on ? 'fas fa-pause' : 'fas fa-play';
  clearInterval(timer);
  if (on) timer = setInterval(() => {
    const d = cache[state.scene];
    if (!d) return;
    state.t = (state.t + 1) % d.info.n_frames;
    applyFrame();
  }, 1000 / 5);
}
$('.fv-play').addEventListener('click', () => setPlaying(!state.playing));

// Start when the viewer scrolls into view.
new IntersectionObserver((entries, obs) => {
  if (!entries.some((e) => e.isIntersecting)) return;
  obs.disconnect();
  selectScene(el.querySelector('.fv-scenes li').dataset.scene).then(() => setPlaying(true));
}, { rootMargin: '200px' }).observe(el);
})();
