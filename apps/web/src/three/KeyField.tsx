import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Bunny, type HopState } from './Bunny';
import { keycapGeometry, legendGeometry, legendTexture } from './keycap';

const PITCH = 1.1;

/** A coloured key with a legend. Everything else in the field is a blank key. */
export interface Pad {
  id: string;
  col: number;
  row: number;
  color: string;
  ink: string;
  legend: { text?: string; path?: string };
  /** Raised a little, for selected devices. */
  up?: boolean;
  faded?: boolean;
}

export interface FieldHop { from: string; to: string; key: number; carrying?: boolean }

interface Ripple { x: number; z: number; at: number; force: number }

function PadKey({ pad, x, z, geo, legend, press, onPick }: {
  pad: Pad; x: number; z: number; geo: THREE.BufferGeometry; legend: THREE.BufferGeometry;
  press: React.RefObject<Map<string, number>>; onPick?: (id: string) => void;
}) {
  const ref = useRef<THREE.Group>(null!);
  const body = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.42 }), []);
  const top = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), []);
  useEffect(() => {
    const t = legendTexture(pad.legend, pad.ink);
    top.map = t;
    top.needsUpdate = true;
    return () => t.dispose();
  }, [pad.legend.text, pad.legend.path, pad.ink, top]);
  const goal = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    goal.set(pad.color);
    body.color.lerp(goal, 1 - Math.exp(-dt * 8));
    top.opacity = THREE.MathUtils.damp(top.opacity, pad.faded ? 0.45 : 1, 8, dt);
    const p = press.current.get(pad.id) ?? 0;
    press.current.set(pad.id, Math.max(0, p - dt * 2.8));
    const y = (pad.up ? 0.24 : 0.1) - Math.sin(Math.min(1, p) * Math.PI) * 0.26;
    ref.current.position.y = THREE.MathUtils.damp(ref.current.position.y, y, 18, dt);
  });
  return (
    <group ref={ref} position={[x, 0, z]}
      onPointerDown={onPick && ((e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); press.current.set(pad.id, 1); onPick(pad.id); })}
      onPointerOver={onPick && (() => { document.body.style.cursor = 'pointer'; })}
      onPointerOut={onPick && (() => { document.body.style.cursor = ''; })}>
      <mesh geometry={geo} material={body} />
      <mesh geometry={legend} material={top} />
    </group>
  );
}

/**
 * A patch of keyboard that reacts to the rabbit. Used on the landing page
 * (C and V) and in the app (one key per device).
 */
export function KeyField({ cols, rows, pads, hop, home, base, shade, onPick, onLand, still, fit = 1, pitch = 48, fog, look = [0, 0] }: {
  cols: number; rows: number; pads: Pad[]; hop: FieldHop | null;
  /** Where the rabbit rests when nothing is moving. */
  home: string;
  base: string; shade: string;
  onPick?: (id: string) => void; onLand?: (id: string) => void; still?: boolean;
  /** How many columns must stay visible, for narrow screens. */
  fit?: number;
  /** Camera height above the field, in degrees. */
  pitch?: number;
  /** Colour the far rows dissolve into. */
  fog?: string;
  /** Column and row offset the camera is centred on. */
  look?: [number, number];
}) {
  const geo = useMemo(() => keycapGeometry(), []);
  const blankGeo = useMemo(() => keycapGeometry(24), []);
  const legend = useMemo(legendGeometry, []);
  const blanks = useRef<THREE.InstancedMesh>(null!);
  const tilt = useRef<THREE.Group>(null!);
  const press = useRef(new Map<string, number>());
  const ripples = useRef<Ripple[]>([]);
  const time = useRef(0);
  const { camera, size, scene } = useThree();

  const at = (col: number, row: number) => [(col - (cols - 1) / 2) * PITCH, (row - (rows - 1) / 2) * PITCH] as const;
  const padPos = (id: string) => {
    const p = pads.find((q) => q.id === id) ?? pads[0];
    const [x, z] = p ? at(p.col, p.row) : [0, 0];
    return new THREE.Vector3(x, p?.up ? 0.56 : 0.42, z);
  };
  const state = useRef<HopState>({ from: padPos(home), to: padPos(home), t: -1, carrying: false });
  const landing = useRef(home);

  const cells = useMemo(() => {
    const used = new Set(pads.map((p) => `${p.col},${p.row}`));
    const out: { x: number; z: number; phase: number }[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (used.has(`${c},${r}`)) continue;
      const [x, z] = at(c, r);
      out.push({ x, z, phase: Math.sin(c * 12.9898 + r * 78.233) * 3 });
    }
    return out;
  }, [cols, rows, pads.map((p) => `${p.id}:${p.col},${p.row}`).join()]);

  // Alternate two close shades so the field reads as separate keys.
  useEffect(() => {
    const a = new THREE.Color(base), b = new THREE.Color(shade), c = new THREE.Color();
    cells.forEach((cell, i) => blanks.current.setColorAt(i, c.copy(a).lerp(b, (Math.sin(cell.phase) + 1) / 2)));
    if (blanks.current.instanceColor) blanks.current.instanceColor.needsUpdate = true;
  }, [cells, base, shade]);

  useEffect(() => {
    if (!hop) return;
    const s = state.current;
    s.from.copy(padPos(hop.from));
    s.to.copy(padPos(hop.to));
    s.carrying = !!hop.carrying;
    s.t = 0;
    landing.current = hop.to;
    press.current.set(hop.from, 1);
  }, [hop?.key]);

  // Follow the resting key when the layout or selection changes.
  useEffect(() => {
    if (state.current.t < 0) { landing.current = home; state.current.to.copy(padPos(home)); }
  }, [home, pads]);

  // Pull the camera back on narrow screens until `fit` columns are visible.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * (size.width / size.height);
    const dist = Math.max(5.4, (fit * PITCH) / 2 / half + 0.9);
    const a = THREE.MathUtils.degToRad(pitch), x = look[0] * PITCH, z = look[1] * PITCH;
    cam.position.set(x, dist * Math.sin(a), z + dist * Math.cos(a));
    cam.lookAt(x, 0.25, z);
    cam.updateProjectionMatrix();
    scene.fog = fog ? new THREE.Fog(fog, dist * 1.12, dist * 1.75) : null;
  }, [camera, scene, size.width, size.height, fit, pitch, fog, look[0], look[1]]);

  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame(({ pointer }, dt) => {
    time.current += dt;
    const now = time.current;
    ripples.current = ripples.current.filter((r) => now - r.at < 2.2);
    cells.forEach((c, i) => {
      let y = still ? 0 : Math.sin(now * 0.9 + c.phase + c.x * 0.5) * 0.035;
      for (const r of ripples.current) {
        const front = Math.hypot(c.x - r.x, c.z - r.z) - (now - r.at) * 5.2;
        y -= Math.exp(-front * front * 1.6) * r.force * (1 - (now - r.at) / 2.2);
      }
      blanks.current.setMatrixAt(i, m.makeTranslation(c.x, y, c.z));
    });
    blanks.current.instanceMatrix.needsUpdate = true;
    if (!still) {
      tilt.current.rotation.y = THREE.MathUtils.damp(tilt.current.rotation.y, pointer.x * 0.1, 3, dt);
      tilt.current.rotation.x = THREE.MathUtils.damp(tilt.current.rotation.x, -pointer.y * 0.045, 3, dt);
    }
  });

  return (
    <>
      <hemisphereLight args={['#ffffff', shade, 1.5]} />
      <directionalLight position={[-3.5, 7, 3]} intensity={2.1} />
      <directionalLight position={[5, 3, -4]} intensity={0.9} color="#9FB0FF" />
      <group ref={tilt}>
        <instancedMesh key={cells.length} ref={blanks} args={[blankGeo, undefined, cells.length]} frustumCulled={false}
          onPointerDown={(e) => { e.stopPropagation(); const p = tilt.current.worldToLocal(e.point.clone()); ripples.current.push({ x: p.x, z: p.z, at: time.current, force: 0.24 }); }}>
          <meshStandardMaterial roughness={0.6} />
        </instancedMesh>
        {pads.map((p) => {
          const [x, z] = at(p.col, p.row);
          return <PadKey key={p.id} pad={p} x={x} z={z} geo={geo} legend={legend} press={press} onPick={onPick} />;
        })}
        <Bunny state={state} still={still} onLand={() => {
          const { x, z } = state.current.to;
          press.current.set(landing.current, 1);
          ripples.current.push({ x, z, at: time.current, force: 0.34 });
          state.current.carrying = false;
          onLand?.(landing.current);
        }} />
      </group>
    </>
  );
}
