/** The AVoiceAway waveform mark (seven rounded bars, like the supplied reference). Decorative: the wordmark beside it carries the name. */
const H = [8, 16, 26, 36, 22, 14, 6];
export function BrandMark({ height = 28 }: { height?: number }) {
  const w = (height * 34) / 36;
  return (
    <svg aria-hidden="true" focusable="false" width={w} height={height} viewBox="0 0 34 36" className="brand-mark">
      {H.map((h, i) => (
        <rect key={i} x={i * 5 + 0.5} y={(36 - h) / 2} width="3.4" height={h} rx="1.7" fill="currentColor" />
      ))}
    </svg>
  );
}
