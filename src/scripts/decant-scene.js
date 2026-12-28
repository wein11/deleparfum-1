// Scroll-driven decanting story. `s` holds every animated value:
// GSAP moves the numbers along the scroll and render() draws them.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
// The phone's address bar resizes the viewport mid-scroll; don't recalculate for that
ScrollTrigger.config({ ignoreMobileResize: true });

const STEPS = 6;
const MAX_SPEED = 1.6; // steps per second, so a fast scroll stays readable
const NEEDLE = 2.4;
const BARREL = 1.4;
const V_FLOOR = 0.36; // bottom of the vial cavity
const V_FULL = 2.85; // liquid level of a full vial

export async function mountDecantScene(section) {
  const canvas = section.querySelector('canvas');
  const stage = section.querySelector('.decant-stage');
  const steps = [...section.querySelectorAll('.decant-step')];
  const isStatic = section.classList.contains('is-static');
  const hint = section.querySelector('.decant-hint');
  const progress = section.querySelector('.decant-progress');

  const [logo, photo] = await Promise.all([
    loadImage('/assets/logo.png'),
    loadImage('/assets/products/stronger-with-you-powerfully.webp'),
  ]);
  await Promise.all([
    document.fonts.load('400 60px "Tenor Sans"'),
    document.fonts.load('400 30px Jost'),
  ]).catch(() => {});

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 821 ? 1.75 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  const key = new THREE.DirectionalLight('#fff4e6', 2);
  key.position.set(-4, 6, 5);
  const back = new THREE.DirectionalLight('#ffffff', 1.6);
  back.position.set(5, 3, -4);
  scene.add(key, back);

  // Glass looks denser at its edges than at its centre
  const glass = (color, centre, edge, side = THREE.FrontSide) => {
    const material = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.03, clearcoat: 1, side, transparent: true, depthWrite: false,
    });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0);
        float shine = dot(totalSpecular, vec3(0.333));
        diffuseColor.a = clamp(mix(${centre}, ${edge}, rim) + shine * 0.3, 0.0, 1.0);
        #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `glass-${centre}-${edge}`;
    return material;
  };

  const mesh = (geometry, material, x = 0, y = 0, z = 0, order = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.renderOrder = order;
    return m;
  };
  const cylinder = (top, bottom, height) => new THREE.CylinderGeometry(top, bottom, height, 64);
  const extrude = (shape, depth, bevel) => {
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 32,
    });
    geometry.translate(0, 0, -depth / 2);
    return geometry;
  };
  const liquidMat = (color, plane) => new THREE.MeshPhysicalMaterial({
    color, emissive: color, emissiveIntensity: 0.3, roughness: 0.25, envMapIntensity: 0.25, specularIntensity: 0.4, toneMapped: false,
    transparent: true, opacity: 0.92, side: THREE.DoubleSide, clippingPlanes: [plane],
  });
  const down = () => new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);

  /* Original bottle ------------------------------------------------------- */
  const bottle = new THREE.Group();
  scene.add(bottle);

  const flask = (w, bottom, top, r) => {
    const h = w / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-h + r, bottom);
    shape.lineTo(h - r, bottom);
    shape.quadraticCurveTo(h, bottom, h, bottom + r);
    shape.lineTo(h, top - r * 2.4);
    shape.bezierCurveTo(h, top - r * 0.6, h * 0.66, top, h * 0.28, top);
    shape.lineTo(-h * 0.28, top);
    shape.bezierCurveTo(-h * 0.66, top, -h, top - r * 0.6, -h, top - r * 2.4);
    shape.lineTo(-h, bottom + r);
    shape.quadraticCurveTo(-h, bottom, -h + r, bottom);
    return shape;
  };
  bottle.add(mesh(extrude(flask(2.1, 0.08, 2.32, 0.26), 0.7, 0.08), glass('#ffffff', '0.14', '0.75'), 0, 0, 0, 6));
  const bottleCut = down();
  bottle.add(mesh(extrude(flask(1.78, 0.42, 2.18, 0.2), 0.52, 0.06), liquidMat('#430503', bottleCut), 0, 0, 0, 1));

  const bottleFront = mesh(
    new THREE.PlaneGeometry(1.7, 1.5),
    new THREE.MeshBasicMaterial({ map: texture(drawBottlePrint()), transparent: true, depthWrite: false }),
    0, 1.1, 0.445, 7,
  );
  bottle.add(bottleFront);

  const gunmetal = new THREE.MeshPhysicalMaterial({ color: '#5a5553', metalness: 1, roughness: 0.2, clearcoat: 1 });
  bottle.add(mesh(cylinder(0.27, 0.3, 0.42), gunmetal, 0, 2.55));

  const bottleCap = new THREE.Group();
  [0, 1, 2].forEach((i) => {
    const ring = mesh(new THREE.TorusGeometry(0.34 - i * 0.025, 0.055, 16, 64), gunmetal, 0, i * 0.11);
    ring.rotation.x = Math.PI / 2;
    bottleCap.add(ring);
  });
  const ball = mesh(new THREE.SphereGeometry(0.47, 64, 48), gunmetal, 0, 0.66);
  ball.scale.y = 0.95;
  bottleCap.add(ball);
  bottle.add(bottleCap);

  /* Decant vial ----------------------------------------------------------- */
  const vial = new THREE.Group();
  scene.add(vial);

  vial.add(mesh(new RoundedBoxGeometry(0.66, 3.2, 0.66, 6, 0.06), glass('#ffffff', '0.13', '0.8'), 0, 1.6, 0, 6));

  const cavity = new THREE.Shape();
  cavity.moveTo(-0.21, 3.12);
  cavity.lineTo(-0.21, V_FLOOR + 0.21);
  cavity.absarc(0, V_FLOOR + 0.21, 0.21, Math.PI, Math.PI * 2, false);
  cavity.lineTo(0.21, 3.12);
  cavity.closePath();
  const cavityGeometry = extrude(cavity, 0.34, 0.03);
  vial.add(mesh(cavityGeometry, glass('#ffffff', '0.02', '0.35'), 0, 0, 0, 5));
  const vialCut = down();
  const vialLiquid = mesh(cavityGeometry, liquidMat('#4a1203', vialCut), 0, 0, 0, 1);
  vialLiquid.scale.set(0.96, 1, 0.96);
  vial.add(vialLiquid);
  const vialSurface = mesh(
    new THREE.PlaneGeometry(0.44, 0.38),
    new THREE.MeshPhysicalMaterial({ color: '#8a3208', roughness: 0.05, side: THREE.DoubleSide }),
    0, 0, 0, 2,
  );
  vialSurface.rotation.x = -Math.PI / 2;
  vial.add(vialSurface);

  // Spray pump with its dip tube
  const sprayer = new THREE.Group();
  const plastic = new THREE.MeshPhysicalMaterial({ color: '#f3e8dc', roughness: 0.35, transparent: true, opacity: 0.55 });
  const tube = new THREE.CatmullRomCurve3([[0, 3.2, 0], [0.01, 2.5, 0], [-0.05, 1.6, 0], [0.04, 0.9, 0], [0, 0.45, 0]].map((p) => new THREE.Vector3(...p)));
  sprayer.add(mesh(new THREE.TubeGeometry(tube, 80, 0.022, 10), plastic, 0, 0, 0, 3));
  const chrome = new THREE.MeshStandardMaterial({ color: '#d8d8dc', metalness: 1, roughness: 0.18 });
  sprayer.add(
    mesh(cylinder(0.23, 0.23, 0.2), chrome, 0, 3.3),
    mesh(cylinder(0.07, 0.07, 0.26), chrome, 0, 3.52),
    mesh(cylinder(0.13, 0.13, 0.18), chrome, 0, 3.72),
  );
  vial.add(sprayer);

  const lacquer = new THREE.MeshPhysicalMaterial({ color: '#050505', roughness: 0.12, clearcoat: 1, metalness: 0.2 });
  const vialCap = mesh(
    new THREE.LatheGeometry([[0.29, 0], [0.31, 0.03], [0.31, 1.14], [0.29, 1.18], [0, 1.18]].map(([x, y]) => new THREE.Vector2(x, y)), 64),
    lacquer, 0, 3.2, 0, 4,
  );
  vial.add(vialCap);

  const label = mesh(
    new THREE.PlaneGeometry(0.6, 2.22),
    new THREE.MeshBasicMaterial({ map: texture(drawLabel(logo, photo)), transparent: true, toneMapped: false }),
    0, 1.81, 0.345, 8,
  );
  vial.add(label);

  /* Syringe, origin at the needle tip ------------------------------------ */
  const syringe = new THREE.Group();
  scene.add(syringe);

  syringe.add(mesh(cylinder(0.018, 0.018, NEEDLE), chrome, 0, NEEDLE / 2, 0, 2));
  syringe.add(mesh(cylinder(0.07, 0.045, 0.2), chrome, 0, NEEDLE - 0.1));
  syringe.add(mesh(cylinder(0.2, 0.2, BARREL), glass('#dfe8ee', '0.08', '0.6', THREE.DoubleSide), 0, NEEDLE + BARREL / 2, 0, 9));
  syringe.add(mesh(cylinder(0.3, 0.3, 0.05), chrome, 0, NEEDLE + BARREL));
  for (let i = 1; i < 8; i++) {
    const mark = mesh(new THREE.TorusGeometry(0.202, 0.005, 6, 48, i % 2 ? 0.7 : 1.3), chrome, 0, NEEDLE + (i * BARREL) / 8);
    mark.rotation.set(Math.PI / 2, 0, 0.9);
    syringe.add(mark);
  }
  const dose = mesh(cylinder(0.17, 0.17, 1), new THREE.MeshPhysicalMaterial({
    color: '#4a1203', emissive: '#4a1203', emissiveIntensity: 0.12, roughness: 0.1,
  }), 0, 0, 0, 1);
  syringe.add(dose);
  const plunger = new THREE.Group();
  const rubber = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.6 });
  plunger.add(
    mesh(cylinder(0.175, 0.175, 0.13), rubber, 0, 0.065),
    mesh(cylinder(0.05, 0.05, BARREL), chrome, 0, BARREL / 2 + 0.1),
    mesh(cylinder(0.24, 0.24, 0.07), chrome, 0, BARREL + 0.12),
  );
  syringe.add(plunger);

  /* Timeline: one unit per step ------------------------------------------ */
  // cy/h/w frame the shot: centre height, and the height and width to fit
  const s = {
    cy: 1.75, h: 4.3, w: 2.8, spin: -0.5,
    bottleX: 0, bottleCap: 0, bottleLevel: 2.3,
    vialX: 7, level: V_FLOOR, pump: 1, cap: 1, label: 0,
    sx: 0, sy: 9, dose: 0,
  };

  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
  const to = (vars, at, duration = 0.5, ease) => tl.to(s, { ...vars, duration, ...(ease && { ease }) }, at);

  to({ spin: 0 }, 0, 0.9);
  // 1 · extraction
  to({ bottleCap: 1 }, 0.85, 0.45);
  to({ cy: 2.9, h: 6.4 }, 0.9, 0.5);
  to({ sy: 0.5 }, 1.0, 0.45);
  to({ dose: 1, bottleLevel: 1.75 }, 1.45, 0.5, 'none');
  // 2 · filling
  to({ sy: 4.3 }, 1.95, 0.25);
  to({ bottleX: -7 }, 2.1, 0.4);
  to({ vialX: 0, cy: 3.1, h: 6.8, w: 1.8 }, 2.1, 0.4);
  to({ sy: 1.3 }, 2.4, 0.25);
  to({ dose: 0, level: V_FULL }, 2.6, 0.55, 'none');
  to({ sy: 10 }, 3.1, 0.3);
  // 3 · sprayer and cap
  to({ cy: 2.7, h: 6 }, 3.1, 0.4);
  to({ pump: 0 }, 3.2, 0.35);
  to({ cap: 0 }, 3.55, 0.4);
  // 4 · label
  to({ cy: 2.15, h: 5, spin: -0.55 }, 3.95, 0.3);
  to({ label: 1, spin: 0 }, 4.25, 0.6, 'power3.out');
  // 5 · finished decant
  to({ spin: 0.45, h: 5.4 }, 5, 0.9);
  tl.to({}, { duration: 0.1 }, 5.9);

  /* Render ---------------------------------------------------------------- */
  let width = 0;
  let height = 0;

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
  }

  function frame() {
    // Keep the shot clear of the text: right of it on desktop, above it on mobile
    const narrow = width < 821;
    const usableW = isStatic ? 0.9 : narrow ? 0.85 : 0.45;
    const usableH = isStatic ? 0.9 : narrow ? 0.56 : 0.86;
    const offX = isStatic || narrow ? 0 : -width * 0.2;
    const offY = isStatic || !narrow ? 0 : height * 0.17;
    camera.setViewOffset(width, height, offX, offY, width, height);

    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
    const dist = Math.max(s.h / (tan * usableH), s.w / (tan * camera.aspect * usableW));
    camera.position.set(0, s.cy + dist * 0.09, dist);
    camera.lookAt(0, s.cy, 0);
  }

  function render() {
    bottle.position.x = s.bottleX;
    bottle.rotation.y = s.spin * (tl.time() < 3 ? 1 : 0);
    bottle.visible = s.bottleX > -6.9;
    bottleCap.position.set(s.bottleCap * 1.5, 2.8 + Math.sin(s.bottleCap * Math.PI / 2) * 1.4, 0);
    bottleCap.rotation.z = -s.bottleCap * 1.2;
    bottleCap.visible = tl.time() < 2.5;
    bottleCut.constant = s.bottleLevel;

    vial.position.x = s.vialX;
    vial.rotation.y = tl.time() > 3 ? s.spin : 0;
    vial.visible = s.vialX < 6.9;
    vialCut.constant = s.level;
    vialSurface.position.y = s.level;
    vialSurface.visible = s.level > V_FLOOR + 0.22 && s.level < 3.1;
    sprayer.position.y = s.pump * 5;
    sprayer.visible = s.pump < 0.99;
    vialCap.position.y = 3.2 + s.cap * 5;
    vialCap.visible = s.cap < 0.99;
    label.visible = s.label > 0.001;
    label.scale.x = s.label;
    label.material.opacity = s.label;

    syringe.position.set(s.sx, s.sy, 0);
    syringe.visible = s.sy < 8.9;
    const fill = s.dose * (BARREL - 0.35);
    dose.scale.y = Math.max(fill, 0.001);
    dose.position.y = NEEDLE + fill / 2;
    dose.visible = s.dose > 0.01;
    plunger.position.y = NEEDLE + fill;

    frame();
    renderer.render(scene, camera);
  }

  let active = 0;
  const show = (time) => {
    progress.style.transform = `scaleX(${time / STEPS})`;
    hint.classList.toggle('is-done', time >= STEPS - 1);
    const next = Math.min(STEPS - 1, Math.floor(time));
    if (next === active) return;
    steps[active].classList.remove('is-active');
    steps[next].classList.add('is-active');
    active = next;
  };

  resize();
  new ResizeObserver(() => { resize(); render(); }).observe(stage);

  if (isStatic) {
    tl.progress(1);
    render();
    return;
  }

  // Build shaders and upload textures now, not the first time each object shows up
  renderer.compile(scene, camera);
  for (const object of [bottleFront, label]) renderer.initTexture(object.material.map);

  // The scroll only sets where to go; the story walks there at its own pace
  const trigger = ScrollTrigger.create({ trigger: section, start: 'top top', end: 'bottom bottom' });
  let time = 0;
  gsap.ticker.add((_, deltaMs) => {
    const target = trigger.progress * STEPS;
    if (target === time) return;
    const dt = Math.min(deltaMs, 50) / 1000;
    const { top, bottom } = section.getBoundingClientRect();
    const visible = bottom > 0 && top < innerHeight;
    const eased = (target - time) * (1 - Math.exp(-dt * 8));
    time += visible ? gsap.utils.clamp(-MAX_SPEED * dt, MAX_SPEED * dt, eased) : target - time;
    if (Math.abs(target - time) < 0.001) time = target;
    tl.time(time);
    render();
    show(time);
  });
  render();
}

/* Canvas textures --------------------------------------------------------- */
function loadImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function texture(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function board(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  return { canvas, ctx };
}

function drawBottlePrint() {
  const { canvas, ctx } = board(680, 600);
  ctx.fillStyle = '#ffffff';
  ctx.font = '400 52px Jost';
  ctx.fillText('STRONGER WITH', 340, 130);
  ctx.font = '400 170px "Tenor Sans"';
  ctx.fillText('YOU', 340, 270);
  ctx.font = '400 46px Jost';
  ctx.fillText('POWERFULLY', 340, 405);
  ctx.font = '400 36px Jost';
  ctx.fillText('EMPORIO ARMANI', 340, 560);
  return canvas;
}

// Same layout as the printed label stuck on the real decants
function drawLabel(logo, photo) {
  const { canvas, ctx } = board(346, 1280);
  const panel = (inset, radius, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(inset, inset, 346 - inset * 2, 1280 - inset * 2, radius);
    ctx.fill();
  };
  panel(0, 26, '#f7f4ee');
  panel(22, 8, '#1c1210');

  if (photo) ctx.drawImage(cutout(photo, 560, 285, 400, 610), 68, 60, 210, 320);

  ctx.fillStyle = '#ffffff';
  ctx.font = '400 40px "Tenor Sans"';
  ctx.fillText('EMPORIO', 173, 480);
  ctx.fillText('ARMANI', 173, 528);
  ctx.font = '500 38px Jost';
  ['STRONGER', 'WITH YOU', 'POWERFULLY'].forEach((line, i) => ctx.fillText(line, 173, 640 + i * 52, 280));
  ctx.font = '400 30px Jost';
  ctx.fillText('@deleparfum', 173, 880);

  // Monogram only: the logo file also carries the wordmark below it.
  // Its strokes are hairlines, so stack it to keep them visible when small.
  if (logo) {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1]]) {
      ctx.drawImage(logo, 310, 180, 650, 685, 58 + dx, 950 + dy, 230, 242);
    }
  }
  return canvas;
}

// Crops the product photo and clears the white studio background around the bottle
function cutout(image, x, y, width, height) {
  const { canvas, ctx } = board(width, height);
  ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  const { data } = pixels;
  const seen = new Uint8Array(width * height);
  const stack = [];
  for (let i = 0; i < width; i++) stack.push(i, (height - 1) * width + i);
  for (let j = 0; j < height; j++) stack.push(j * width, j * width + width - 1);
  while (stack.length) {
    const p = stack.pop();
    if (seen[p]) continue;
    seen[p] = 1;
    const o = p * 4;
    if (Math.min(data[o], data[o + 1], data[o + 2]) < 244) continue;
    data[o + 3] = 0;
    if (p % width) stack.push(p - 1);
    if (p % width < width - 1) stack.push(p + 1);
    if (p >= width) stack.push(p - width);
    if (p < width * (height - 1)) stack.push(p + width);
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}
