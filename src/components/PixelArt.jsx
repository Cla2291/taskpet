import React from 'react';

export function TaskPetAppIcon({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="2" y="0" width="12" height="16" fill="#065f46" />
      <rect x="0" y="2" width="16" height="12" fill="#065f46" />
      <rect x="1" y="1" width="14" height="14" fill="#10b981" />
      <rect x="2" y="2" width="12" height="12" fill="#34d399" />
      <rect x="2" y="2" width="12" height="2" fill="#6ee7b7" />

      <rect x="3" y="5" width="2" height="2" fill="#064e3b" />
      <rect x="6" y="4" width="2" height="2" fill="#064e3b" />
      <rect x="9" y="4" width="2" height="2" fill="#064e3b" />
      <rect x="11" y="6" width="2" height="2" fill="#064e3b" />

      <rect x="5" y="8" width="6" height="4" fill="#064e3b" />
      <rect x="4" y="9" width="8" height="2" fill="#064e3b" />
      <rect x="6" y="9" width="4" height="2" fill="#fef3c7" />
    </svg>
  );
}

export function PixelHeartIcon({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 11"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="2" y="1" width="3" height="1" fill="#be123c" />
      <rect x="7" y="1" width="3" height="1" fill="#be123c" />
      <rect x="1" y="2" width="10" height="3" fill="#f43f5e" />
      <rect x="2" y="2" width="2" height="1" fill="#fda4af" />
      <rect x="2" y="5" width="8" height="2" fill="#f43f5e" />
      <rect x="3" y="7" width="6" height="1" fill="#e11d48" />
      <rect x="4" y="8" width="4" height="1" fill="#e11d48" />
      <rect x="5" y="9" width="2" height="1" fill="#be123c" />
    </svg>
  );
}

export function PixelFloatingHearts({ hearts = [] }) {
  if (!hearts.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      <style>{`
        @keyframes taskpetHeartRise {
          0% {
            opacity: 1;
            transform: translate(-50%, 0px) scale(0.9);
          }
          40% {
            opacity: 1;
            transform: translate(-50%, -32px) scale(1.2);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -78px) scale(1);
          }
        }
      `}</style>
      {hearts.map((h) => (
        <div
          key={h.id}
          style={{
            left: `${h.x}%`,
            top: `${h.y}%`,
            animation: 'taskpetHeartRise 1.1s ease-out forwards',
          }}
          className="absolute"
        >
          <PixelHeartIcon size={h.size || 28} />
        </div>
      ))}
    </div>
  );
}

export function PixelPawIcon({ size = 20, color = 'currentColor' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      fill={color}
      aria-hidden="true"
    >
      <rect x="2" y="5" width="2" height="3" />
      <rect x="5" y="3" width="2" height="3" />
      <rect x="9" y="3" width="2" height="3" />
      <rect x="12" y="5" width="2" height="3" />
      <rect x="5" y="8" width="6" height="5" />
      <rect x="4" y="9" width="8" height="3" />
    </svg>
  );
}

export function PixelItemIcon({ itemId, size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges">
      {itemId === 'crown' && (
        <>
          <rect x="2" y="10" width="12" height="3" fill="#f59e0b" />
          <rect x="2" y="6" width="2" height="4" fill="#fbbf24" />
          <rect x="7" y="5" width="2" height="5" fill="#fbbf24" />
          <rect x="12" y="6" width="2" height="4" fill="#fbbf24" />
          <rect x="4" y="8" width="3" height="2" fill="#fbbf24" />
          <rect x="9" y="8" width="3" height="2" fill="#fbbf24" />
          <rect x="7" y="11" width="2" height="1" fill="#ef4444" />
        </>
      )}
      {itemId === 'bow' && (
        <>
          <rect x="2" y="5" width="4" height="6" fill="#f43f5e" />
          <rect x="10" y="5" width="4" height="6" fill="#f43f5e" />
          <rect x="6" y="6" width="4" height="4" fill="#be123c" />
          <rect x="7" y="7" width="2" height="2" fill="#fda4af" />
        </>
      )}
      {itemId === 'glasses' && (
        <>
          <rect x="1" y="6" width="6" height="5" fill="#1e293b" />
          <rect x="9" y="6" width="6" height="5" fill="#1e293b" />
          <rect x="2" y="7" width="4" height="3" fill="#bae6fd" />
          <rect x="10" y="7" width="4" height="3" fill="#bae6fd" />
          <rect x="7" y="7" width="2" height="2" fill="#1e293b" />
        </>
      )}
      {itemId === 'scarf' && (
        <>
          <rect x="3" y="5" width="10" height="3" fill="#ef4444" />
          <rect x="4" y="6" width="8" height="1" fill="#fef08a" />
          <rect x="9" y="8" width="3" height="5" fill="#dc2626" />
          <rect x="9" y="12" width="3" height="1" fill="#fef08a" />
        </>
      )}
      {itemId === 'star' && (
        <>
          <rect x="7" y="2" width="2" height="12" fill="#fde047" />
          <rect x="2" y="7" width="12" height="2" fill="#fde047" />
          <rect x="5" y="5" width="6" height="6" fill="#fef08a" />
          <rect x="7" y="7" width="2" height="2" fill="#ffffff" />
        </>
      )}
      {itemId === 'ball' && (
        <>
          <rect x="5" y="3" width="6" height="10" fill="#3b82f6" />
          <rect x="3" y="5" width="10" height="6" fill="#3b82f6" />
          <rect x="5" y="5" width="6" height="3" fill="#facc15" />
          <rect x="5" y="8" width="6" height="3" fill="#f43f5e" />
        </>
      )}
      {itemId === 'plant' && (
        <>
          <rect x="5" y="10" width="6" height="4" fill="#b45309" />
          <rect x="4" y="9" width="8" height="2" fill="#d97706" />
          <rect x="7" y="5" width="2" height="4" fill="#16a34a" />
          <rect x="4" y="4" width="3" height="3" fill="#22c55e" />
          <rect x="9" y="4" width="3" height="3" fill="#22c55e" />
          <rect x="6" y="2" width="4" height="3" fill="#4ade80" />
        </>
      )}
      {itemId === 'house' && (
        <>
          <rect x="7" y="2" width="2" height="2" fill="#dc2626" />
          <rect x="5" y="4" width="6" height="2" fill="#dc2626" />
          <rect x="3" y="6" width="10" height="2" fill="#b91c1c" />
          <rect x="4" y="8" width="8" height="6" fill="#fde68a" />
          <rect x="7" y="10" width="2" height="4" fill="#78350f" />
        </>
      )}
    </svg>
  );
}

export function PixelPetSprite({ species = 'guinea_pig', equippedIds = [], mood = 'idle', isDead = false, size = 120 }) {
  const isHappy = !isDead && mood === 'happy';
  const animClass = isDead
    ? ''
    : isHappy
    ? 'animate-pet-happy'
    : mood === 'nudge'
    ? 'animate-pet-nudge'
    : 'animate-pet-idle';

  if (isDead) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" shapeRendering="crispEdges">
        <rect x="7" y="5" width="10" height="2" fill="#94a3b8" />
        <rect x="6" y="7" width="12" height="12" fill="#cbd5e1" />
        <rect x="4" y="19" width="16" height="3" fill="#64748b" />
        <rect x="11" y="9" width="2" height="6" fill="#475569" />
        <rect x="9" y="11" width="6" height="2" fill="#475569" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      shapeRendering="crispEdges"
      className={animClass}
    >
      <rect x="6" y="21" width="12" height="2" fill="rgba(15,23,42,0.22)" />

      {equippedIds.includes('star') && (
        <>
          <rect x="8" y="1" width="8" height="1" fill="#facc15" />
          <rect x="7" y="2" width="10" height="1" fill="#fef08a" />
        </>
      )}

      {species === 'guinea_pig' && (
        <>
          <rect x="5" y="9" width="2" height="3" fill="#b45309" />
          <rect x="17" y="9" width="2" height="3" fill="#b45309" />
          <rect x="6" y="8" width="12" height="11" fill="#f59e0b" />
          <rect x="5" y="10" width="14" height="8" fill="#f59e0b" />
          <rect x="11" y="9" width="7" height="9" fill="#ffffff" />
          <rect x="8" y="15" width="8" height="4" fill="#fef3c7" />
          <rect x="8" y="11" width="2" height="2" fill="#0f172a" />
          <rect x="14" y="11" width="2" height="2" fill="#0f172a" />
          <rect x="8" y="11" width="1" height="1" fill="#ffffff" />
          <rect x="14" y="11" width="1" height="1" fill="#ffffff" />
          <rect x="11" y="14" width="2" height="1" fill="#fb7185" />
          <rect x="7" y="19" width="3" height="2" fill="#fda4af" />
          <rect x="14" y="19" width="3" height="2" fill="#fda4af" />
        </>
      )}

      {species === 'hamster' && (
        <>
          <rect x="6" y="7" width="3" height="3" fill="#d97706" />
          <rect x="15" y="7" width="3" height="3" fill="#d97706" />
          <rect x="6" y="9" width="12" height="10" fill="#fbbf24" />
          <rect x="5" y="12" width="14" height="6" fill="#fde68a" />
          <rect x="8" y="14" width="8" height="5" fill="#ffffff" />
          <rect x="6" y="13" width="2" height="2" fill="#fda4af" />
          <rect x="16" y="13" width="2" height="2" fill="#fda4af" />
          <rect x="8" y="11" width="2" height="2" fill="#0f172a" />
          <rect x="14" y="11" width="2" height="2" fill="#0f172a" />
          <rect x="11" y="13" width="2" height="1" fill="#f43f5e" />
          <rect x="8" y="19" width="2" height="2" fill="#fda4af" />
          <rect x="14" y="19" width="2" height="2" fill="#fda4af" />
        </>
      )}

      {species === 'cat' && (
        <>
          <rect x="6" y="5" width="3" height="4" fill="#475569" />
          <rect x="15" y="5" width="3" height="4" fill="#475569" />
          <rect x="7" y="6" width="1" height="2" fill="#fda4af" />
          <rect x="16" y="6" width="1" height="2" fill="#fda4af" />
          <rect x="6" y="8" width="12" height="11" fill="#64748b" />
          <rect x="8" y="14" width="8" height="5" fill="#e2e8f0" />
          <rect x="18" y="13" width="2" height="5" fill="#475569" />
          <rect x="19" y="11" width="2" height="3" fill="#475569" />
          <rect x="8" y="11" width="2" height="2" fill="#fef08a" />
          <rect x="14" y="11" width="2" height="2" fill="#fef08a" />
          <rect x="9" y="11" width="1" height="2" fill="#0f172a" />
          <rect x="15" y="11" width="1" height="2" fill="#0f172a" />
          <rect x="11" y="13" width="2" height="1" fill="#fb7185" />
          <rect x="7" y="19" width="3" height="2" fill="#475569" />
          <rect x="14" y="19" width="3" height="2" fill="#475569" />
        </>
      )}

      {species === 'parrot' && (
        <>
          <rect x="10" y="5" width="4" height="2" fill="#facc15" />
          <rect x="7" y="7" width="10" height="12" fill="#22c55e" />
          <rect x="9" y="13" width="6" height="5" fill="#86efac" />
          <rect x="5" y="10" width="2" height="6" fill="#3b82f6" />
          <rect x="17" y="10" width="2" height="6" fill="#ef4444" />
          <rect x="8" y="9" width="2" height="2" fill="#ffffff" />
          <rect x="14" y="9" width="2" height="2" fill="#ffffff" />
          <rect x="9" y="9" width="1" height="1" fill="#0f172a" />
          <rect x="14" y="9" width="1" height="1" fill="#0f172a" />
          <rect x="11" y="10" width="2" height="3" fill="#f97316" />
          <rect x="9" y="19" width="2" height="2" fill="#f59e0b" />
          <rect x="13" y="19" width="2" height="2" fill="#f59e0b" />
        </>
      )}

      {species === 'dog' && (
        <>
          <rect x="4" y="8" width="3" height="6" fill="#78350f" />
          <rect x="17" y="8" width="3" height="6" fill="#78350f" />
          <rect x="6" y="7" width="12" height="12" fill="#d97706" />
          <rect x="8" y="12" width="8" height="7" fill="#fef3c7" />
          <rect x="8" y="10" width="2" height="2" fill="#0f172a" />
          <rect x="14" y="10" width="2" height="2" fill="#0f172a" />
          <rect x="11" y="13" width="2" height="2" fill="#0f172a" />
          <rect x="11" y="15" width="2" height="2" fill="#fb7185" />
          <rect x="7" y="19" width="3" height="2" fill="#b45309" />
          <rect x="14" y="19" width="3" height="2" fill="#b45309" />
        </>
      )}

      {species === 'cow' && (
        <>
          <rect x="7" y="5" width="2" height="2" fill="#fef08a" />
          <rect x="15" y="5" width="2" height="2" fill="#fef08a" />
          <rect x="5" y="7" width="2" height="2" fill="#1e293b" />
          <rect x="17" y="7" width="2" height="2" fill="#1e293b" />
          <rect x="6" y="7" width="12" height="12" fill="#ffffff" />
          <rect x="6" y="8" width="4" height="4" fill="#1e293b" />
          <rect x="14" y="11" width="4" height="4" fill="#1e293b" />
          <rect x="7" y="14" width="10" height="5" fill="#fbcfe8" />
          <rect x="9" y="15" width="1" height="2" fill="#9d174d" />
          <rect x="14" y="15" width="1" height="2" fill="#9d174d" />
          <rect x="8" y="11" width="2" height="2" fill="#0f172a" />
          <rect x="14" y="11" width="2" height="2" fill="#0f172a" />
          <rect x="7" y="19" width="3" height="2" fill="#334155" />
          <rect x="14" y="19" width="3" height="2" fill="#334155" />
        </>
      )}

      {isHappy && (
        <>
          <rect x="6" y="13" width="2" height="1" fill="#fb7185" />
          <rect x="16" y="13" width="2" height="1" fill="#fb7185" />
        </>
      )}

      {equippedIds.includes('crown') && (
        <>
          <rect x="8" y="4" width="8" height="2" fill="#f59e0b" />
          <rect x="8" y="2" width="2" height="2" fill="#fbbf24" />
          <rect x="11" y="2" width="2" height="2" fill="#fbbf24" />
          <rect x="14" y="2" width="2" height="2" fill="#fbbf24" />
        </>
      )}

      {equippedIds.includes('bow') && (
        <>
          <rect x="14" y="6" width="2" height="3" fill="#f43f5e" />
          <rect x="17" y="6" width="2" height="3" fill="#f43f5e" />
          <rect x="16" y="7" width="1" height="1" fill="#ffffff" />
        </>
      )}

      {equippedIds.includes('glasses') && (
        <>
          <rect x="7" y="10" width="4" height="3" fill="#0f172a" />
          <rect x="13" y="10" width="4" height="3" fill="#0f172a" />
          <rect x="8" y="11" width="2" height="1" fill="#7dd3fc" />
          <rect x="14" y="11" width="2" height="1" fill="#7dd3fc" />
          <rect x="11" y="11" width="2" height="1" fill="#0f172a" />
        </>
      )}

      {equippedIds.includes('scarf') && (
        <>
          <rect x="6" y="16" width="12" height="2" fill="#ef4444" />
          <rect x="13" y="18" width="2" height="3" fill="#dc2626" />
        </>
      )}
    </svg>
  );
}

export function PixelHabitat({ backgroundId = 'meadow', equippedIds = [], topLeftBadge = null, topRightBadge = null, children }) {
  return (
    <div className="relative w-full min-h-[290px] flex flex-col justify-between overflow-hidden select-none">
      <svg
        className="absolute inset-0 w-full h-full object-cover"
        viewBox="0 0 160 90"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        {backgroundId === 'meadow' && (
          <>
            <rect width="160" height="90" fill="#7dd3fc" />
            <rect x="14" y="10" width="14" height="14" fill="#fde047" />
            <rect x="52" y="14" width="22" height="6" fill="#ffffff" />
            <rect x="56" y="11" width="14" height="4" fill="#ffffff" />
            <rect x="112" y="18" width="26" height="6" fill="#ffffff" />
            <rect x="0" y="54" width="160" height="36" fill="#4ade80" />
            <rect x="0" y="64" width="160" height="26" fill="#22c55e" />
            <rect x="24" y="68" width="2" height="2" fill="#f43f5e" />
            <rect x="132" y="72" width="2" height="2" fill="#facc15" />
            <rect x="40" y="78" width="2" height="2" fill="#ffffff" />
          </>
        )}

        {backgroundId === 'cozy_room' && (
          <>
            <rect width="160" height="90" fill="#fef3c7" />
            <rect x="20" y="14" width="34" height="28" fill="#78350f" />
            <rect x="23" y="17" width="28" height="22" fill="#bae6fd" />
            <rect x="36" y="17" width="2" height="22" fill="#78350f" />
            <rect x="23" y="27" width="28" height="2" fill="#78350f" />
            <rect x="108" y="26" width="34" height="3" fill="#92400e" />
            <rect x="112" y="19" width="4" height="7" fill="#ef4444" />
            <rect x="117" y="20" width="4" height="6" fill="#3b82f6" />
            <rect x="0" y="60" width="160" height="30" fill="#b45309" />
            <rect x="44" y="66" width="72" height="18" fill="#f43f5e" />
            <rect x="48" y="69" width="64" height="12" fill="#fda4af" />
          </>
        )}

        {backgroundId === 'starry_forest' && (
          <>
            <rect width="160" height="90" fill="#0f172a" />
            <rect x="126" y="10" width="12" height="12" fill="#fef08a" />
            <rect x="130" y="10" width="8" height="8" fill="#0f172a" />
            <rect x="22" y="14" width="2" height="2" fill="#ffffff" />
            <rect x="64" y="10" width="2" height="2" fill="#fef08a" />
            <rect x="94" y="20" width="2" height="2" fill="#ffffff" />
            <rect x="0" y="62" width="160" height="28" fill="#064e3b" />
            <rect x="18" y="36" width="12" height="26" fill="#065f46" />
            <rect x="132" y="38" width="14" height="24" fill="#065f46" />
          </>
        )}

        {backgroundId === 'sakura_garden' && (
          <>
            <rect width="160" height="90" fill="#ffe4e6" />
            <rect x="18" y="28" width="6" height="34" fill="#78350f" />
            <rect x="8" y="14" width="28" height="18" fill="#f472b6" />
            <rect x="134" y="30" width="6" height="32" fill="#78350f" />
            <rect x="122" y="16" width="28" height="18" fill="#f9a8d4" />
            <rect x="0" y="60" width="160" height="30" fill="#86efac" />
            <rect x="64" y="60" width="32" height="30" fill="#e7e5e4" />
          </>
        )}

        {backgroundId === 'tropical_beach' && (
          <>
            <rect width="160" height="90" fill="#38bdf8" />
            <rect x="128" y="10" width="14" height="14" fill="#fde047" />
            <rect x="0" y="48" width="160" height="16" fill="#0284c7" />
            <rect x="0" y="62" width="160" height="28" fill="#fde68a" />
            <rect x="20" y="32" width="5" height="32" fill="#92400e" />
            <rect x="10" y="26" width="24" height="6" fill="#16a34a" />
          </>
        )}
      </svg>

      {/* Barra superiore dedicata ai badge dell'habitat (nessuna sovrapposizione con l'animale) */}
      <div className="relative z-20 flex items-start justify-between gap-2 px-3 pt-3">
        <div>{topLeftBadge}</div>
        <div>{topRightBadge}</div>
      </div>

      {/* Oggetti decorativi posizionati negli angoli bassi senza coprire il pet */}
      {equippedIds.includes('house') && (
        <div className="pointer-events-none absolute bottom-2 left-2 z-10">
          <PixelItemIcon itemId="house" size={50} />
        </div>
      )}
      {equippedIds.includes('ball') && (
        <div className="pointer-events-none absolute bottom-2 left-16 z-10">
          <PixelItemIcon itemId="ball" size={28} />
        </div>
      )}
      {equippedIds.includes('plant') && (
        <div className="pointer-events-none absolute bottom-2 right-3 z-10">
          <PixelItemIcon itemId="plant" size={42} />
        </div>
      )}

      {/* Animale centrale */}
      <div className="relative z-20 flex-1 flex items-center justify-center px-4 pt-2 pb-5">
        {children}
      </div>
    </div>
  );
}
