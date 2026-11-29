import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArtworkKey, getArtworkAsset } from '@/utils/artwork';

interface OptimizedArtworkProps {
  art: ArtworkKey;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  /**
   * 'default'     - Direct cover art on dark container
   * 'duotone-dark'- Harmonizes light-paper prints seamlessly onto deep navy theme
   * 'framed-print'- Displays light-paper prints inside an intentional frosted museum print frame
   */
  treatment?: 'default' | 'duotone-dark' | 'framed-print';
  objectPosition?: string;
  altOverride?: string;
  children?: React.ReactNode;
}

export const OptimizedArtwork: React.FC<OptimizedArtworkProps> = ({
  art,
  className = '',
  imgClassName = '',
  priority = false,
  treatment = 'default',
  objectPosition,
  altOverride,
  children,
}) => {
  const meta = getArtworkAsset(art);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);

  useLayoutEffect(() => {
    const node = imgRef.current;
    if (!node) {
      setLoaded(false);
      return;
    }

    node.setAttribute('fetchpriority', priority ? 'high' : 'low');

    if (node.complete && node.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [meta.src, priority]);

  const handleLoad = () => {
    const node = imgRef.current;
    if (!node) {
      setLoaded(true);
      return;
    }

    if (typeof node.decode === 'function') {
      node
        .decode()
        .catch(() => {
          // ignore decode error on already-rendered frame
        })
        .finally(() => {
          setLoaded(true);
        });
    } else {
      setLoaded(true);
    }
  };

  const resolvedTreatment =
    meta.tone === 'paper' && treatment === 'default' ? 'framed-print' : treatment;

  const filterClass =
    resolvedTreatment === 'duotone-dark' && meta.tone === 'paper'
      ? 'invert-[0.93] hue-rotate-180 contrast-[1.08] saturate-[1.25]'
      : '';

  const hasPositionClass = /\b(absolute|fixed|sticky|static|relative)\b/.test(className);
  const positionClass = hasPositionClass ? '' : 'relative';

  if (resolvedTreatment === 'framed-print' && meta.tone === 'paper') {
    return (
      <div
        className={`${positionClass} overflow-hidden p-1.5 bg-gradient-to-br from-[#e7efff] via-[#dce7ff] to-[#c7dafc] ${className}`.trim()}
      >
        <div className="relative w-full h-full overflow-hidden rounded-[inherit] bg-[#eef4ff]">
          <img
            ref={imgRef}
            src={meta.src}
            alt={altOverride || meta.alt}
            width={meta.width}
            height={meta.height}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={handleLoad}
            onError={() => setLoaded(true)}
            style={{ objectPosition: objectPosition || meta.objectPosition || 'center' }}
            className={`w-full h-full object-cover transition-opacity duration-300 ease-out will-change-[opacity] ${
              loaded ? 'opacity-100' : 'opacity-0'
            } ${imgClassName}`}
          />
          <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-slate-900/10" />
        </div>
        {children}
      </div>
    );
  }

  return (
    <div
      className={`${positionClass} overflow-hidden ${className}`.trim()}
      style={{ backgroundColor: meta.placeholderBg }}
    >
      <img
        ref={imgRef}
        src={meta.src}
        alt={altOverride || meta.alt}
        width={meta.width}
        height={meta.height}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        onLoad={handleLoad}
        onError={() => setLoaded(true)}
        style={{ objectPosition: objectPosition || meta.objectPosition || 'center' }}
        className={`w-full h-full object-cover transition-opacity duration-300 ease-out will-change-[opacity] ${
          loaded ? 'opacity-100' : 'opacity-0'
        } ${filterClass} ${imgClassName}`}
      />
      {children}
    </div>
  );
};
