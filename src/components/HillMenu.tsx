import {
  Flag,
  Gauge,
  Mountain,
  Pause,
  Play,
  Trophy,
  Camera,
  Volume2,
  VolumeX,
  Wind,
  Zap,
  Maximize,
  Sun,
  Moon,
  Shuffle,
} from "lucide-react";
import { BIKES, BUILD_VERSION, faNum, type BikeSpec } from "../game/track";

interface Props {
  bike: BikeSpec;
  onBike: (b: BikeSpec) => void;
  onStart: () => void;
  muted: boolean;
  onMute: () => void;
  onFullscreen: () => void;
  bestScore: number;
  bestRank: string;
  stageMode: "day" | "night" | "random";
  onStage: (m: "day" | "night" | "random") => void;
}

export function HillMenu({ bike, onBike, onStart, muted, onMute, onFullscreen, bestScore, bestRank, stageMode, onStage }: Props) {
  return (
    <div className="hill-menu">
      <div className="hm-shade" />
      <header className="hm-header">
        <div className="hm-brand">
          <span className="hm-logo"><Mountain size={22} /></span>
          <div>
            <strong>سراشیبی</strong>
            <small>DOWNHILL · 3000M</small>
          </div>
        </div>
        <div className="hm-header-actions">
          {bestScore > 0 && (
            <span className="hm-best"><Trophy size={14} /> بهترین رکورد: {faNum(bestScore)} <b>({bestRank})</b></span>
          )}
          <button className="hm-icon-btn" onClick={onMute} aria-label="صدا">
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <button className="hm-icon-btn" onClick={onFullscreen} aria-label="تمام‌صفحه">
            <Maximize size={17} />
          </button>
        </div>
      </header>

      <main className="hm-main">
        <section className="hm-hero">
          <p className="hm-kicker"><Flag size={14} /> مسیر مارپیچ سنگ‌فرش اروپایی · پارکور دوچرخه · شیب تا ۳۲٪</p>
          <h1>فقط<br />سرپایینی!<span className="hm-dot">.</span></h1>
          <p className="hm-copy">
            یک کوچه‌ی باریک سنگ‌فرش اروپایی بین خانه‌های نیمه‌چوبی قدیمی که مثل مارپیچ دور خودش می‌پیچه و با شیب تندِ
            پیوسته تا بالای ۱۴۰ کیلومتر سرعت می‌گیری. از روی سکوهای چوبی و لبه‌های سنگی پرواز کن، از پله‌های سنگی رد شو،
            دور بشکه‌ها و میزهای کافه بچرخ — این یه پارکور دوچرخه‌سواری واقعیه، با دید اول‌شخصِ فقط‌فرمون!
          </p>
          <div className="hm-features">
            <span><Mountain size={15} /> شیب تند ۳۲٪ · افت ۶۲۰ متری</span>
            <span><Camera size={15} /> دید اول‌شخص · فقط فرمون</span>
            <span><Zap size={15} /> سکو · لبه‌ی پرشی · پله سنگی</span>
            <span><Wind size={15} /> سرعت تا ۱۴۰+</span>
          </div>
          <button className="hm-start" onClick={onStart}>
            <span className="hm-start-icon"><Play size={24} /></span>
            <span>
              <small>شروع مسابقه</small>
              <strong>بزن بریم!</strong>
            </span>
            <Gauge size={20} />
          </button>
        </section>

        <section className="hm-panel">
          <div className="hm-panel-title">
            <span>مرحله رو انتخاب کن</span>
            <small>STAGE</small>
          </div>
          <div className="hm-stages">
            <button className={`hm-stage ${stageMode === "day" ? "selected" : ""}`} onClick={() => onStage("day")}>
              <Sun size={17} />
              <span><strong>مرحله روز</strong><small>کوچه‌ی اروپایی · همون قبلی</small></span>
            </button>
            <button className={`hm-stage ${stageMode === "night" ? "selected" : ""}`} onClick={() => onStage("night")}>
              <Moon size={17} />
              <span><strong>شب نئونی</strong><small>تابلوهای نئون · خیابان خیسِ شیشه‌ای</small></span>
            </button>
            <button className={`hm-stage ${stageMode === "random" ? "selected" : ""}`} onClick={() => onStage("random")}>
              <Shuffle size={17} />
              <span><strong>تصادفی</strong><small>هر اجرا یه حال‌وهوا</small></span>
            </button>
          </div>
          <div className="hm-panel-title" style={{ marginTop: 16 }}>
            <span>دوچرخه‌ات رو انتخاب کن</span>
            <small>BIKE</small>
          </div>
          <div className="hm-bikes">
            {BIKES.map((b) => (
              <button
                key={b.id}
                className={`hm-bike ${b.id === bike.id ? "selected" : ""}`}
                style={{ "--bike-color": b.color } as React.CSSProperties}
                onClick={() => onBike(b)}
              >
                <span className="hm-bike-dot" />
                <span className="hm-bike-text">
                  <strong>{b.nameFa}</strong>
                  <small>{b.nameEn} · حداکثر سرعت {faNum(b.topSpeed * 3.6)} کیلومتر</small>
                </span>
              </button>
            ))}
          </div>
          <p className="hm-bike-desc">{bike.descFa}</p>
          <div className="hm-stats">
            <div><span>سرعت</span><div className="hm-bar"><i style={{ width: `${Math.min(100, (bike.topSpeed / 16) * 100)}%` }} /></div></div>
            <div><span>شتاب</span><div className="hm-bar"><i style={{ width: `${Math.min(100, (bike.acceleration / 5) * 100)}%` }} /></div></div>
            <div><span>فرمان</span><div className="hm-bar"><i style={{ width: `${Math.min(100, (bike.handling / 1.2) * 100)}%` }} /></div></div>
            <div><span>انرژی</span><div className="hm-bar"><i style={{ width: `${Math.min(100, (bike.stamina / 160) * 100)}%` }} /></div></div>
          </div>
          <div className="hm-tip">
            <Pause size={15} />
            <p><strong>نکته‌ی طلایی:</strong> پیچ‌های مارپیچ تو رو به بیرون پرتاب می‌کنن؛ به داخل پیچ فرمان بده و قبل از بشکه‌ها و میزهای کافه سرعتتو کم کن. روی سکوها سرعتت هرچه بیشتر، پروازت بلندتر — و با Space از روی موانع بپر!</p>
          </div>
        </section>
      </main>

      <footer className="hm-footer">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> حرکت و فرمان</span>
        <span><kbd>Shift</kbd> اسپرینت</span>
        <span><kbd>Space</kbd> پرش</span>
        <span><kbd>S</kbd> ترمز</span>
        <span><kbd>E</kbd> زنگ</span>
        <span><kbd>C</kbd> عوض کردن دوربین</span>
        <span><kbd>R</kbd> برگشت به ایستگاه</span>
        <span>نسخه‌ی بازی: <bdi>{BUILD_VERSION}</bdi></span>
      </footer>
    </div>
  );
}
