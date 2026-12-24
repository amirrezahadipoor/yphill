import { useCallback, useEffect, useRef, useState } from "react";
import { HillHUD } from "./components/HillHUD";
import { HillMenu } from "./components/HillMenu";
import { PauseOverlay, ResultOverlay } from "./components/HillOverlays";
import { HillEngine } from "./game/HillEngine";
import {
  BIKES,
  START_ALTITUDE,
  type BikeSpec,
  type GamePhase,
  type GameResult,
  type Telemetry,
} from "./game/track";

const INITIAL_TELEMETRY: Telemetry = {
  speedKmh: 0, distance: 0, remaining: 3000, altitude: START_ALTITUDE, gradePct: -16,
  staminaPct: 100, condition: 100, timeLeft: 120, elapsed: 0, score: 0, combo: 1,
  gate: 0, totalGates: 5, nextGateIn: 300, countdown: 3, message: "", messageKey: 0,
  airborne: false, jumps: 0, camera: "rider", fps: 60,
};

function loadBikeIndex(): number {
  try {
    const id = localStorage.getItem("downhill-bike");
    const i = BIKES.findIndex((b) => b.id === id);
    return i >= 0 ? i : 0;
  } catch { return 0; }
}

function loadStageMode(): "day" | "night" | "random" {
  try {
    const m = localStorage.getItem("downhill-stage");
    return m === "night" || m === "random" ? m : "day";
  } catch { return "day"; }
}

function loadBest(): { score: number; rank: string } {
  try {
    const raw = localStorage.getItem("downhill-best-v1");
    if (raw) {
      const p = JSON.parse(raw) as { score?: number; rank?: string };
      if (typeof p.score === "number" && p.score > 0) return { score: p.score, rank: p.rank ?? "C" };
    }
  } catch { /* ignore */ }
  return { score: 0, rank: "—" };
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<HillEngine | null>(null);
  const phaseRef = useRef<GamePhase>("menu");
  const [phase, setPhase] = useState<GamePhase>("menu");
  const [bike, setBike] = useState<BikeSpec>(() => BIKES[loadBikeIndex()]);
  const [telemetry, setTelemetry] = useState<Telemetry>(INITIAL_TELEMETRY);
  const [result, setResult] = useState<GameResult | null>(null);
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem("downhill-muted") === "true"; } catch { return false; }
  });
  const [best, setBest] = useState(loadBest);
  const [stageMode, setStageMode] = useState<"day" | "night" | "random">(loadStageMode);
  const [engineError, setEngineError] = useState("");

  const start = useCallback(() => {
    setResult(null);
    engineRef.current?.start(bike);
  }, [bike]);

  useEffect(() => { phaseRef.current = phase; }, [phase]);

  useEffect(() => {
    try { localStorage.setItem("downhill-muted", String(muted)); } catch { /* ignore */ }
    engineRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    try { localStorage.setItem("downhill-stage", stageMode); } catch { /* ignore */ }
    engineRef.current?.setStageMode(stageMode);
  }, [stageMode]);

  useEffect(() => {
    try { localStorage.setItem("downhill-bike", bike.id); } catch { /* ignore */ }
    if (phaseRef.current === "menu") engineRef.current?.preview(bike);
  }, [bike]);

  useEffect(() => {
    if (!canvasRef.current) return;
    let engine: HillEngine | null = null;
    try {
      engine = new HillEngine(canvasRef.current, {
        onTelemetry: setTelemetry,
        onPhase: (p) => {
          phaseRef.current = p;
          setPhase(p);
          if (p === "countdown") setResult(null);
        },
        onFinish: (r) => {
          setResult(r);
          if (r.success) {
            setBest((prev) => {
              const next = r.score > prev.score ? { score: r.score, rank: r.rank } : prev;
              try { localStorage.setItem("downhill-best-v1", JSON.stringify(next)); } catch { /* ignore */ }
              return next;
            });
          }
        },
        onPauseRequest: () => {
          const cur = phaseRef.current;
          if (cur === "playing" || cur === "countdown") engine?.pause();
          else if (cur === "paused") engine?.resume();
        },
      }, BIKES[loadBikeIndex()]);
      engineRef.current = engine;
      engine.setStageMode(loadStageMode());
      if (import.meta.env.DEV) {
        (window as unknown as Record<string, unknown>).__downhillEngine = engine;
      }
      try { engine.setMuted(localStorage.getItem("downhill-muted") === "true"); } catch { /* ignore */ }
    } catch (err) {
      console.error(err);
      setEngineError("مرورگر شما نتوانست WebGL را اجرا کند. شتاب‌دهنده‌ی سخت‌افزاری را فعال کنید یا از یک مرورگر به‌روز (کروم، اج، فایرفاکس یا سافاری) استفاده کنید.");
    }
    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Enter" && (phaseRef.current === "menu" || phaseRef.current === "finished")) start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [start]);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden && (phaseRef.current === "playing" || phaseRef.current === "countdown")) {
        engineRef.current?.pause();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  const quit = () => {
    setResult(null);
    engineRef.current?.toMenu();
  };

  return (
    <div className="game-root">
      <canvas ref={canvasRef} className="game-canvas" aria-label="بازی سه‌بعدی دوچرخه‌سواری سرپایینی" />
      <div className="film-grain" />

      {phase === "menu" && !engineError && (
        <HillMenu
          bike={bike}
          onBike={setBike}
          onStart={start}
          muted={muted}
          onMute={() => setMuted((m) => !m)}
          onFullscreen={fullscreen}
          bestScore={best.score}
          bestRank={best.rank}
          stageMode={stageMode}
          onStage={setStageMode}
        />
      )}

      {(phase === "playing" || phase === "countdown") && (
        <HillHUD
          telemetry={telemetry}
          phase={phase}
          muted={muted}
          onPause={() => engineRef.current?.pause()}
          onCamera={() => engineRef.current?.toggleCamera()}
          onMute={() => setMuted((m) => !m)}
          onRespawn={() => engineRef.current?.respawn()}
          onTouch={(c, a) => engineRef.current?.setTouch(c, a)}
          onHop={() => engineRef.current?.hop()}
          onBell={() => engineRef.current?.ringBell()}
        />
      )}

      {phase === "paused" && (
        <PauseOverlay
          onResume={() => engineRef.current?.resume()}
          onRestart={start}
          onQuit={quit}
        />
      )}

      {phase === "finished" && result && (
        <ResultOverlay result={result} onRestart={start} onQuit={quit} />
      )}

      {engineError && (
        <div className="webgl-error">
          <span>WEBGL UNAVAILABLE</span>
          <h1>بازی بالا نمی‌آید!</h1>
          <p>{engineError}</p>
          <button onClick={() => window.location.reload()}>تلاش دوباره</button>
        </div>
      )}
    </div>
  );
}
