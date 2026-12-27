import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { boltGeometry } from './keycap';

export interface HopState {
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Seconds since the hop began. Negative while resting. */
  t: number;
  /** Carrying a note, shown as a small card on its back. */
  carrying: boolean;
}

const HOP = 0.62;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** The mascot. All motion is driven from `state`, so scenes stay in control. */
export function Bunny({ state, onLand, still }: {
  state: React.RefObject<HopState>; onLand?: () => void; still?: boolean;
}) {
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const ears = useRef<THREE.Group>(null!);
  const note = useRef<THREE.Mesh>(null!);
  const eyes = useRef<THREE.Group>(null!);
  const heading = useRef(0);
  const settle = useRef(0);
  const bolt = useMemo(boltGeometry, []);
  const fur = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, emissive: '#cdd5ff', emissiveIntensity: 0.22 }), []);
  const volt = useMemo(() => new THREE.MeshStandardMaterial({ color: '#FFD91A', roughness: 0.45, emissive: '#FFB800', emissiveIntensity: 0.22 }), []);
  const ink = useMemo(() => new THREE.MeshStandardMaterial({ color: '#0A0D2C', roughness: 0.25 }), []);

  useFrame(({ clock }, dt) => {
    const s = state.current;
    const now = clock.elapsedTime;
    let squash = 0;
    let lift = 0;

    if (s.t >= 0) {
      s.t += Math.min(dt, 0.05);
      const p = Math.min(1, s.t / HOP);
      const far = s.from.distanceTo(s.to);
      root.current.position.lerpVectors(s.from, s.to, ease(p));
      lift = Math.sin(p * Math.PI) * (0.75 + far * 0.32);
      squash = Math.cos(p * Math.PI * 2) * -0.16; // tucked, stretched, tucked
      heading.current = Math.atan2(s.to.x - s.from.x, s.to.z - s.from.z);
      if (p >= 1) { s.t = -1; settle.current = 1; onLand?.(); }
    } else {
      root.current.position.copy(s.to);
      settle.current = Math.max(0, settle.current - dt * 2.6);
      squash = Math.sin(settle.current * 9) * settle.current * 0.22 + (still ? 0 : Math.sin(now * 2.4) * 0.018);
      heading.current = THREE.MathUtils.damp(heading.current, 0, 4, dt); // turn back to face you
    }
    root.current.position.y += lift;
    root.current.rotation.y = THREE.MathUtils.damp(root.current.rotation.y, heading.current * 0.85, 12, dt);
    body.current.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
    ears.current.rotation.x = THREE.MathUtils.damp(ears.current.rotation.x, s.t >= 0 ? -0.75 : still ? 0 : Math.sin(now * 1.7) * 0.05, 9, dt);
    eyes.current.scale.y = !still && now % 3.7 < 0.11 ? 0.1 : 1;
    const shown = s.carrying ? 1 : 0;
    note.current.scale.setScalar(THREE.MathUtils.damp(note.current.scale.x, shown, 14, dt));
    note.current.visible = note.current.scale.x > 0.02;
  });

  return (
    <group ref={root} scale={1.22}>
      <group ref={body}>
        <mesh material={fur} position={[0, 0.27, -0.04]} scale={[0.3, 0.28, 0.33]}><sphereGeometry args={[1, 28, 20]} /></mesh>
        <mesh material={fur} position={[0, 0.27, -0.38]}><sphereGeometry args={[0.095, 14, 10]} /></mesh>
        {[-1, 1].map((x) => (
          <mesh key={x} material={fur} position={[x * 0.17, 0.05, 0.17]} scale={[0.09, 0.055, 0.15]}><sphereGeometry args={[1, 14, 10]} /></mesh>
        ))}
        <group position={[0, 0.62, 0.14]}>
          <mesh material={fur} scale={[0.29, 0.255, 0.26]}><sphereGeometry args={[1, 30, 22]} /></mesh>
          <group ref={eyes}>
            {[-1, 1].map((x) => <mesh key={x} material={ink} position={[x * 0.115, 0.035, 0.225]}><sphereGeometry args={[0.037, 12, 10]} /></mesh>)}
          </group>
          <mesh material={ink} position={[0, -0.045, 0.256]} scale={[1.3, 0.8, 0.6]}><sphereGeometry args={[0.022, 10, 8]} /></mesh>
          <group ref={ears} position={[0, 0.17, -0.02]}>
            <mesh geometry={bolt} material={volt} position={[0.12, 0, 0]} rotation={[0, 0, 0.04]} scale={0.74} />
            <mesh geometry={bolt} material={volt} position={[-0.12, 0, 0]} rotation={[0, Math.PI, 0.04]} scale={0.74} />
          </group>
        </group>
        <mesh ref={note} position={[0, 0.6, -0.26]} rotation={[-0.5, 0, 0.08]} scale={0}>
          <boxGeometry args={[0.46, 0.34, 0.025]} />
          <meshStandardMaterial color="#FFD91A" roughness={0.8} emissive="#FFD91A" emissiveIntensity={0.3} />
        </mesh>
      </group>
    </group>
  );
}
