import type { PetProfile } from '../types';

interface PetSvgProps {
  pet: PetProfile;
  size?: number;
}

export function PetSvg({ pet, size = 180 }: PetSvgProps) {
  const sp = pet.species;
  const eq = pet.equipped;
  const moodState = pet.energy < 35 ? 'sleepy' : pet.energy < 70 ? 'hungry' : 'happy';

  const palette =
    sp === 'cat'
      ? { fur: '#E5B769', furDark: '#C49446', muzzle: '#FFF4DF', innerEar: '#F2A6A6' }
      : sp === 'dog'
        ? { fur: '#BD8354', furDark: '#8F5C36', muzzle: '#F5E3D0', innerEar: '#A06A42' }
        : { fur: '#C89262', furDark: '#A87344', muzzle: '#F8E7D3', innerEar: '#E7B994' };

  return (
    <svg
      viewBox="0 0 200 205"
      width={size}
      height={size}
      role="img"
      aria-label={`Mascote ${pet.name}`}
    >
      <ellipse cx="100" cy="193" rx="54" ry="8" fill="var(--ink)" opacity="0.1" />

      {eq.cape && (
        <path
          d="M52,132 Q100,124 148,132 L166,184 Q100,196 34,184 Z"
          fill="var(--brand)"
          opacity="0.82"
        />
      )}

      {/* Pediatric White Coat */}
      <rect
        x="58"
        y="122"
        width="84"
        height="68"
        rx="30"
        fill="#F8FAFC"
        stroke="#CBD5E1"
        strokeWidth="2.5"
      />
      <polygon points="84,124 100,148 116,124" fill="var(--brand)" opacity="0.22" />
      <path d="M84,124 L98,150 L80,146 Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
      <path d="M116,124 L102,150 L120,146 Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
      <rect
        x="112"
        y="156"
        width="18"
        height="14"
        rx="3"
        fill="#FFFFFF"
        stroke="#CBD5E1"
        strokeWidth="1.5"
      />
      <rect x="119" y="159" width="4" height="8" rx="1" fill="var(--brand)" />
      <rect x="117" y="161" width="8" height="4" rx="1" fill="var(--brand)" />

      {/* Paws */}
      <circle cx="56" cy="156" r="11" fill={palette.fur} stroke={palette.furDark} strokeWidth="2" />
      <circle
        cx="144"
        cy="156"
        r="11"
        fill={palette.fur}
        stroke={palette.furDark}
        strokeWidth="2"
      />

      {/* Stethoscope */}
      {eq.stetho && (
        <g>
          <path
            d="M74,126 C70,152 84,162 100,162 C116,162 130,152 126,126"
            fill="none"
            stroke="var(--brand)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <line x1="100" y1="162" x2="100" y2="173" stroke="var(--brand)" strokeWidth="3.5" />
          <circle cx="100" cy="176" r="6.5" fill="#E2E8F0" stroke="var(--brand)" strokeWidth="2.5" />
        </g>
      )}

      {/* Ears */}
      {sp === 'bear' && (
        <g>
          <circle
            cx="62"
            cy="54"
            r="18"
            fill={palette.fur}
            stroke={palette.furDark}
            strokeWidth="2.5"
          />
          <circle cx="62" cy="54" r="9.5" fill={palette.innerEar} />
          <circle
            cx="138"
            cy="54"
            r="18"
            fill={palette.fur}
            stroke={palette.furDark}
            strokeWidth="2.5"
          />
          <circle cx="138" cy="54" r="9.5" fill={palette.innerEar} />
        </g>
      )}
      {sp === 'cat' && (
        <g>
          <polygon
            points="50,74 58,34 86,54"
            fill={palette.fur}
            stroke={palette.furDark}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <polygon points="57,66 61,44 77,56" fill={palette.innerEar} />
          <polygon
            points="150,74 142,34 114,54"
            fill={palette.fur}
            stroke={palette.furDark}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <polygon points="143,66 139,44 123,56" fill={palette.innerEar} />
        </g>
      )}
      {sp === 'dog' && (
        <g>
          <ellipse
            cx="48"
            cy="84"
            rx="14"
            ry="28"
            transform="rotate(14 48 84)"
            fill={palette.furDark}
          />
          <ellipse
            cx="152"
            cy="84"
            rx="14"
            ry="28"
            transform="rotate(-14 152 84)"
            fill={palette.furDark}
          />
        </g>
      )}

      {/* Head & Muzzle */}
      <circle
        cx="100"
        cy="88"
        r="44"
        fill={palette.fur}
        stroke={palette.furDark}
        strokeWidth="2.5"
      />
      <ellipse cx="100" cy="101" rx="20" ry="15" fill={palette.muzzle} />
      <ellipse cx="100" cy="95" rx="6.5" ry="4.5" fill="#2D231C" />

      {/* Mood face */}
      {moodState === 'sleepy' ? (
        <g>
          <path
            d="M74,88 Q82,94 90,88"
            fill="none"
            stroke="#2D231C"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M110,88 Q118,94 126,88"
            fill="none"
            stroke="#2D231C"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <text x="150" y="50" fill="var(--ink-muted)" fontSize="14" fontWeight="700">
            zZz
          </text>
          <ellipse cx="100" cy="108" rx="4.5" ry="3.5" fill="#2D231C" />
        </g>
      ) : moodState === 'hungry' ? (
        <g>
          <circle cx="82" cy="86" r="5.5" fill="#2D231C" />
          <circle cx="84" cy="84" r="2" fill="#FFFFFF" />
          <circle cx="118" cy="86" r="5.5" fill="#2D231C" />
          <circle cx="120" cy="84" r="2" fill="#FFFFFF" />
          <path
            d="M93,109 Q100,104 107,109"
            fill="none"
            stroke="#2D231C"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </g>
      ) : (
        <g>
          <circle cx="82" cy="85" r="5.5" fill="#2D231C" />
          <circle cx="84" cy="83" r="2" fill="#FFFFFF" />
          <circle cx="118" cy="85" r="5.5" fill="#2D231C" />
          <circle cx="120" cy="83" r="2" fill="#FFFFFF" />
          <circle cx="68" cy="96" r="5" fill="#F28B82" opacity="0.45" />
          <circle cx="132" cy="96" r="5" fill="#F28B82" opacity="0.45" />
          <path
            d="M90,104 Q100,115 110,104"
            fill="none"
            stroke="#2D231C"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Cat whiskers */}
      {sp === 'cat' && (
        <g stroke={palette.furDark} strokeWidth="1.8" strokeLinecap="round">
          <line x1="56" y1="95" x2="72" y2="97" />
          <line x1="55" y1="103" x2="72" y2="102" />
          <line x1="144" y1="95" x2="128" y2="97" />
          <line x1="145" y1="103" x2="128" y2="102" />
        </g>
      )}

      {/* Glasses */}
      {eq.glasses && (
        <g fill="none" stroke="#2D231C" strokeWidth="2.5">
          <circle cx="82" cy="86" r="12" />
          <circle cx="118" cy="86" r="12" />
          <line x1="94" y1="86" x2="106" y2="86" />
        </g>
      )}

      {/* Pediatric Cap */}
      {eq.cap && (
        <g>
          <path d="M62,62 Q100,32 138,62 L134,70 Q100,58 66,70 Z" fill="var(--brand)" />
          <circle cx="84" cy="54" r="2.2" fill="#FFFFFF" opacity="0.85" />
          <circle cx="102" cy="48" r="2.5" fill="#FFFFFF" opacity="0.85" />
          <circle cx="119" cy="55" r="2" fill="#FFFFFF" opacity="0.85" />
        </g>
      )}

      {/* TEP Crown */}
      {eq.crown && (
        <polygon
          points="78,48 84,26 95,40 100,22 105,40 116,26 122,48"
          fill="#F4C430"
          stroke="#B8860B"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
