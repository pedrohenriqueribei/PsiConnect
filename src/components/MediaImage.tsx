import React, { useEffect, useRef, useState } from 'react';
import { extractMediaId, getCachedMediaUrl, resolveMediaUrl } from '../services/firebase';

export interface MediaImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  fallback?: React.ReactNode;
}

/**
 * Renders standard image URLs normally while transparently resolving `/api/media/{mediaId}`
 * paths directly from Firestore `/media/{mediaId}` when static hosting (e.g. Firebase Hosting)
 * does not expose the Express `/api/media/*` route.
 */
export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  fallback = null,
  onError,
  className,
  alt,
  ...rest
}) => {
  const isManagedMedia = Boolean(extractMediaId(src));
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    if (!src) return null;
    if (!isManagedMedia) return src;
    return getCachedMediaUrl(src) ?? null;
  });
  const [failed, setFailed] = useState(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    if (!src) {
      setResolvedSrc(null);
      return;
    }

    if (!extractMediaId(src)) {
      setResolvedSrc(src);
      return;
    }

    const cached = getCachedMediaUrl(src);
    if (cached) {
      setResolvedSrc(cached);
      return;
    }

    setResolvedSrc(null);
    resolveMediaUrl(src).then(url => {
      if (cancelled) return;
      if (url) {
        setResolvedSrc(url);
      } else {
        setFailed(true);
        onErrorRef.current?.(
          new Event('error') as unknown as React.SyntheticEvent<HTMLImageElement, Event>
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [src]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  if (!resolvedSrc) {
    return (
      <div
        className={`${className || ''} animate-pulse bg-slate-200/70 dark:bg-slate-700/60`}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      onError={e => {
        setFailed(true);
        onErrorRef.current?.(e);
      }}
      {...rest}
    />
  );
};
