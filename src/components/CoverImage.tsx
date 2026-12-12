import React, { useEffect, useState } from 'react';
import { getActiveApiBase, IS_KNOWN_STATIC_HOST } from '../utils/apiBase';

const FALLBACK_JACKET = `${import.meta.env.BASE_URL}src/assets/images/default_jacket_1796913686600.jpg`;

interface CoverImageProps {
  src?: string;
  alt: string;
  className?: string;
  proxy?: boolean;
}

export const CoverImage: React.FC<CoverImageProps> = ({
  src,
  alt,
  className = '',
  proxy = false,
}) => {
  const [stage, setStage] = useState<'primary' | 'direct' | 'fallback'>('primary');

  useEffect(() => {
    setStage('primary');
  }, [src, proxy]);

  let resolvedSrc = FALLBACK_JACKET;
  if (src && stage !== 'fallback') {
    const apiBase = getActiveApiBase();
    const isStaticDomainWithoutBackend = !apiBase && IS_KNOWN_STATIC_HOST;

    if (stage === 'primary' && proxy && src.startsWith('http') && !isStaticDomainWithoutBackend) {
      resolvedSrc = `${apiBase}/api/proxy?url=${encodeURIComponent(src)}`;
    } else {
      resolvedSrc = src;
    }
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (stage === 'primary' && proxy && src?.startsWith('http')) {
          setStage('direct');
        } else if (stage !== 'fallback') {
          setStage('fallback');
        }
      }}
      className={className}
    />
  );
};
