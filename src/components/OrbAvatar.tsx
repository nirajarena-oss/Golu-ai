import React, { useState } from 'react';
import { getAvatarUrl, type AssistantState, type OrbStyle } from '../types/app';

interface OrbAvatarProps {
  avatarId?: string;
  orbStyle?: OrbStyle;
  assistantName: string;
  state?: AssistantState;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES = {
  xs: 'w-8 h-8',
  sm: 'w-9 h-9',
  md: 'w-13 h-13',
  lg: 'w-28 h-28 sm:w-32 sm:h-32',
  xl: 'w-44 h-44 sm:w-52 sm:h-52',
};

export function OrbAvatar({
  avatarId,
  orbStyle,
  assistantName,
  state = 'idle',
  size = 'lg',
  className = '',
}: OrbAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const effectiveStyle: OrbStyle | undefined = orbStyle;
  const isLava = effectiveStyle === 'lava';
  const resolvedAvatarId =
    effectiveStyle && effectiveStyle !== 'lava' ? effectiveStyle : avatarId;
  const src = getAvatarUrl(resolvedAvatarId);

  const ringClass =
    state === 'listening'
      ? 'ring-2 ring-pink-400/75 scale-105'
      : state === 'speaking'
        ? 'ring-2 ring-amber-400/80'
        : state === 'thinking'
          ? 'ring-2 ring-indigo-400/75'
          : isLava
            ? ''
            : 'ring-1 ring-white/15';

  const motionClass =
    state === 'listening' || state === 'speaking'
      ? 'animate-orb-listen'
      : size === 'lg' || size === 'xl'
        ? 'animate-orb-breathe'
        : '';

  if (isLava) {
    return (
      <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
        {(size === 'lg' || size === 'xl') && (
          <div
            aria-hidden="true"
            className="absolute -inset-4 rounded-full bg-gradient-to-tr from-red-600/30 via-amber-500/25 to-orange-500/25 blur-2xl pointer-events-none"
          />
        )}
        <div
          className={`relative rounded-full p-[2px] lava-rim-ring transition-transform duration-300 ${motionClass} ${SIZE_CLASSES[size]}`}
        >
          <div className="relative w-full h-full rounded-full overflow-hidden bg-[#120706]">
            <div className="absolute inset-0 lava-orb animate-lava-drift" />
            <div className="absolute inset-0 lava-orb-cracks" />
            <div
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  'radial-gradient(circle at 32% 24%, rgba(255,245,215,0.28) 0%, transparent 40%)',
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {(size === 'lg' || size === 'xl') && (
        <>
          <div
            aria-hidden="true"
            className={`absolute -inset-3 rounded-full bg-gradient-to-tr from-violet-600/25 via-fuchsia-500/20 to-pink-500/25 blur-xl transition-opacity duration-500 ${
              state === 'idle' ? 'opacity-60' : 'opacity-95'
            }`}
          />
          <div
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full border border-violet-400/25 animate-orb-ring pointer-events-none"
            style={{
              borderTopColor: 'var(--accent-primary)',
              borderRightColor: 'transparent',
            }}
          />
        </>
      )}

      <div
        className={`relative rounded-full overflow-hidden bg-[#0e0c1e] transition-transform duration-300 ${ringClass} ${motionClass} ${
          size === 'lg' || size === 'xl' ? 'orb-aura' : ''
        } ${SIZE_CLASSES[size]}`}
      >
        {!imgFailed ? (
          <img
            src={src}
            alt={`${assistantName} AI avatar`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-violet-700 via-fuchsia-600 to-indigo-950 flex items-center justify-center font-display font-semibold text-white">
            {assistantName.charAt(0).toUpperCase()}
          </div>
        )}
      </div>
    </div>
  );
}
