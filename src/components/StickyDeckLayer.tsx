import { useEffect, useRef, useState, type ReactNode } from 'react';

interface StickyDeckLayerProps {
  zIndex: number;
  className?: string;
  children: ReactNode;
}

export function StickyDeckLayer({
  zIndex,
  className = '',
  children,
}: StickyDeckLayerProps) {
  const layerRef = useRef<HTMLElement | null>(null);
  const [stickyTop, setStickyTop] = useState<number>(57);

  useEffect(() => {
    const el = layerRef.current;
    if (!el) return;

    let rafId = 0;
    const updateTop = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const headerHeight = window.innerWidth < 1280 ? 98 : 57;
        const vh = window.innerHeight;
        const height = el.getBoundingClientRect().height;
        const nextTop = Math.round(Math.min(headerHeight, vh - height));
        setStickyTop((prev) => (Math.abs(prev - nextTop) >= 2 ? nextTop : prev));
      });
    };

    updateTop();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateTop)
        : null;
    observer?.observe(el);
    window.addEventListener('resize', updateTop, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', updateTop);
    };
  }, []);

  return (
    <section
      ref={layerRef}
      style={{ zIndex, top: `${stickyTop}px` }}
      className={`sticky min-h-[calc(100vh-57px)] bg-[#07080d] shadow-[0_-24px_60px_rgba(0,0,0,0.85)] ${className}`}
    >
      {children}
    </section>
  );
}
