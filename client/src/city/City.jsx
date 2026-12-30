import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as T from 'three';
import { layoutCity, stateAt, heightFor, maxChanges, kindOf, pickBox, tourPath, slideMove, nearestBox } from '../../../shared/core.js';
import { extOf } from '../../../shared/insights.js';
import * as S from './shaders.js';
import { Drone, Photo, Weather } from './extras.jsx';

const GLOW = { blending: T.AdditiveBlending, transparent: true, depthWrite: false };
const boxShape = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

function instanced(count, attributes) {
  const g = new T.InstancedBufferGeometry();
  g.index = boxShape.index;
  g.setAttribute('position', boxShape.attributes.position);
  g.setAttribute('normal', boxShape.attributes.normal);
  g.instanceCount = count;
  for (const [name, [data, size]] of Object.entries(attributes)) g.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(data), size));
  return g;
}

function carGeometry(districts) {
  const roads = [{ x: -103, z: -103, w: 206, d: 206 }, ...districts.filter((d) => d.depth === 0 && Math.min(d.w, d.d) > 5)
    .map((d) => ({ x: d.x - 1, z: d.z - 1, w: d.w + 2, d: d.d + 2 }))];
  const rect = [];
  const car = [];
  for (const r of roads) {
    const cars = Math.min(46, Math.ceil((r.w + r.d) / 7));
    for (let c = 0; c < cars; c++) {
      const out = c % 2 ? 0 : 0.7;
      for (let tail = 0; tail < 7; tail++) {
        rect.push(r.x - out, r.z - out, r.w + 2 * out, r.d + 2 * out);
        car.push((c * 0.618) % 1, (5 + ((c * 7.3) % 6)) * (c % 2 ? 1 : -1), tail);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(car.length), 3));
  g.setAttribute('aRect', new T.BufferAttribute(new Float32Array(rect), 4));
  g.setAttribute('aCar', new T.BufferAttribute(new Float32Array(car), 3));
  return g;
}

/** Turns an analysed repo into plots and ready-to-draw shapes. All buildings are one draw call. */
function buildModel(city) {
  const { plots, districts } = layoutCity(city.files);
  const tint = new T.Color();
  const buildings = instanced(plots.length, {
    aPlot: [plots.flatMap((p) => [p.x, p.z, p.w, p.d]), 4],
    aTint: [city.files.flatMap((f) => tint.set(S.KIND_COLORS[kindOf(f.path)]).toArray()), 3],
    aMeta: [plots.flatMap((p, i) => [p.y, (i * 0.618) % 1, i]), 3],
    aLive: [new Float32Array(plots.length * 3), 3],
    aShow: [new Float32Array(plots.length).fill(1), 1],
  });
  buildings.attributes.aLive.setUsage(T.DynamicDrawUsage);
  const plates = instanced(districts.length, {
    aRect: [districts.flatMap((d) => [d.x + d.w / 2, d.z + d.d / 2, d.w, d.d]), 4],
    aDepth: [districts.map((d) => d.depth), 1],
  });
  return { plots, districts, buildings, plates, cars: carGeometry(districts), max: maxChanges(city), goal: new Float32Array(plots.length * 2) };
}

function linkGeometry(links, city, model) {
  const at = new Map(city.files.map((f, i) => [f.path, i]));
  const position = [];
  const link = [];
  const steps = 22;
  const top = (i) => new T.Vector3(model.plots[i].x, model.plots[i].y + model.goal[i * 2] + 0.3, model.plots[i].z);
  for (const [from, to] of links.slice(0, 900)) {
    const [a, b] = [at.get(from), at.get(to)];
    if (a === undefined || b === undefined || !model.goal[a * 2] || !model.goal[b * 2]) continue;
    const [p, q] = [top(a), top(b)];
    const mid = p.clone().lerp(q, 0.5);
    mid.y = Math.max(p.y, q.y) + 5 + p.distanceTo(q) * 0.32;
    const pts = new T.QuadraticBezierCurve3(p, mid, q).getPoints(steps);
    for (let i = 0; i < steps; i++) {
      for (const k of [i, i + 1]) { position.push(...pts[k].toArray()); link.push(a, b, k / steps); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('aLink', new T.BufferAttribute(new Float32Array(link), 3));
  return g;
}

function useMaterials() {
  const uniforms = useMemo(() => ({ uTime: { value: 20 }, uPick: { value: -1 }, uSize: { value: 800 }, uHover: { value: -1 },
    uFog: { value: new T.Color(S.FOG) }, uMist: { value: 0 }, uDawn: { value: 0 }, uFlash: { value: 0 },
  }), []);
  const materials = useMemo(() => {
    const make = (vertexShader, fragmentShader, extra) => new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...extra });
    return {
      building: make(S.BUILDING_VERT, S.BUILDING_FRAG), beam: make(S.BEAM_VERT, S.BEAM_FRAG, GLOW), plate: make(S.PLATE_VERT, S.PLATE_FRAG),
      ground: make(S.WORLD_VERT, S.GROUND_FRAG), sky: make(S.SKY_VERT, S.SKY_FRAG, { side: T.BackSide, depthWrite: false, depthTest: false }),
      car: make(S.CAR_VERT, S.CAR_FRAG, GLOW), link: make(S.LINK_VERT, S.LINK_FRAG, GLOW), lamp: make(S.LAMP_VERT, S.LAMP_FRAG, { ...GLOW, side: T.DoubleSide }),
    };
  }, [uniforms]);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  return { uniforms, materials };
}

function Lamps({ material, time }) {
  const group = useRef();
  const cone = useMemo(() => new T.CylinderGeometry(9, 0.5, 170, 24, 1, true).translate(0, 85, 0), []);
  useFrame(() => group.current.children.forEach((m, i) => m.rotation.set(0.42 * Math.sin(time.value * 0.21 + i * 2), 0, 0.42 * Math.cos(time.value * 0.17 + i))));
  return (
    <group ref={group}>
      {[[-118, -108], [122, -96], [-108, 124]].map(([x, z]) => <mesh key={x} position={[x, 0, z]} geometry={cone} material={material} />)}
    </group>
  );
}

function Scene({ city, moment, picked, filter, links, still, idle, signs, onPick, onHover, onTour, onDrone, onNear, api, director, weather = 'clear' }) {
  const { camera, gl, size, viewport } = useThree();
  const model = useMemo(() => buildModel(city), [city]);
  const { uniforms, materials } = useMaterials();
  const controls = useRef();
  const move = useRef({ keys: new Set(), stick: { x: 0, y: 0 }, tour: null, flight: null, drone: null, near: -1, boxes: [] }).current;
  const droneRef = useRef();
  const seen = useRef({ model: null, moment: -1 });
  const live = model.buildings.attributes.aLive;
  const [spin, setSpin] = useState(true);

  useEffect(() => () => [model.buildings, model.plates, model.cars].forEach((g) => g.dispose()), [model]);

  // One moment of history: set the target height and heat of each building, then let the frame loop get there.
  useEffect(() => {
    const jump = still || (seen.current.model === model && Math.abs(moment - seen.current.moment) > 1);
    seen.current = { model, moment };
    stateAt(city, moment).forEach((s, i) => {
      model.goal[i * 2] = s.exists ? heightFor(s.size) : 0;
      model.goal[i * 2 + 1] = s.exists ? Math.min(1, (s.changes / model.max) ** 1.35) : 0;
      live.array[i * 3 + 2] = !jump && s.exists && s.touched ? 1 : 0;
      if (still) { live.array[i * 3] = model.goal[i * 2]; live.array[i * 3 + 1] = model.goal[i * 2 + 1]; }
    });
    live.needsUpdate = true;
  }, [city, model, moment, still, live]);

  useEffect(() => {
    const [type, value] = filter ? filter.split(':') : [];
    const show = model.buildings.attributes.aShow;
    city.files.forEach((f, i) => { show.array[i] = !type || (type === 'kind' ? kindOf(f.path) : extOf(f.path)) === value ? 1 : 0; });
    show.needsUpdate = true;
  }, [city, model, filter]);

  const linkShape = useMemo(() => (links?.length ? linkGeometry(links, city, model) : null), [links, city, model, moment]);
  useEffect(() => () => linkShape?.dispose(), [linkShape]);
  useEffect(() => { uniforms.uPick.value = picked; }, [picked, uniforms]);
  useEffect(() => {
    uniforms.uSize.value = (size.height * viewport.dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }, [size, viewport.dpr, camera, uniforms]);

  // Keeps the city in the free space: right of the text on the start page, left of the file panel elsewhere.
  useEffect(() => {
    const { width: w, height: h } = size;
    if (idle) camera.setViewOffset(w, h, w > 860 ? -w * 0.17 : 0, w > 860 ? 0 : h * 0.1, w, h);
    else camera.setViewOffset(w, h, w >= 1024 ? 168 : 0, 48, w, h);
  }, [idle, size, camera]);

  const actions = useMemo(() => {
    const flyTo = (position, target, jump) => {
      actions.stopTour();
      if (jump) { move.flight = null; camera.position.copy(position); controls.current?.target.copy(target); } else {
        move.flight = { t: 0, p0: camera.position.clone(), t0: controls.current.target.clone(), p1: position, t1: target };
      }
    };
    return {
      keys: move.keys,
      home(jump = still) {
        const far = camera.aspect < 0.8 ? 1.5 : 1;
        flyTo(new T.Vector3(132 * far, 72 * far, 158 * far), new T.Vector3(0, camera.aspect < 0.8 ? 6 : 10, 0), jump);
        setSpin(true);
      },
      visit(index) {
        const p = model.plots[index];
        const h = model.goal[index * 2];
        const away = new T.Vector3(p.x, 0, p.z);
        if (away.length() < 1) away.set(1, 0, 1);
        away.normalize().multiplyScalar(24 + h * 0.6).applyAxisAngle(new T.Vector3(0, 1, 0), 0.5);
        setSpin(false);
        flyTo(new T.Vector3(p.x + away.x, p.y + h + 20, p.z + away.z), new T.Vector3(p.x, p.y + h * 0.6, p.z), still);
      },
      startTour() {
        actions.stopDrone();
        const boxes = model.plots.map((p, i) => ({ ...p, h: model.goal[i * 2] }));
        const curve = new T.CatmullRomCurve3(tourPath(boxes).map((p) => new T.Vector3(p.x, p.y, p.z)), true);
        move.flight = null;
        move.tour = { curve, t: 0, ease: 0 };
        controls.current.enabled = false;
        setSpin(false);
        onTour?.(true);
      },
      startDrone() {
        actions.stopTour();
        move.flight = null;
        move.boxes = model.plots.map((p, i) => ({ ...p, h: model.goal[i * 2] }));
        const ahead = camera.getWorldDirection(new T.Vector3()).setY(0).normalize();
        const at = slideMove({ x: 0, y: 60, z: 112 }, { x: 0, y: 16, z: 112 }, move.boxes);
        move.drone = { ...at, yaw: idle ? Math.atan2(-ahead.x, -ahead.z) : 0, speed: 0, turn: 0, lift: 0 };
        move.near = -1;
        controls.current.enabled = false;
        setSpin(false);
        onDrone?.(true);
      },
      stopDrone() {
        if (!move.drone) return;
        const d = move.drone;
        move.drone = null;
        move.stick.x = 0; move.stick.y = 0;
        controls.current.enabled = true;
        controls.current.target.set(d.x, d.y, d.z);
        uniforms.uHover.value = -1;
        onNear?.(-1);
        onDrone?.(false);
      },
      stick: move.stick,
      stopTour() {
        actions.stopDrone();
        if (!move.tour) return;
        move.tour = null;
        controls.current.enabled = true;
        const t = controls.current.target.copy(camera.position).add(camera.getWorldDirection(new T.Vector3()).multiplyScalar(45));
        t.y = Math.max(0, t.y);
        onTour?.(false);
      },
      takeControl() { setSpin(false); move.flight = null; actions.stopTour(); },
    };
  }, [model, camera, still, move, onTour, onDrone, onNear, idle, uniforms]);
  useImperativeHandle(api, () => actions, [actions]);
  useEffect(() => { actions.home(true); }, [model]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (idle) return undefined;
    const el = gl.domElement;
    let down = null;
    let waiting = 0;
    const at = (e) => {
      const r = el.getBoundingClientRect();
      const v = new T.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      return pickBox(camera.position.toArray(), v.toArray(), model.plots.map((p, i) => ({ ...p, h: live.array[i * 3] })));
    };
    const hover = (e) => {
      if (e.pointerType !== 'mouse' || waiting) return;
      waiting = requestAnimationFrame(() => {
        waiting = 0;
        if (move.drone) return;
        const i = e.buttons || move.tour ? -1 : at(e);
        uniforms.uHover.value = i;
        el.style.cursor = i >= 0 ? 'pointer' : 'grab';
        const r = el.getBoundingClientRect();
        onHover?.(i, e.clientX - r.left, e.clientY - r.top);
      });
    };
    const leave = () => { if (!move.drone) uniforms.uHover.value = -1; onHover?.(-1); };
    const press = (e) => { down = [e.clientX, e.clientY]; if (!move.drone) actions.takeControl(); };
    const release = (e) => {
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) {
        onPick?.(at(e));
      }
      down = null;
    };
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    const wheel = () => { if (!move.drone) actions.takeControl(); };
    el.addEventListener('wheel', wheel, { passive: true });
    el.addEventListener('pointermove', hover);
    el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointerdown', press); el.removeEventListener('pointerup', release); el.removeEventListener('wheel', wheel); el.removeEventListener('pointermove', hover); el.removeEventListener('pointerleave', leave); cancelAnimationFrame(waiting); };
  }, [gl, camera, model, live, actions, onPick, onHover, idle, move, uniforms]);

  // The start page moves the camera between these views while you scroll.
  const views = useMemo(() => {
    if (!director) return null;
    const last = stateAt(city, city.snapshots.length - 1);
    const boxes = model.plots.map((p, i) => ({ ...p, h: heightFor(last[i].exists ? last[i].size : -1) }));
    const heat = last.map((s, i) => (s.exists && kindOf(city.files[i].path) === 'code' ? s.changes : -1));
    const hot = heat.indexOf(Math.max(...heat));
    const h = boxes[hot];
    const away = new T.Vector3(h.x, 0, h.z).normalize().multiplyScalar(42).applyAxisAngle(new T.Vector3(0, 1, 0), 0.6);
    const low = tourPath(boxes).filter((p) => Math.hypot(p.x, p.z) > 100).reduce((b, p) => (p.y < b.y ? p : b));
    const v = (x, y, z) => new T.Vector3(x, y, z);
    return [
      [v(132, 72, 158), v(0, 10, 0)], [v(-150, 44, 128), v(0, 12, 0)], [v(h.x + away.x, h.h + 14, h.z + away.z), v(h.x, h.h * 0.6, h.z)],
      [v(30, 168, 96), v(0, 0, 0)], [v(low.x * 1.12, low.y + 5, low.z * 1.12), v(0, 13, 0)],
    ];
  }, [director, model, city]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    if (!still) uniforms.uTime.value += dt;

    if (move.drone) flyDrone(dt);
    else if (move.keys.size) {
      actions.takeControl();
      const k = (a, b) => Number(move.keys.has(a)) - Number(move.keys.has(b));
      const ahead = camera.getWorldDirection(new T.Vector3()).setY(0).normalize();
      const side = new T.Vector3(-ahead.z, 0, ahead.x);
      const step = ahead.multiplyScalar(k('forward', 'back')).addScaledVector(side, k('right', 'left'));
      step.y = k('up', 'down');
      step.multiplyScalar(48 * dt);
      step.y = Math.max(step.y, 2 - camera.position.y);
      const next = camera.position.clone().add(step);
      if (Math.hypot(next.x, next.z) < 380 && next.y < 320) { camera.position.copy(next); controls.current.target.add(step); }
    }

    const a = live.array;
    const ease = 1 - Math.exp(-dt * 4.5);
    let moving = false;
    for (let i = 0; i < model.plots.length; i++) {
      const dh = model.goal[i * 2] - a[i * 3];
      const dc = model.goal[i * 2 + 1] - a[i * 3 + 1];
      if (Math.abs(dh) > 0.005 || Math.abs(dc) > 0.002 || a[i * 3 + 2] > 0) {
        a[i * 3] += dh * ease;
        a[i * 3 + 1] += dc * ease;
        a[i * 3 + 2] = Math.max(0, a[i * 3 + 2] - dt * 1.1);
        moving = true;
      }
    }
    if (moving) live.needsUpdate = true;

    const c = controls.current;
    if (views) {
      const s = still ? 0 : T.MathUtils.clamp(director.current.progress, 0, views.length - 1);
      const i = Math.min(views.length - 2, Math.floor(s));
      const f = T.MathUtils.smootherstep(s - i, 0.12, 0.88);
      const far = camera.aspect < 0.8 ? 1.35 : 1;
      const p = views[i][0].clone().lerp(views[i + 1][0], f).multiplyScalar(far);
      const t = views[i][1].clone().lerp(views[i + 1][1], f);
      if (!still) {
        // A slow drift, plus a small lean towards the pointer.
        const side = new T.Vector3(-(p.z - t.z), 0, p.x - t.x).normalize();
        p.addScaledVector(side, Math.sin(uniforms.uTime.value * 0.13) * 7 + director.current.x * -9);
        p.y += director.current.y * 6;
      }
      const e = still ? 1 : 1 - Math.exp(-dt * 3.2);
      camera.position.lerp(p, e);
      c.target.lerp(t, e);
      camera.lookAt(c.target);
    } else if (move.drone) {
      const d = move.drone;
      const back = new T.Vector3(Math.sin(d.yaw), 0, Math.cos(d.yaw));
      const e = 1 - Math.exp(-dt * 5);
      camera.position.lerp(new T.Vector3(d.x, d.y + 3.6, d.z).addScaledVector(back, 11), e);
      c.target.lerp(new T.Vector3(d.x, d.y + 1, d.z).addScaledVector(back, -8), Math.min(1, e * 1.6));
      camera.lookAt(c.target);
    } else if (move.tour) {
      const t = move.tour;
      t.t = (t.t + dt / 75) % 1;
      t.ease = Math.min(1, t.ease + dt / 2.5);
      const look = t.curve.getPointAt((t.t + 0.045) % 1).lerp(new T.Vector3(0, 6, 0), 0.38);
      const e = t.ease >= 1 ? 1 - Math.exp(-dt * 6) : (1 - Math.exp(-dt * 2)) * t.ease;
      camera.position.lerp(t.curve.getPointAt(t.t), e);
      c.target.lerp(look, Math.min(1, e * 0.8));
      camera.lookAt(c.target);
    } else if (move.flight) {
      const f = move.flight;
      f.t = Math.min(1, f.t + dt / 1.7);
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (2 - 2 * f.t) ** 3 / 2;
      camera.position.lerpVectors(f.p0, f.p1, e);
      c.target.lerpVectors(f.t0, f.t1, e);
      if (f.t === 1) move.flight = null;
    }
    placeSigns();
  });

  function flyDrone(dt) {
    const d = move.drone;
    const k = (a, b) => Number(move.keys.has(a)) - Number(move.keys.has(b));
    const push = T.MathUtils.clamp(k('forward', 'back') + move.stick.y, -1, 1);
    const turn = T.MathUtils.clamp(k('left', 'right') - move.stick.x, -1, 1);
    const ease = 1 - Math.exp(-dt * 3);
    d.speed += (push * (move.keys.has('boost') ? 52 : 27) - d.speed) * ease;
    d.turn += (turn - d.turn) * ease * 1.6;
    d.lift += (k('up', 'down') * 16 - d.lift) * ease;
    d.yaw += d.turn * dt * 1.7;
    const next = { x: d.x - Math.sin(d.yaw) * d.speed * dt, y: Math.min(120, d.y + d.lift * dt), z: d.z - Math.cos(d.yaw) * d.speed * dt };
    if (Math.hypot(next.x, next.z) > 240) { next.x = d.x; next.z = d.z; }
    Object.assign(d, slideMove(d, next, move.boxes));
    const g = droneRef.current;
    if (g) {
      g.position.set(d.x, d.y + (still ? 0 : Math.sin(uniforms.uTime.value * 2.4) * 0.12), d.z);
      g.rotation.set(-d.speed * 0.011, d.yaw, d.turn * 0.38, 'YXZ');
    }
    const near = nearestBox(d, move.boxes);
    if (near !== move.near) { move.near = near; uniforms.uHover.value = near; onNear?.(near); }
  }

  function placeSigns() {
    const taken = [];
    for (const el of signs?.current?.children ?? []) {
      const d = model.districts[el.dataset.i];
      const v = d && new T.Vector3(d.x + d.w / 2, 0.5, d.z + d.d);
      const far = v ? v.distanceTo(camera.position) : 0;
      v?.project(camera);
      const x = v && ((v.x + 1) / 2) * size.width - el.offsetWidth / 2;
      const y = v && ((1 - v.y) / 2) * size.height;
      const hide = !v || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || far > 430
        || taken.some((t) => Math.abs(t.y - y) < 30 && x < t.x + t.w + 8 && t.x < x + el.offsetWidth + 8);
      el.style.visibility = hide ? 'hidden' : 'visible';
      if (hide) continue;
      taken.push({ x, y, w: el.offsetWidth });
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  return (
    <>
      <mesh material={materials.sky} renderOrder={-2} frustumCulled={false}><sphereGeometry args={[900, 48, 32]} /></mesh>
      <mesh material={materials.ground} rotation-x={-Math.PI / 2} position-y={-0.05}><planeGeometry args={[1600, 1600]} /></mesh>
      <mesh geometry={model.plates} material={materials.plate} frustumCulled={false} />
      <mesh geometry={model.buildings} material={materials.building} frustumCulled={false} />
      <mesh geometry={model.buildings} material={materials.beam} frustumCulled={false} />
      <points geometry={model.cars} material={materials.car} frustumCulled={false} />
      {linkShape && <lineSegments geometry={linkShape} material={materials.link} frustumCulled={false} />}
      <Lamps material={materials.lamp} time={uniforms.uTime} />
      <Drone ref={droneRef} active={() => Boolean(move.drone)} beam={materials.lamp} />
      <Weather kind={weather} still={still} uniforms={uniforms} />
      <OrbitControls ref={controls} makeDefault enabled={!idle} enableDamping={!still} dampingFactor={0.06} maxPolarAngle={1.5} minDistance={8} maxDistance={430}
        autoRotate={spin && !still && !director} autoRotateSpeed={0.45} zoomSpeed={0.8} />
    </>
  );
}

export default function City({ city, idle = false, label, photo, onPhoto, ...rest }) {
  const signs = useRef();
  const small = innerWidth < 860;
  const best = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
  const [dpr, setDpr] = useState(best);
  const [glow, setGlow] = useState(true);
  const model = useMemo(() => layoutCity(city.files).districts, [city]);
  const names = useMemo(() => model.map((d, i) => ({ ...d, i })).filter((d) => d.depth === 0).sort((a, b) => b.files - a.files).slice(0, small ? 5 : 9), [model, small]);
  const slower = () => { if (dpr > 0.8) setDpr(Math.max(0.75, dpr * 0.75)); else setGlow(false); };
  return (
    <div className="absolute inset-0" role={idle ? undefined : 'application'} aria-label={label} aria-hidden={idle || undefined} tabIndex={idle ? undefined : 0} data-city>
      <Canvas dpr={dpr} gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: T.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
        camera={{ fov: 48, near: 0.5, far: 1400, position: [118, 74, 142] }} style={{ touchAction: idle ? 'auto' : 'none' }}>
        <PerformanceMonitor bounds={() => [28, 200]} onDecline={slower}>
          <Scene city={city} idle={idle} signs={signs} {...rest} />
        </PerformanceMonitor>
        {glow && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.42} luminanceSmoothing={0.3} radius={0.7} />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          </EffectComposer>
        )}
        {photo && <Photo plain={!glow} title={city.repo} onDone={onPhoto} />}
      </Canvas>
      {!idle && <div ref={signs} className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">{names.map((d) => <span key={d.path} className="sign" data-i={d.i}>{d.name}</span>)}</div>}
    </div>
  );
}
