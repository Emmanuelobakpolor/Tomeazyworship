import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useMediaUrl } from '../lib/media';
import { BRAND, asset } from '../brand';
import type { LiveMode, VideoCommand } from '../lib/live';
import type { Slide, Theme } from '../lib/types';

export function baseSize(aspect: Theme['aspectRatio']) {
  return aspect === '4:3' ? { w: 1440, h: 1080 } : { w: 1920, h: 1080 };
}

/** Renders children at a fixed base resolution and scales to fit the container (letterboxed). */
export function ScaledStage({
  aspect,
  children,
  className = '',
  fill = false,
}: {
  aspect: Theme['aspectRatio'];
  children: ReactNode;
  className?: string;
  /** fill: occupy the whole parent (projector); otherwise keep aspect ratio box (thumbnails). */
  fill?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { w, h } = baseSize(aspect);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setScale(Math.min(r.width / w, r.height / h));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);
  const style: CSSProperties = fill ? { width: '100%', height: '100%' } : { width: '100%', aspectRatio: `${w} / ${h}` };
  return (
    <div ref={ref} className={`relative overflow-hidden bg-black ${className}`} style={style}>
      {scale > 0 && (
        <div
          className="absolute left-1/2 top-1/2 overflow-hidden"
          style={{ width: w, height: h, transform: `translate(-50%, -50%) scale(${scale})`, transformOrigin: 'center' }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function Background({ id, theme, animate }: { id: number | null; theme: Theme; animate: boolean }) {
  const media = useMediaUrl(id);
  return (
    <div className="absolute inset-0" style={{ background: theme.backgroundColor }}>
      {media.status === 'ready' && media.kind === 'image' && (
        <img src={media.url} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      )}
      {media.status === 'ready' && media.kind === 'video' && (
        <video
          key={media.url}
          src={animate ? media.url : `${media.url}#t=0.5`}
          className="absolute inset-0 h-full w-full object-cover"
          autoPlay={animate}
          loop
          muted
          playsInline
          preload={animate ? 'auto' : 'metadata'}
        />
      )}
      {media.status === 'ready' && theme.backgroundDim > 0 && (
        <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${theme.backgroundDim / 100})` }} />
      )}
    </div>
  );
}

/** Shrinks text until it fits its box. Measured at base resolution, so identical on every screen. */
function FitText({ text, theme, maxSize, style }: { text: string; theme: Theme; maxSize: number; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(maxSize);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lo = 20;
    let hi = maxSize;
    el.style.fontSize = `${hi}px`;
    if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) {
      setSize(hi);
      return;
    }
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      el.style.fontSize = `${mid}px`;
      if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) lo = mid;
      else hi = mid;
    }
    el.style.fontSize = `${lo}px`;
    setSize(lo);
  }, [text, maxSize, theme.fontFamily, theme.uppercase]);
  return (
    <div
      ref={ref}
      className="flex h-full w-full flex-col justify-center whitespace-pre-line"
      style={{
        fontSize: size,
        lineHeight: 1.25,
        fontFamily: theme.fontFamily,
        color: theme.textColor,
        textAlign: theme.textAlign,
        textTransform: theme.uppercase ? 'uppercase' : 'none',
        textShadow: theme.textShadow ? '0 4px 12px rgba(0,0,0,.85), 0 0 3px rgba(0,0,0,.9)' : 'none',
        fontWeight: 600,
        overflowWrap: 'break-word',
        ...style,
      }}
    >
      {text}
    </div>
  );
}

function MediaContent({ slide, live, video }: { slide: Slide; live: boolean; video?: VideoCommand | null }) {
  const media = useMediaUrl(slide.mediaId);
  const vref = useRef<HTMLVideoElement>(null);
  const handled = useRef<number | null>(video?.nonce ?? null); // ignore commands issued before this slide mounted
  useEffect(() => {
    const v = vref.current;
    if (!v || !video || !live || handled.current === video.nonce) return;
    handled.current = video.nonce;
    if (video.action === 'play') void v.play().catch(() => {});
    if (video.action === 'pause') v.pause();
    if (video.action === 'restart') {
      v.currentTime = 0;
      void v.play().catch(() => {});
    }
  }, [video, live]);
  if (media.status === 'missing')
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-neutral-900 text-[64px] text-red-300">
        Missing media file
      </div>
    );
  if (media.status !== 'ready') return <div className="absolute inset-0 bg-black" />;
  return (
    <div className="absolute inset-0 bg-black">
      {media.kind === 'image' ? (
        <img src={media.url} alt="" className="h-full w-full object-contain" draggable={false} />
      ) : (
        <video
          ref={vref}
          key={media.url}
          src={live ? media.url : `${media.url}#t=0.5`}
          className="h-full w-full object-contain"
          autoPlay={live}
          muted={!live}
          playsInline
          preload={live ? 'auto' : 'metadata'}
        />
      )}
    </div>
  );
}

/** The church logo: the uploaded one if set, otherwise the built-in seal. */
function useLogoSrc(theme: Theme, large = true): string | null {
  const logo = useMediaUrl(theme.logoId);
  if (!theme.logoId) return asset(large ? BRAND.assets.sealLarge : BRAND.assets.seal);
  return logo.status === 'ready' && logo.kind === 'image' ? logo.url : null;
}

/** Small corner logo shown on every slide (like a TV channel bug). */
function SlideWatermark({ theme }: { theme: Theme }) {
  const custom = useMediaUrl(theme.logoId);
  const src = theme.logoId ? (custom.status === 'ready' && custom.kind === 'image' ? custom.url : null) : asset(BRAND.assets.mark);
  if (!src) return null;
  const m = 56;
  const pos = {
    'top-left': { top: m, left: m },
    'top-right': { top: m, right: m },
    'bottom-left': { bottom: m, left: m },
    'bottom-right': { bottom: m, right: m },
  }[theme.watermarkPosition];
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className="absolute object-contain"
      style={{ ...pos, width: 150, height: 150, opacity: theme.watermarkOpacity / 100 }}
    />
  );
}

export function LogoScreen({ theme }: { theme: Theme }) {
  const src = useLogoSrc(theme);
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-12">
      {src && <img src={src} alt="" className="max-h-[520px] max-w-[70%] object-contain" draggable={false} />}
      <div
        style={{
          fontFamily: 'var(--font-display)',
          color: theme.textColor,
          fontSize: 110,
          fontWeight: 600,
          letterSpacing: '0.01em',
          textAlign: 'center',
          textShadow: theme.textShadow ? '0 4px 12px rgba(0,0,0,.85)' : 'none',
        }}
      >
        {theme.churchName}
      </div>
    </div>
  );
}

/**
 * Renders a slide at base resolution. `live` turns on playback (video backgrounds & media audio).
 */
export function SlideContent({
  slide,
  theme,
  mode = 'live',
  live = false,
  video,
}: {
  slide: Slide | null;
  theme: Theme;
  mode?: LiveMode;
  live?: boolean;
  video?: VideoCommand | null;
}) {
  const { w, h } = baseSize(theme.aspectRatio);
  if (mode === 'black') return <div className="absolute inset-0 bg-black" />;
  const bgId = slide?.backgroundId ?? theme.backgroundId;
  const pad = Math.round(w * 0.06);
  return (
    <div className="absolute inset-0" style={{ width: w, height: h }}>
      {slide?.kind === 'media' && mode === 'live' ? (
        <MediaContent slide={slide} live={live} video={video} />
      ) : (
        <>
          <Background id={bgId} theme={theme} animate={live} />
          {mode === 'logo' && <LogoScreen theme={theme} />}
          {mode !== 'logo' && theme.watermark && <SlideWatermark theme={theme} />}
          {mode === 'live' && slide && slide.kind === 'announcement' && (
            <div className="absolute flex flex-col" style={{ inset: pad, gap: 40 }}>
              {slide.title && (
                <div
                  style={{
                    fontFamily: theme.fontFamily,
                    color: theme.titleColor,
                    fontSize: Math.round(theme.fontSize * 1.15),
                    fontWeight: 800,
                    textAlign: theme.textAlign,
                    textShadow: theme.textShadow ? '0 4px 12px rgba(0,0,0,.85)' : 'none',
                    lineHeight: 1.1,
                  }}
                >
                  {slide.title}
                </div>
              )}
              <div className="min-h-0 flex-1">
                <FitText text={slide.text} theme={theme} maxSize={Math.round(theme.fontSize * 0.8)} style={{ fontWeight: 500 }} />
              </div>
            </div>
          )}
          {mode === 'live' && slide && (slide.kind === 'lyrics' || slide.kind === 'scripture') && (
            <>
              <div className="absolute" style={{ left: pad, right: pad, top: pad, bottom: theme.showSlideFooter ? pad + Math.round((theme.footerFontSize ?? 40) * 1.75) : pad }}>
                <FitText text={slide.text} theme={theme} maxSize={slide.kind === 'scripture' ? (theme.scriptureFontSize ?? Math.round(theme.fontSize * 0.9)) : theme.fontSize} />
              </div>
              {theme.showSlideFooter && slide.footer && (
                <div
                  className="absolute"
                  style={{
                    left: pad,
                    right: pad,
                    bottom: Math.round(pad * 0.6),
                    fontFamily: theme.fontFamily,
                    fontSize: theme.footerFontSize ?? 40,
                    lineHeight: 1.15,
                    color: slide.kind === 'scripture' ? theme.titleColor : theme.textColor,
                    opacity: slide.kind === 'scripture' ? 1 : 0.75,
                    fontWeight: 600,
                    textAlign: slide.kind === 'scripture' ? 'center' : theme.textAlign,
                    textShadow: theme.textShadow ? '0 2px 8px rgba(0,0,0,.9)' : 'none',
                  }}
                >
                  {slide.footer}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Convenience: a scaled thumbnail/preview of one slide. */
export function SlideThumb({
  slide,
  theme,
  mode,
  live,
  video,
  className,
}: {
  slide: Slide | null;
  theme: Theme;
  mode?: LiveMode;
  live?: boolean;
  video?: VideoCommand | null;
  className?: string;
}) {
  return (
    <ScaledStage aspect={theme.aspectRatio} className={className}>
      <SlideContent slide={slide} theme={theme} mode={mode} live={live} video={video} />
    </ScaledStage>
  );
}
