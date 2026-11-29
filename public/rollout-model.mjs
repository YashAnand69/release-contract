// Orthographic 3D illustration of the three observed identities. Rendering is
// event-driven so a stationary dashboard spends no frames on the instrument.
const canvas = document.querySelector('#switchboard-model');
const ctx = canvas.getContext('2d');
const readings = [...document.querySelectorAll('.meter-readings li')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const source = document.querySelector('#switchboard-source');
const channels = readings.map(item => ({ id: item.dataset.identity, state: 'pending', value: null }));
let visible = true;
let frame = 0;

function roundRect(x, z, width, depth, radius) {
  const corners = [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]];
  return corners.flatMap(([dx, dz, degrees]) => Array.from({ length: 6 }, (_, i) => {
    const angle = (degrees + i * 18) * Math.PI / 180;
    return [x + dx * (width / 2 - radius) + Math.cos(angle) * radius,
      z + dz * (depth / 2 - radius) + Math.sin(angle) * radius];
  }));
}

function draw() {
  frame = 0;
  if (!ctx || !visible) return;
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelsWide = Math.round(bounds.width * ratio);
  const pixelsHigh = Math.round(bounds.height * ratio);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, bounds.width, bounds.height);
  const scrollDistance = Math.max(1, window.scrollY + bounds.bottom);
  const scroll = reducedMotion.matches ? 0 : Math.min(1, Math.max(0, window.scrollY / scrollDistance));
  const yaw = -0.29 + scroll * 0.48;
  const elevation = 0.79 + scroll * 0.10;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const rise = Math.sin(elevation), lift = Math.cos(elevation);
  const scale = Math.min(bounds.width / 350, bounds.height / 164);
  function project(x, y, z) {
    return [bounds.width / 2 + (x * cos - z * sin) * scale,
      bounds.height / 2 + ((x * sin + z * cos) * rise - y * lift) * scale];
  }
  function trace(points) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  }
  function outline(points, color, width = 1) {
    trace(points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width * scale;
    ctx.stroke();
  }
  function face(points, fill) {
    trace(points);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function stripe(points, y, fill, width = 1) {
    outline(points.map(([x, z]) => project(x, y, z)), fill, width);
  }
  function solid(ring, bottom, top, lid, wall, edge) {
    const roof = ring.map(([x, z]) => project(x, top, z));
    const floor = ring.map(([x, z]) => project(x, bottom, z));
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      if (roof[i][0] <= roof[j][0]) continue;
      face([roof[i], roof[j], floor[j], floor[i]], wall);
    }
    face(roof, lid);
    if (edge) outline([...roof, roof[0]], edge, 0.8);
  }
  function circle(x, z, radius, height, color) {
    const points = Array.from({ length: 28 }, (_, i) => {
      const a = 2 * Math.PI * i / 28;
      return project(x + Math.cos(a) * radius, height, z + Math.sin(a) * radius);
    });
    face(points, color);
  }

  // The two stacked castings, engraved dividers and fixing screws share the
  // same projection as the rocker caps, so their perspective stays coherent.
  const casing = roundRect(0, 0, 277, 114, 12);
  const shadowCenter = project(0, -17, 2);
  ctx.save();
  ctx.translate(...shadowCenter);
  ctx.scale(1, 0.34);
  const shadow = ctx.createRadialGradient(0, 0, 35 * scale, 0, 0, 153 * scale);
  shadow.addColorStop(0, 'rgba(0,0,0,.70)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(-155 * scale, -155 * scale, 310 * scale, 310 * scale);
  ctx.restore();
  solid(roundRect(0, 0, 273, 110, 11), -14, -5, '#24252f', '#1c1d26', '#60626d');
  const metal = ctx.createLinearGradient(bounds.width * 0.22, 0, bounds.width * 0.75, bounds.height);
  metal.addColorStop(0, '#a9a8b3');
  metal.addColorStop(0.35, '#767782');
  metal.addColorStop(0.72, '#575967');
  metal.addColorStop(1, '#888894');
  solid(casing, -6, 0, metal, '#464854', '#c1bfca');
  for (const x of [-45, 45]) stripe([[x, -43], [x, 43]], 0.1, '#474956', 0.8);
  for (const x of [-124, 124]) for (const z of [-42, 42]) {
    circle(x, z, 3.4, 0.1, '#3b3c45');
    circle(x - 0.4, z - 0.4, 2.3, 0.2, '#b6b6be');
    stripe([[x - 1.4, z + 1.4], [x + 1.3, z - 1.3]], 0.3, '#53535e', 0.8);
  }
  channels.forEach((channel, index) => {
    const x = (index - 1) * 84;
    const indicator = { pending: '#444651', match: '#9fe5c4', mismatch: '#ffacaf', unknown: '#eccb91' }[channel.state];
    const position = channel.value === null ? 0 : channel.value ? 1 : -1;
    const socket = roundRect(x, 1, 55, 66, 8);
    solid(socket, 0.4, 2, '#30313a', '#20212b', '#c1bec6');
    solid(roundRect(x, 1, 48, 59, 6), 2.1, 4, '#171922', '#21212b', '#15151c');
    // The pivot is in the middle. Check output changes the angle of the
    // switch and the color of its separate agreement indicator.
    const height = z => 10 + Math.pow(Math.abs(z) / 25, 1.6) * 5 + z * position * 0.22;
    const rocker = roundRect(x, 1, 38, 50, 4);
    const upper = rocker.map(([px, z]) => project(px, height(z), z));
    const lower = rocker.map(([px, z]) => project(px, 4.2, z));
    for (let i = 0; i < rocker.length; i++) {
      const j = (i + 1) % rocker.length;
      if (upper[i][0] > upper[j][0]) face([upper[i], upper[j], lower[j], lower[i]], '#585664');
    }
    const polish = ctx.createLinearGradient(...project(x, height(-24), -24), ...project(x, height(26), 26));
    polish.addColorStop(0, '#d4cfe3');
    polish.addColorStop(0.32, '#b1aabd');
    polish.addColorStop(0.78, '#aaa5b4');
    polish.addColorStop(1, '#d9d5de');
    face(upper, polish);
    outline([...upper, upper[0]], '#e6e0ed', 0.9);
    outline([project(x, height(-17) + 0.1, -17), project(x, height(-10) + 0.1, -10)], '#4c4757', 1.5);
    const offRing = Array.from({ length: 17 }, (_, i) => {
      const a = 2 * Math.PI * i / 16;
      const z = 16 + Math.sin(a) * 3;
      return project(x + Math.cos(a) * 3, height(z) + 0.1, z);
    });
    outline(offRing, '#534e5e', 1.3);
    solid(roundRect(x, -40, 19, 4, 1.8), 0.1, 0.5, indicator, '#363641', '#4a4b55');
  });
  canvas.parentElement.classList.add('is-rendered');
}

function scheduleDraw() {
  if (ctx && visible && !frame) frame = requestAnimationFrame(draw);
}
document.addEventListener('rollout-state', ({ detail }) => {
  const rows = detail.rows || [];
  channels.forEach((channel, index) => {
    const row = rows.find(item => item.id === channel.id);
    channel.value = typeof row?.actual === 'boolean' ? row.actual : null;
    channel.state = !row ? 'pending' : channel.value === null ? 'unknown' : row.matches ? 'match' : 'mismatch';
    const value = channel.value === null ? '' : channel.value ? 'On' : 'Off';
    const label = { pending: 'Pending', unknown: 'Unknown', match: 'match', mismatch: 'mismatch' }[channel.state];
    const item = readings[index];
    item.dataset.state = channel.state;
    item.querySelector('b').textContent = value ? value + ' · ' + label : label;
  });
  source.textContent = rows.length ? (detail.mode === 'live' ? 'Flagsmith observations' : 'Rehearsal observations') : 'Awaiting checks';
  scheduleDraw();
});

if (ctx) {
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) scheduleDraw();
    }).observe(canvas);
  }
  if ('ResizeObserver' in window) new ResizeObserver(scheduleDraw).observe(canvas);
  window.addEventListener('resize', scheduleDraw);
  window.addEventListener('scroll', () => { if (!reducedMotion.matches) scheduleDraw(); }, { passive: true });
  reducedMotion.addEventListener('change', scheduleDraw);
  scheduleDraw();
}
