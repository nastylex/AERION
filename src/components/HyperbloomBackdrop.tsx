interface HyperbloomBackdropProps {
  imageSrc: string;
  alt: string;
  objectPosition?: string;
}

export function HyperbloomBackdrop({
  imageSrc,
  alt,
  objectPosition = 'center center',
}: HyperbloomBackdropProps) {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#07080d]"
      aria-hidden="true"
    >
      <img
        src={imageSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        style={{ objectPosition }}
        className="hyperbloom-base absolute inset-0 h-full w-full object-cover"
      />
      <img
        src={imageSrc}
        alt=""
        referrerPolicy="no-referrer"
        style={{ objectPosition }}
        className="hyperbloom-glow absolute inset-0 h-full w-full object-cover"
      />
      <div className="selective-edge-blur absolute inset-0" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#07080d]/85 via-[#07080d]/55 to-[#07080d]/92" />
    </div>
  );
}
