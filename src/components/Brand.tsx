import { BRAND, asset } from '../brand';

/** The seal on its white disc. */
export function Seal({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src={asset(BRAND.assets.seal)}
      width={size}
      height={size}
      alt="RCCG seal"
      draggable={false}
      className={`shrink-0 rounded-full shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_2px_6px_rgba(0,0,0,0.35)] ${className}`}
    />
  );
}

/**
 * Logo lockup: seal + two-line wordmark.
 *   ┌──┐  TOM Worship            ← serif wordmark
 *   └──┘  RCCG · TABERNACLE OF MERCY  ← small tracked caps
 */
export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const s = {
    sm: { seal: 40, name: 'text-[22px]', line: 'text-[9px] tracking-[0.14em]', gap: 'gap-2.5', text: BRAND.orgShort },
    md: { seal: 48, name: 'text-[26px]', line: 'text-[10px] tracking-[0.18em]', gap: 'gap-3', text: BRAND.orgLine },
    lg: { seal: 84, name: 'text-[44px]', line: 'text-[12px] tracking-[0.28em]', gap: 'gap-5', text: BRAND.orgLine },
  }[size];
  return (
    <div className={`flex items-center ${s.gap}`}>
      <Seal size={s.seal} />
      <div className="min-w-0 leading-none">
        <div className={`font-display font-semibold text-white ${s.name}`} style={{ letterSpacing: '0.005em' }}>
          {BRAND.appName}
        </div>
        <div className={`mt-1.5 font-semibold whitespace-nowrap text-emerald-400/90 uppercase ${s.line}`}>{s.text}</div>
      </div>
    </div>
  );
}

/** Large, faint single-colour seal used as a background watermark. */
export function Watermark({ size = 560, opacity = 0.035, className = '' }: { size?: number; opacity?: number; className?: string }) {
  return (
    <img
      src={asset(BRAND.assets.mark)}
      alt=""
      aria-hidden
      draggable={false}
      className={`pointer-events-none absolute select-none ${className}`}
      style={{ width: size, height: size, opacity }}
    />
  );
}
