import { useEffect, useRef } from 'react';
import type { StoryVisualState } from './EnergyFibresCanvas';

export function Airflow({ story }: { story: React.RefObject<StoryVisualState> }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = -Infinity;
    let targetX = 0, targetY = 0, yaw = 0, pitch = 0;
    const pointer = (event: PointerEvent) => {
      targetX = event.clientX / innerWidth - 0.5;
      targetY = event.clientY / innerHeight - 0.5;
    };
    function resize() {
      const scale = Math.min(2, devicePixelRatio);
      canvas.width = innerWidth * scale;
      canvas.height = innerHeight * scale;
      last = -Infinity;
    }
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const progress = Math.min(1, story.current.scrollS);
      canvas.style.opacity = String(1 - progress);
      if (progress === 1 || now - last < 24 || (reduced.matches && last >= 0)) return;
      last = now;
      if (reduced.matches) targetX = targetY = yaw = pitch = 0;
      yaw += (targetX - yaw) * 0.085;
      pitch += (targetY - pitch) * 0.085;
      const time = reduced.matches ? 0 : now * 0.00035;
      const { width, height } = canvas;
      const compact = innerWidth <= 820;
      const size = compact ? Math.min(width * .30, height * .14) : Math.min(width * .18, height * .29);
      const radius = size * (reduced.matches ? 1 : 1 + progress * 1.5);
      ctx.resetTransform();
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width * (compact ? .52 : .735), height * (compact ? .28 : .5));
      ctx.scale(radius, radius);
      ctx.rotate(-.65 + yaw * .55 + .14 * Math.sin(time));
      ctx.globalCompositeOperation = 'lighter';

      // Sweep a twisting elliptical bundle around a rippling ring.
      const tilt = .75 + pitch * .65 + .18 * Math.sin(time * .8);
      const turn = Math.PI * 2;
      for (let i = 0; i < 180; i++) {
        const phase = turn * i / 180;
        const spread = .33 + .06 * Math.sin(phase * 5 + time);
        ctx.beginPath();
        for (let j = 0; j <= 240; j++) {
          const angle = turn * j / 240;
          const twist = phase + 2 * angle + time;
          const r = 1 + spread * Math.cos(twist) + .11 * Math.cos(3 * angle - time);
          const z = .42 * Math.sin(2 * angle + time) + spread * Math.sin(twist);
          const x = r * Math.cos(angle);
          const y = r * Math.sin(angle) * Math.cos(tilt) + z * Math.sin(tilt);
          ctx.lineTo(x, y);
        }
        ctx.lineWidth = (i % 9 ? .003 : .008);
        ctx.strokeStyle = i % 9 ? 'rgba(42,123,255,.31)' : 'rgba(35,83,254,.14)';
        ctx.stroke();
        if (i % 3 === 0) {
          ctx.setLineDash([.005, .047]);
          ctx.lineDashOffset = -time - phase;
          ctx.lineWidth = .006;
          ctx.strokeStyle = '#88dfff';
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    };
    resize();
    frame = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', pointer);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', pointer);
    };
  }, [story]);

  return <canvas ref={ref} className="airflow" aria-hidden="true" />;
}
