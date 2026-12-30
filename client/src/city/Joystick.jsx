import { useRef, useState } from 'react';
import { Icon } from '../parts/icons.jsx';

/** Thumb control for flying the drone on a touch screen. */
export default function Joystick({ api }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pad = useRef();
  const drag = (e) => {
    if (e.type === 'pointerdown') pad.current.setPointerCapture(e.pointerId);
    else if (!pad.current.hasPointerCapture(e.pointerId)) return;
    const r = pad.current.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 2 - 1;
    let y = (e.clientY - r.top) / r.height * 2 - 1;
    const far = Math.max(1, Math.hypot(x, y));
    x /= far; y /= far;
    setKnob({ x, y });
    Object.assign(api.current.stick, { x, y: -y });
  };
  const drop = () => { setKnob({ x: 0, y: 0 }); if (api.current) Object.assign(api.current.stick, { x: 0, y: 0 }); };
  const hold = (key) => ({
    onPointerDown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); api.current.keys.add(key); },
    onPointerUp: () => api.current.keys.delete(key), onPointerCancel: () => api.current.keys.delete(key), onContextMenu: (e) => e.preventDefault(),
  });
  return (
    <div className="touch-only pointer-events-none absolute inset-x-4 bottom-44 z-10 flex items-end justify-between select-none">
      <div ref={pad} aria-label="Fly the drone" role="group" className="pointer-events-auto relative size-32 touch-none rounded-full border border-white/30 bg-night/50" onPointerDown={drag} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}>
        <span className="absolute left-1/2 top-1/2 size-14 -translate-1/2 rounded-full bg-lamp" style={{ marginLeft: knob.x * 36, marginTop: knob.y * 36 }} />
      </div>
      <div className="pointer-events-auto grid gap-2">
        <button className="chip !size-14 touch-none !p-0" aria-label="Go up" {...hold('up')}><Icon name="up" /></button>
        <button className="chip !size-14 touch-none !p-0" aria-label="Go down" {...hold('down')}><Icon name="down" /></button>
      </div>
    </div>
  );
}
