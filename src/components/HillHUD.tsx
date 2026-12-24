import { useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent } from "react";
import {
  Bell,
  Camera,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  Mountain,
  Pause,
  TrendingDown,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import {
  TRACK_LENGTH,
  faNum,
  faTime,
  roadHeight,
  altitudeAt,
  type ControlName,
  type GamePhase,
  type Telemetry,
} from "../game/track";

interface Props {
  telemetry: Telemetry;
  phase: GamePhase;
  muted: boolean;
  onPause: () => void;
  onCamera: () => void;
  onMute: () => void;
  onRespawn: () => void;
  onTouch: (c: ControlName, active: boolean) => void;
  onHop: () => void;
  onBell: () => void;
}

function HoldButton({
  className,
  label,
  onHold,
  onTap,
  children,
}: {
  className?: string;
  label: string;
  onHold?: (active: boolean) => void;
  onTap?: () => void;
  children: ReactNode;
}) {
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    onHold?.(true);
    onTap?.();
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    onHold?.(false);
  };
  return (
    <button
      className={`touch-btn ${className ?? ""}`}
      aria-label={label}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

function ElevationProfile({ distance, altitude, gradePct }: { distance: number; altitude: number; gradePct: number }) {
  const { line, area, minH, maxH } = useMemo(() => {
    let mn = Infinity;
    let mx = -Infinity;
    const pts: [number, number][] = [];
    for (let s = 0; s <= TRACK_LENGTH; s += 15) {
      const h = roadHeight(s);
      pts.push([s, h]);
      mn = Math.min(mn, h);
      mx = Math.max(mx, h);
    }
    const W = 300, H = 64, pad = 6;
    const xy = pts.map(([s, h]) => [
      (s / TRACK_LENGTH) * W,
      pad + (1 - (h - mn) / Math.max(mx - mn, 1)) * (H - pad * 2),
    ]);
    const linePath = xy.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    return { line: linePath, area: `${linePath} L${W},${H} L0,${H} Z`, minH: mn, maxH: mx };
  }, []);
  const pct = Math.min(1, distance / TRACK_LENGTH);
  const hNow = roadHeight(distance);
  const cy = 6 + (1 - (hNow - minH) / Math.max(maxH - minH, 1)) * (64 - 12);
  const downhill = Math.abs(gradePct);
  return (
    <div className="elev-card" dir="ltr">
      <div className="elev-head">
        <span><Mountain size={13} /> {faNum(altitude)} m</span>
        <span className="elev-grade"><TrendingDown size={13} /> {faNum(downhill, 0)}%</span>
      </div>
      <svg viewBox="0 0 300 64" preserveAspectRatio="none" className="elev-svg">
        <path d={area} className="elev-area" />
        <path d={line} className="elev-line" />
        <circle cx={pct * 300} cy={cy} r="4.5" className="elev-dot" />
      </svg>
      <div className="elev-labels"><span>شروع {faNum(Math.round(altitudeAt(0)))}م</span><span>پایان</span></div>
    </div>
  );
}

export function HillHUD(p: Props) {
  const t = p.telemetry;
  const progress = Math.min(100, (t.distance / TRACK_LENGTH) * 100);
  const urgent = t.timeLeft <= 12 && p.phase === "playing";
  const prevCondition = useRef(t.condition);
  const [healthHit, setHealthHit] = useState(false);
  useEffect(() => {
    if (t.condition < prevCondition.current) {
      setHealthHit(true);
      const id = window.setTimeout(() => setHealthHit(false), 500);
      prevCondition.current = t.condition;
      return () => window.clearTimeout(id);
    }
    prevCondition.current = t.condition;
  }, [t.condition]);
  return (
    <div className="hud">
      <div
        className="hud-vignette"
        style={{ opacity: 0.3 + Math.min(0.7, Math.max(0, t.speedKmh - 55) / 110) }}
      />

      <header className="hud-top">
        <div className="hud-brand">
          <strong>سراشیبی</strong>
          <small>ایستگاه {faNum(Math.min(t.gate, t.totalGates - 1))} از {faNum(t.totalGates - 1)} · بعدی {faNum(t.nextGateIn)} متر</small>
        </div>
        <div className={`hud-timer ${urgent ? "urgent" : ""}`}>
          <span>وقت باقی‌مانده</span>
          <strong dir="ltr">{faTime(t.timeLeft)}</strong>
        </div>
        <div className="hud-actions">
          <div className="hud-score">
            <span>امتیاز</span>
            <strong>{faNum(t.score)}</strong>
          </div>
          <div className="hud-icon-col">
            <button onClick={p.onPause} aria-label="مکث"><Pause size={16} /></button>
            <button onClick={p.onCamera} aria-label="دوربین"><Camera size={16} /></button>
            <button onClick={p.onMute} aria-label="صدا">{p.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
          </div>
        </div>
      </header>

      <div className="hud-progress" dir="ltr">
        <div className="hud-progress-fill" style={{ width: `${progress}%` }} />
        {[20, 40, 60, 80].map((g) => (
          <i key={g} className={`hud-gate-tick ${progress >= g ? "done" : ""}`} style={{ left: `${g}%` }} />
        ))}
        <span className="hud-progress-pos" style={{ left: `${progress}%` }} />
      </div>

      {(p.phase === "playing" || p.phase === "countdown") && (
        <div className={`hud-health${healthHit ? " hit" : ""}${t.condition <= 30 ? " danger" : ""}`}>
          <div className="hud-health-label">
            <Heart size={15} className="hud-heart" fill="currentColor" />
            <span>سلامت دوچرخه</span>
            <strong>{faNum(t.condition)}٪</strong>
          </div>
          <div className="hud-health-track">
            <i style={{ width: `${Math.max(0, Math.min(100, t.condition))}%` }} />
          </div>
        </div>
      )}

      {t.combo > 1 && (
        <div className="hud-combo"><span>ضریب</span><strong>×{faNum(t.combo)}</strong></div>
      )}

      {t.message && (
        <div className="hud-message" key={t.messageKey}><span />{t.message}<span /></div>
      )}

      {p.phase === "countdown" && (
        <div className="hud-countdown">
          <div className="hud-count-num" key={t.countdown}>{faNum(t.countdown)}</div>
          <p>آماده… پدال بزن وقتی چراغ سبز شد!</p>
        </div>
      )}

      <div className="hud-bottom">
        <ElevationProfile distance={t.distance} altitude={t.altitude} gradePct={t.gradePct} />

        <div className="hud-speedo" dir="ltr">
          {t.airborne && <span className="hud-air">هوایی!</span>}
          <div className="hud-speed-num">
            <strong>{faNum(Math.round(t.speedKmh))}</strong>
            <small>km/h</small>
          </div>
          <div className="hud-bars">
            <div className="hud-bar-row">
              <span><Zap size={12} /> انرژی</span>
              <div className="hud-bar"><i style={{ width: `${t.staminaPct}%` }} /></div>
            </div>
          </div>
        </div>

        <button className="hud-next" onClick={p.onRespawn}>
          <span className="hud-next-label"><Flag size={13} /> ایستگاه بعدی</span>
          <strong>{faNum(t.nextGateIn)}<small> متر</small></strong>
          <span className="hud-next-hint">برگشت با <kbd>R</kbd></span>
        </button>
      </div>

      <div className="hud-controls-hint">
        <span><kbd>W</kbd> پدال</span>
        <span><kbd>A</kbd><kbd>D</kbd> فرمان</span>
        <span><kbd>S</kbd> ترمز</span>
        <span><kbd>Shift</kbd> اسپرینت</span>
        <span><kbd>Space</kbd> پرش</span>
      </div>

      <div className="touch-controls">
        <div className="touch-side">
          <HoldButton label="چپ" onHold={(a) => p.onTouch("left", a)}><ChevronLeft size={28} /></HoldButton>
          <HoldButton label="راست" onHold={(a) => p.onTouch("right", a)}><ChevronRight size={28} /></HoldButton>
        </div>
        <div className="touch-side">
          <HoldButton label="زنگ" onTap={p.onBell}><Bell size={20} /></HoldButton>
          <HoldButton label="پرش" className="touch-hop" onTap={p.onHop}>پرش</HoldButton>
          <HoldButton label="ترمز" onHold={(a) => p.onTouch("brake", a)}>ترمز</HoldButton>
          <HoldButton label="اسپرینت" className="touch-sprint" onHold={(a) => p.onTouch("sprint", a)}><Zap size={20} /></HoldButton>
          <HoldButton label="پدال" className="touch-pedal" onHold={(a) => p.onTouch("pedal", a)}>پدال</HoldButton>
        </div>
      </div>
    </div>
  );
}
