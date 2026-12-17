/** Símbolo do Claude (a "faísca" laranja), desenhado em SVG: raios afinando a partir do centro. */
const RAIOS = [
  [0, 1],
  [27, 0.78],
  [58, 0.92],
  [88, 0.74],
  [118, 0.97],
  [150, 0.8],
  [180, 0.9],
  [208, 0.76],
  [238, 1],
  [268, 0.82],
  [298, 0.94],
  [330, 0.78],
] as const;

export const COR_CLAUDE = "#D97757";

export function LogoClaude({
  size = 20,
  cor = COR_CLAUDE,
  className,
}: {
  size?: number;
  cor?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-50 -50 100 100"
      fill={cor}
      aria-hidden
      className={className}
    >
      {RAIOS.map(([angulo, tamanho]) => {
        const fim = 46 * tamanho;
        return (
          <path
            key={angulo}
            transform={`rotate(${angulo})`}
            d={`M 0 -5 L ${fim - 3} -2.6 Q ${fim + 0.5} 0 ${fim - 3} 2.6 L 0 5 Z`}
          />
        );
      })}
      <circle r="9" />
    </svg>
  );
}
