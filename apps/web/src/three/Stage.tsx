import { Canvas } from '@react-three/fiber';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';

/** Devices without WebGL simply do not get the 3D layer. */
class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() { return this.state.broken ? null : this.props.children; }
}

/** Canvas that sleeps when scrolled away or hidden, to save battery. */
export default function Stage({ children, still, label }: { children: ReactNode; still?: boolean; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e!.isIntersecting), { rootMargin: '80px' });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className="stage" role="img" aria-label={label}>
      <Guard>
        <Canvas flat dpr={[1, 1.75]} frameloop={seen ? 'always' : 'never'} camera={{ fov: 34, near: 0.1, far: 60 }}
          gl={{ antialias: true, alpha: true, powerPreference: still ? 'low-power' : 'high-performance' }}>
          {children}
        </Canvas>
      </Guard>
    </div>
  );
}
