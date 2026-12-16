interface HyperbloomBackdropProps {
  imageSrc: string;
  alt: string;
  objectPosition?: string;
  priority?: boolean;
}

export function HyperbloomBackdrop({
  imageSrc,
  alt,
  objectPosition = 'center center',
  priority = false,
}: HyperbloomBackdropProps) {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#07080d] contain-paint"
      aria-hidden="true"
    >
      <img
        src={imageSrc}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        style={{ objectPosition }}
        className="hyperbloom-base absolute inset-0 h-full w-full object-cover scale-[1.02]"
      />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(59,130,246,0.12)_0%,rgba(7,8,13,0.45)_52%,rgba(7,8,13,0.92)_100%)]" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#07080d]/85 via-[#07080d]/55 to-[#07080d]/92" />
    </div>
  );
}
