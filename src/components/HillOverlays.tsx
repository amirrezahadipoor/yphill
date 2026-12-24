import { Flag, Gauge, Home, Play, RotateCcw, Timer, Trophy, Zap } from "lucide-react";
import { faNum, type GameResult } from "../game/track";

export function PauseOverlay({
  onResume,
  onRestart,
  onQuit,
}: {
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
}) {
  return (
    <div className="overlay">
      <div className="panel pause-panel">
        <p className="panel-kicker">مکث</p>
        <h2>یه استراحت کوتاه</h2>
        <p className="panel-sub">قراره برگردی و مسیر مارپیچ رو تموم کنی!</p>
        <button className="btn-primary" onClick={onResume}>
          <Play size={18} /> ادامه مسابقه <kbd>Esc</kbd>
        </button>
        <div className="btn-row">
          <button onClick={onRestart}><RotateCcw size={15} /> شروع دوباره</button>
          <button onClick={onQuit}><Home size={15} /> منوی اصلی</button>
        </div>
        <div className="panel-controls">
          <span><kbd>W</kbd> پدال</span>
          <span><kbd>A</kbd><kbd>D</kbd> فرمان</span>
          <span><kbd>S</kbd> ترمز</span>
          <span><kbd>Shift</kbd> اسپرینت</span>
          <span><kbd>Space</kbd> پرش</span>
          <span><kbd>C</kbd> دوربین</span>
        </div>
      </div>
    </div>
  );
}

export function ResultOverlay({
  result,
  onRestart,
  onQuit,
}: {
  result: GameResult;
  onRestart: () => void;
  onQuit: () => void;
}) {
  return (
    <div className="overlay">
      <div className={`panel result-panel ${result.success ? "" : "failed"}`}>
        <p className="panel-kicker">
          {result.success ? <><Trophy size={13} /> مسابقه تمام شد!</> : "مسابقه ناتمام موند"}
        </p>
        <div className="result-hero">
          <div>
            <h2>{result.success ? <>تو فوق‌العاده‌ای<span>!</span></> : <>نشد این دفعه<span>…</span></>}</h2>
            <p className="panel-sub">{result.reason}</p>
          </div>
          {result.success && (
            <div className="rank-medal">
              <span>رتبه</span>
              <strong dir="ltr">{result.rank}</strong>
              <small>{faNum(result.score)} امتیاز</small>
            </div>
          )}
        </div>
        <div className="result-stats">
          <div><Gauge size={16} /><span>حداکثر سرعت</span><strong>{faNum(result.topSpeedKmh)}<small> km/h</small></strong></div>
          <div><Timer size={16} /><span>زمان مسابقه</span><strong>{faNum(result.elapsed)}<small> ثانیه</small></strong></div>
          <div><Zap size={16} /><span>پرش‌ها</span><strong>{faNum(result.jumps)}</strong></div>
          <div><Flag size={16} /><span>ایستگاه‌ها</span><strong>{faNum(result.gates)} از {faNum(5)}</strong></div>
        </div>
        <div className="btn-row">
          <button className="btn-primary wide" onClick={onRestart}>
            <RotateCcw size={17} /> یه دست دیگه! <kbd>Enter</kbd>
          </button>
          <button onClick={onQuit}><Home size={15} /> منوی اصلی</button>
        </div>
      </div>
    </div>
  );
}
