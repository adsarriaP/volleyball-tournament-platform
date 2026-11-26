import React, { useEffect, useState } from 'react';
import { resolveTeamLogoUrl } from '../api/httpClient';

interface TeamLogoAvatarProps {
  logoUrl?: string | null;
  name: string;
  className?: string;
}

export const TeamLogoAvatar: React.FC<TeamLogoAvatarProps> = ({
  logoUrl,
  name,
  className = 'w-9 h-9 text-xs',
}) => {
  const resolved = resolveTeamLogoUrl(logoUrl);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [resolved]);

  return (
    <div
      className={`rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center overflow-hidden font-black text-yellow-400 shrink-0 ${className}`}
    >
      {resolved && !hasError ? (
        <img
          src={resolved}
          alt={name}
          onError={() => setHasError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{(name || 'EQ').slice(0, 2).toUpperCase()}</span>
      )}
    </div>
  );
};

