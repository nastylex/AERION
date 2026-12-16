import { useMemo } from 'react';

interface ScrambleTextProps {
  text: string;
  /** Elapsed reveal time in seconds since this element started scrambling */
  elapsed: number;
  /** Delay in seconds before this line begins resolving */
  delay?: number;
  /** Per-glyph resolve step in seconds (default 0.028s) */
  step?: number;
  reducedMotion?: boolean;
  className?: string;
}

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+=-/';

function pseudoChar(index: number, tick: number): string {
  const hash = Math.abs((index * 73 + tick * 131) % SCRAMBLE_GLYPHS.length);
  return SCRAMBLE_GLYPHS[hash];
}

export function ScrambleText({
  text,
  elapsed,
  delay = 0,
  step = 0.028,
  reducedMotion = false,
  className = '',
}: ScrambleTextProps) {
  const localTime = Math.max(0, elapsed - delay);
  const resolvedCount = reducedMotion
    ? text.length
    : Math.max(0, Math.floor(localTime / step));
  const tick = Math.floor(localTime * 22);

  const tokens = useMemo(() => {
    return Array.from(text).map((ch, idx) => {
      if (ch === ' ') {
        return { key: idx, ch: ' ', resolved: true };
      }
      if (reducedMotion || idx < resolvedCount) {
        return { key: idx, ch, resolved: true };
      }
      return { key: idx, ch: pseudoChar(idx, tick), resolved: false };
    });
  }, [text, reducedMotion, resolvedCount, tick]);

  return (
    <span className={className}>
      {tokens.map((t) =>
        t.resolved ? (
          <span key={t.key}>{t.ch}</span>
        ) : (
          <span key={t.key} className="opacity-45">
            {t.ch}
          </span>
        ),
      )}
    </span>
  );
}
