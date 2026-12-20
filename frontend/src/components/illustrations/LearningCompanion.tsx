import { useId } from 'react';
import './learning-companion.css';

type LearningCompanionProps = {
  /** Render width in pixels or any valid CSS width value. */
  size?: number | string;
  /** Enable the floating, synchronized blinking and small idle motions. */
  animated?: boolean;
  /** Optional class for positioning or sizing the mascot in its parent. */
  className?: string;
};

/**
 * Reusable VertexLearn AI mascot illustration.
 * It is decorative by default and can be placed in any page or card.
 */
export function LearningCompanion({
  size = 160,
  animated = true,
  className = '',
}: LearningCompanionProps) {
  const id = useId().replace(/:/g, '');
  const width = typeof size === 'number' ? `${size}px` : size;

  return (
    <svg
      className={`learning-companion ${className}`.trim()}
      viewBox="0 0 180 250"
      width={width}
      style={{ width, height: 'auto' }}
      data-animated={animated ? 'true' : 'false'}
      role="img"
      aria-label="VertexLearn AI learning companion robot"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={`companion-shell-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFDFE" />
          <stop offset="0.28" stopColor="#D9D1DC" />
          <stop offset="0.68" stopColor="#A59BAA" />
          <stop offset="1" stopColor="#6E6676" />
        </linearGradient>
        <linearGradient id={`companion-shell-edge-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#766C80" />
          <stop offset="0.48" stopColor="#F7F0F7" />
          <stop offset="1" stopColor="#81768A" />
        </linearGradient>
        <linearGradient id={`companion-face-${id}`} x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#494354" />
          <stop offset="0.42" stopColor="#26232E" />
          <stop offset="1" stopColor="#111118" />
        </linearGradient>
        <linearGradient id={`companion-cap-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#A94660" />
          <stop offset="0.48" stopColor="#F16B72" />
          <stop offset="1" stopColor="#8660B9" />
        </linearGradient>
        <linearGradient id={`companion-cap-crown-${id}`} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#C18DE2" />
          <stop offset="0.55" stopColor="#80549D" />
          <stop offset="1" stopColor="#493451" />
        </linearGradient>
        <radialGradient id={`companion-eye-${id}`} cx="35%" cy="25%" r="75%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.2" stopColor="#EBD9FF" />
          <stop offset="0.62" stopColor="#B78AF3" />
          <stop offset="1" stopColor="#8050BD" />
        </radialGradient>
        <linearGradient id={`companion-mouth-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#F5B95E" />
          <stop offset="0.55" stopColor="#F28D75" />
          <stop offset="1" stopColor="#E96C78" />
        </linearGradient>
        <filter id={`companion-soft-glow-${id}`} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={`companion-shadow-${id}`} x="-50%" y="-30%" width="200%" height="190%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="blur" />
          <feOffset dy="4" result="offset" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.28" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g className="learning-companion__motion">
        {/* Arms sit behind the body for a more natural silhouette. */}
        <g className="learning-companion__arms" filter={`url(#companion-shadow-${id})`}>
          <path d="M48 157 C37 160 31 176 25 199 C22 210 27 218 35 219 C42 220 47 214 51 203 L62 171Z" fill={`url(#companion-shell-${id})`} stroke="#E5DCE8" strokeWidth="1.7" />
          <path d="M132 157 C143 160 149 176 155 199 C158 210 153 218 145 219 C138 220 133 214 129 203 L118 171Z" fill={`url(#companion-shell-${id})`} stroke="#E5DCE8" strokeWidth="1.7" />
          <path d="M31 202 Q34 211 41 211" fill="none" stroke="#FFFFFF" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
          <path d="M149 202 Q146 211 139 211" fill="none" stroke="#FFFFFF" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* Short antenna and softly lit sensor. */}
        <g className="learning-companion__antenna">
          <path d="M90 48 L90 68" stroke="#C9B7D2" strokeWidth="3" strokeLinecap="round" />
          <circle cx="90" cy="46" r="4.5" fill="#F16B72" filter={`url(#companion-soft-glow-${id})`} />
          <circle cx="88.5" cy="44.5" r="1.3" fill="#FFF3F4" />
        </g>

        {/* Graduation cap: separate board, crown, edge piping and tassel. */}
        <g className="learning-companion__hat" filter={`url(#companion-shadow-${id})`}>
          <path d="M53 29 L55 45 Q90 62 125 45 L127 29 L90 42Z" fill={`url(#companion-cap-crown-${id})`} stroke="#D6B7E8" strokeWidth="1.2" />
          <path d="M26 27 L90 7 L154 27 L90 49Z" fill={`url(#companion-cap-${id})`} stroke="#F7C8D2" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M34 27 L90 10 L145 27" fill="none" stroke="#FFFFFF" strokeOpacity=".48" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M90 49 L90 53" stroke="#D9C3E7" strokeWidth="2" />
          <path className="learning-companion__tassel" d="M151 27 C157 36 157 48 154 59" fill="none" stroke="#F2C36D" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="151" cy="27" r="3.2" fill="#FFE4A1" stroke="#B67D46" strokeWidth=".8" />
          <path className="learning-companion__tassel-end" d="M154 58 L150 65 M154 58 L154 66 M154 58 L158 65" stroke="#F2C36D" strokeWidth="1.8" strokeLinecap="round" />
        </g>

        {/* Main body: pearl titanium shell with a restrained glass highlight. */}
        <g className="learning-companion__body" filter={`url(#companion-shadow-${id})`}>
          <path d="M53 151 C57 140 68 135 90 135 C112 135 123 140 127 151 L135 220 C136 232 125 239 112 239 H68 C55 239 44 232 45 220Z" fill={`url(#companion-shell-${id})`} stroke="#E8DDEB" strokeWidth="2" />
          <path d="M57 154 C66 144 77 142 90 142 C103 142 114 144 123 154" fill="none" stroke="#FFFFFF" strokeOpacity=".68" strokeWidth="3" strokeLinecap="round" />
          <path d="M56 222 Q90 235 124 222" fill="none" stroke="#655C6D" strokeOpacity=".24" strokeWidth="3" />
          <circle cx="90" cy="190" r="21" fill="#FBF9FC" stroke="#D8CBDD" strokeWidth="1.5" />
          <circle cx="90" cy="190" r="16.5" fill="#FFFFFF" fillOpacity=".66" />
          <text x="90" y="198" textAnchor="middle" className="learning-companion__logo">V</text>
        </g>

        {/* Head and synchronized eyes. */}
        <g className="learning-companion__head-group">
          <rect x="19" y="91" width="13" height="43" rx="6.5" fill={`url(#companion-shell-edge-${id})`} stroke="#CFC0D7" strokeWidth="1.4" />
          <rect x="148" y="91" width="13" height="43" rx="6.5" fill={`url(#companion-shell-edge-${id})`} stroke="#CFC0D7" strokeWidth="1.4" />
          <path d="M31 109 C31 79 53 66 90 66 C127 66 149 79 149 109 V119 C149 147 128 158 90 158 C52 158 31 147 31 119Z" fill={`url(#companion-face-${id})`} stroke="#CFC3D2" strokeWidth="2.2" />
          <path d="M43 91 C54 76 70 72 90 72" fill="none" stroke="#FFFFFF" strokeOpacity=".21" strokeWidth="3" strokeLinecap="round" />
          <path d="M39 130 Q44 148 68 151" fill="none" stroke="#B99BCB" strokeOpacity=".12" strokeWidth="3" strokeLinecap="round" />
          <g transform="translate(68 110)">
            <g className="learning-companion__eye">
              <ellipse cx="0" cy="0" rx="7.5" ry="10.5" fill={`url(#companion-eye-${id})`} filter={`url(#companion-soft-glow-${id})`} />
              <ellipse cx="-2" cy="-4" rx="2.3" ry="3" fill="#FFFFFF" fillOpacity=".72" />
            </g>
          </g>
          <g transform="translate(112 110)">
            <g className="learning-companion__eye">
              <ellipse cx="0" cy="0" rx="7.5" ry="10.5" fill={`url(#companion-eye-${id})`} filter={`url(#companion-soft-glow-${id})`} />
              <ellipse cx="-2" cy="-4" rx="2.3" ry="3" fill="#FFFFFF" fillOpacity=".72" />
            </g>
          </g>
          <rect x="79" y="133" width="22" height="8" rx="4" fill={`url(#companion-mouth-${id})`} filter={`url(#companion-soft-glow-${id})`} />
          <path d="M84 135 H96" stroke="#FFF2E9" strokeOpacity=".6" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}
