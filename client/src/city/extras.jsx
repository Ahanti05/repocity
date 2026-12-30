// Things that live in the city besides buildings: weather, the drone and the camera for photos.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { FOG, WEATHER_FRAG, WEATHER_VERT } from './shaders.js';

const MOODS = {
  clear: { fog: FOG, mist: 0, dawn: 0 },
  rain: { fog: '#141b2e', mist: 0.0022, dawn: 0 },
  snow: { fog: '#27345a', mist: 0.0016, dawn: 0 },
  sunrise: { fog: '#7a4a4d', mist: 0.0003, dawn: 1 },
};

export function Weather({ kind, still, uniforms }) {
  const mood = MOODS[kind] ?? MOODS.clear;
  const fog = useMemo(() => new T.Color(mood.fog), [mood]);
  const storm = useRef({ next: 4, glow: 0 });
  const own = useMemo(() => ({ uTime: uniforms.uTime, uSize: uniforms.uSize, uSnow: { value: 0 }, uCam: { value: new T.Vector3() } }), [uniforms]);
  const material = useMemo(() => new T.ShaderMaterial({ vertexShader: WEATHER_VERT, fragmentShader: WEATHER_FRAG, uniforms: own, blending: T.AdditiveBlending, transparent: true, depthWrite: false }), [own]);
  const [rain, snow] = useMemo(() => {
    const drops = (count, ends) => {
      const g = new T.BufferGeometry();
      const seed = [];
      const pos = [];
      for (let i = 0; i < count; i++) {
        const s = [Math.random(), Math.random(), Math.random()];
        for (let e = 0; e < ends; e++) { seed.push(...s); pos.push(0, e, 0); }
      }
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('aDrop', new T.BufferAttribute(new Float32Array(seed), 3));
      return g;
    };
    return [drops(2600, 2), drops(2200, 1)];
  }, []);
  useEffect(() => () => { material.dispose(); rain.dispose(); snow.dispose(); }, [material, rain, snow]);
  useFrame(({ camera }, dt) => {
    const e = still ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 1.8);
    uniforms.uFog.value.lerp(fog, e);
    uniforms.uMist.value += (mood.mist - uniforms.uMist.value) * e;
    uniforms.uDawn.value += (mood.dawn - uniforms.uDawn.value) * e;
    own.uSnow.value = kind === 'snow' ? 1 : 0;
    own.uCam.value.copy(camera.position);
    // Soft, rare lightning. Never a fast flicker, and none at all with motion off.
    const s = storm.current;
    s.next -= dt;
    if (kind === 'rain' && !still && s.next < 0) { s.glow = 0.55; s.next = 9 + Math.random() * 10; }
    s.glow *= Math.exp(-dt * 2.6);
    uniforms.uFlash.value = kind === 'rain' && !still ? s.glow : 0;
  });
  if (still) return null;
  if (kind === 'rain') return <lineSegments geometry={rain} material={material} frustumCulled={false} />;
  if (kind === 'snow') return <points geometry={snow} material={material} frustumCulled={false} />;
  return null;
}

const arms = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
export function Drone({ ref, active, beam }) {
  const rotors = useRef([]);
  const shell = useRef();
  const cone = useMemo(() => new T.CylinderGeometry(9, 0.5, 170, 24, 1, true).translate(0, 85, 0), []);
  useFrame((_, dt) => {
    shell.current.visible = active();
    rotors.current.forEach((r, i) => { if (r) r.rotation.y += dt * 38 * (i % 2 ? 1 : -1); });
  });
  return (
    <group ref={ref}>
      <group ref={shell} visible={false}>
        <mesh><boxGeometry args={[1, 0.34, 1.5]} /><meshBasicMaterial color="#2a3657" /></mesh>
        <mesh position={[0, 0.2, 0]}><boxGeometry args={[0.62, 0.16, 0.9]} /><meshBasicMaterial color="#5a6c9c" /></mesh>
        <mesh position={[0, 0, -0.78]}><boxGeometry args={[0.6, 0.12, 0.06]} /><meshBasicMaterial color={[3, 2.4, 1.6]} toneMapped={false} /></mesh>
        <mesh position={[0, 0, 0.78]}><boxGeometry args={[0.7, 0.1, 0.06]} /><meshBasicMaterial color={[4, 0.5, 0.2]} toneMapped={false} /></mesh>
        {arms.map(([x, z], i) => (
          <group key={i}>
            <mesh position={[x * 0.62, 0.05, z * 0.62]} rotation-y={(x * z * Math.PI) / 4}><boxGeometry args={[0.1, 0.09, 1.1]} /><meshBasicMaterial color="#3a4a76" /></mesh>
            <mesh position={[x, 0.22, z]} ref={(m) => { rotors.current[i] = m; }}><boxGeometry args={[1.25, 0.02, 0.09]} /><meshBasicMaterial color="#b9c8ea" /></mesh>
            <mesh position={[x, 0.06, z]}><sphereGeometry args={[0.09, 8, 8]} /><meshBasicMaterial color={z < 0 ? [0.6, 3, 2.2] : [3, 0.9, 0.3]} toneMapped={false} /></mesh>
          </group>
        ))}
        <mesh geometry={cone} material={beam} scale={[0.5, 0.18, 0.5]} rotation={[-2.25, 0, 0]} position={[0, -0.1, -0.7]} />
      </group>
    </group>
  );
}

/** Copies the finished frame into a picture with the repo name on it. */
export function Photo({ plain, title, onDone }) {
  const { gl, scene, camera } = useThree();
  const done = useRef(false);
  useFrame(() => {
    if (plain) gl.render(scene, camera);
    if (done.current) return;
    done.current = true;
    const src = gl.domElement;
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const c = out.getContext('2d');
    c.drawImage(src, 0, 0);
    const u = Math.max(16, Math.min(out.width, out.height) / 26);
    const fade = c.createLinearGradient(0, out.height - u * 7, 0, out.height);
    fade.addColorStop(0, 'rgba(6,10,24,0)');
    fade.addColorStop(1, 'rgba(6,10,24,.9)');
    c.fillStyle = fade;
    c.fillRect(0, out.height - u * 7, out.width, u * 7);
    c.fillStyle = '#eaf1fb';
    c.font = `800 ${u * 2.1}px "Big Shoulders Display", sans-serif`;
    c.fillText(title, u * 1.4, out.height - u * 2.7, out.width - u * 3);
    c.fillStyle = '#ff9a4d';
    c.font = `600 ${u * 0.85}px Barlow, sans-serif`;
    c.fillText('Seen in RepoCity', u * 1.4, out.height - u * 1.3);
    out.toBlob((blob) => onDone(blob), 'image/png');
  }, 2);
  return null;
}
