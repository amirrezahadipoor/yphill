import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { AudioSystem } from "./AudioSystem";
import { Bicycle } from "./Bicycle";
import { HillWorld } from "./HillWorld";
import { disposeObject, mulberry32 } from "./procedural";
import {
  DROPS,
  GATE_S,
  LANDING_PADS,
  RAMPS,
  STAIRS,
  TRACK_LENGTH,
  altitudeAt,
  curvatureAt,
  xLimitAt,
  gradeAt,
  headingAt,
  pathFrameAt,
  pitchAt,
  rankFor,
  roadHeight,
  type BikeSpec,
  type ControlName,
  type GamePhase,
  type GameResult,
  type Telemetry,
} from "./track";

interface Callbacks {
  onTelemetry: (t: Telemetry) => void;
  onPhase: (p: GamePhase) => void;
  onFinish: (r: GameResult) => void;
  onPauseRequest: () => void;
}

const START_TIME = 120;
const GATE_TIME_BONUS = 0;
const CONFETTI_N = 500;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _fr = { x: 0, z: 0, yaw: 0 };

function angleLerp(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class HillEngine {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private gtaoPass: GTAOPass;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(64, 1, 0.08, 900);
  private world: HillWorld;
  private bike: Bicycle;
  private audio = new AudioSystem();
  private cb: Callbacks;

  private raf = 0;
  private lastNow = 0;
  private resizeObs: ResizeObserver;
  private disposed = false;
  private elapsed = 0;

  private phase: GamePhase = "menu";
  private spec: BikeSpec;
  private stageMode: "day" | "night" | "random" = "day";
  private cameraMode: "chase" | "rider" = "rider"; // first-person handlebar view by default

  // rider state — s = distance along the winding alley, x = lateral offset
  private s = 0;
  private x = 0;
  private vx = 0;
  private v = 0; // forward speed m/s along the road
  private vy = 0;
  private airY = 0;
  private grounded = true;
  private airTime = 0;
  private jumps = 0;

  private stamina = 100;
  private condition = 100;
  private obstacleCooldown = 0;
  private wallCooldown = 0;
  private wobbleTimer = 0;

  private scrapeIntensity = 0;
  private scrapeSide = 0;
  private scrapeFlash = 0;
  private sparkAcc = 0;
  private sparkCursor = 0;
  private sparkPos = new Float32Array(260 * 3);
  private sparkVel = new Float32Array(260 * 3);
  private sparkLife = new Float32Array(260);
  private sparkPoints?: THREE.Points;
  private sparkLight?: THREE.PointLight;
  private steerSmooth = 0;
  private awardedObstacles = new Set<number>();
  private hopQueued = false;

  private timeLeft = START_TIME;
  private raceTime = 0;
  private score = 0;
  private combo = 1;
  private comboTimer = 0;
  private gateIdx = 0; // regular gates (300…1200) passed
  private countdown = 3;
  private finishSent = false;
  private topSpeed = 0;

  // visuals
  private playerWorld = new THREE.Vector3(0, 0, 0);
  private camPos = new THREE.Vector3(0, 2.4, 6);
  private lookPos = new THREE.Vector3(0, 1, -6);
  private yawVis = headingAt(0);
  private pitchVis = 0;
  private steerVis = 0;
  private leanVis = 0;
  private shake = 0;

  // particles (confetti)
  private confetti: THREE.Points;
  private confettiPos = new Float32Array(CONFETTI_N * 3);
  private confettiCol = new Float32Array(CONFETTI_N * 3);
  private confettiVel: THREE.Vector3[] = [];
  private confettiLife = new Float32Array(CONFETTI_N);
  private confettiCursor = 0;
  private prand = mulberry32(4242);

  // input / perf
  private keys = new Set<string>();
  private touch: Record<ControlName, boolean> = { left: false, right: false, pedal: false, brake: false, sprint: false };
  private gamepadPrev: boolean[] = [];
  private fps = 60;
  private fpsFrames = 0;
  private frameCount = 0;
  private fpsTime = 0;
  private lowFpsStreak = 0;
  private qualityLevel = 0;
  private isCoarse = false;
  private usePostProcessing = true;
  private telemetryTimer = 0;
  private pedaling = false;
  private message = "";
  private messageKey = 0;
  private messageTimeout = 0;

  constructor(canvas: HTMLCanvasElement, cb: Callbacks, initialSpec: BikeSpec) {
    this.cb = cb;
    this.spec = initialSpec;
    this.isCoarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const weakDevice = this.isCoarse
      || (nav.hardwareConcurrency != null && nav.hardwareConcurrency <= 4)
      || (nav.deviceMemory != null && nav.deviceMemory <= 4);
    const veryWeakDevice = this.isCoarse
      || (nav.hardwareConcurrency != null && nav.hardwareConcurrency <= 2)
      || (nav.deviceMemory != null && nav.deviceMemory <= 2);
    this.qualityLevel = veryWeakDevice ? 2 : weakDevice ? 1 : (nav.hardwareConcurrency != null && nav.hardwareConcurrency >= 8 ? 0 : 1);
    const initialRatio = veryWeakDevice ? 0.72 : weakDevice ? 0.9 : 1.25;
    this.usePostProcessing = false;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: this.qualityLevel === 0, powerPreference: "high-performance", alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isCoarse ? 1.25 : initialRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;

    // outdoor image-based lighting: gradient sky dome + ground bounce +
    // a bright sun card, baked to PMREM — wet stone and glass pick up
    // believable sky reflections instead of studio-box highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const envSkyGeo = new THREE.SphereGeometry(50, 24, 16);
    const envColors: number[] = [];
    const envPos = envSkyGeo.getAttribute("position");
    const topC = new THREE.Color(0x5f93c8);
    const horC = new THREE.Color(0xe9dab9);
    const botC = new THREE.Color(0x77694f);
    const tmpC = new THREE.Color();
    for (let i = 0; i < envPos.count; i++) {
      const yy = envPos.getY(i) / 50;
      if (yy > 0) tmpC.copy(horC).lerp(topC, Math.pow(yy, 0.6));
      else tmpC.copy(horC).lerp(botC, Math.min(1, -yy * 2.2));
      envColors.push(tmpC.r, tmpC.g, tmpC.b);
    }
    envSkyGeo.setAttribute("color", new THREE.Float32BufferAttribute(envColors, 3));
    envScene.add(new THREE.Mesh(envSkyGeo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })));
    const sunMat = new THREE.MeshBasicMaterial();
    sunMat.color.setRGB(7, 5.6, 3.8);
    const sunBall = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), sunMat);
    sunBall.position.set(-18, 41, 13);
    envScene.add(sunBall);
    const groundDisc = new THREE.Mesh(
      new THREE.CircleGeometry(48, 24),
      new THREE.MeshBasicMaterial({ color: 0x6f6250 }),
    );
    groundDisc.rotation.x = -Math.PI / 2;
    groundDisc.position.y = -6;
    envScene.add(groundDisc);
    this.scene.environment = pmrem.fromScene(envScene, 0.05).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.world = new HillWorld(this.scene);
    if (this.qualityLevel >= 1) {
      this.world.sun.shadow.mapSize.set(
        this.qualityLevel >= 2 ? 1024 : 1536,
        this.qualityLevel >= 2 ? 1024 : 1536,
      );
    }
    this.bike = new Bicycle(initialSpec.color);
    this.bike.group.rotation.order = "YXZ";
    this.scene.add(this.bike.group);
    this.initSparks();

    // confetti pool
    for (let i = 0; i < CONFETTI_N; i++) {
      this.confettiVel.push(new THREE.Vector3());
      this.confettiPos[i * 3 + 1] = -999;
    }
    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute("position", new THREE.BufferAttribute(this.confettiPos, 3));
    cGeo.setAttribute("color", new THREE.BufferAttribute(this.confettiCol, 3));
    this.confetti = new THREE.Points(cGeo, new THREE.PointsMaterial({
      size: 0.16, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false,
    }));
    this.confetti.frustumCulled = false;
    this.scene.add(this.confetti);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtaoPass = new GTAOPass(this.scene, this.camera);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.enabled = false;
    this.gtaoPass.blendIntensity = veryWeakDevice ? 0 : weakDevice ? 0.46 : 0.62;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.58,
      distanceExponent: 1.08,
      thickness: 0.82,
      distanceFallOff: 1.0,
      scale: 1,
      samples: veryWeakDevice ? 6 : weakDevice ? 8 : 12,
      screenSpaceRadius: true,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 9,
      depthPhi: 22,
      normalPhi: 28,
      radius: 3,
      radiusExponent: 1,
      rings: 2,
      samples: veryWeakDevice ? 4 : weakDevice ? 6 : 10,
    });
    this.composer.addPass(this.gtaoPass);
    this.composer.addPass(new OutputPass());

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas.parentElement ?? canvas);
    this.resize();
    window.addEventListener("keydown", this.onKeyDown, { passive: false });
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);

    this.snapToStart();
    this.lastNow = performance.now() / 1000;
    this.animate();
  }

  // ── input ─────────────────────────────────────────────────────────────────
  private onKeyDown = (e: KeyboardEvent) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code) && this.phase !== "menu") {
      e.preventDefault();
    }
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === "Space") this.hopQueued = true;
    if (e.code === "KeyC" && this.phase !== "menu") this.toggleCamera();
    if (e.code === "KeyR" && this.phase === "playing") this.respawn();
    if (e.code === "KeyE" && this.phase === "playing") this.ringBell();
    if (e.code === "Escape" || e.code === "KeyP") this.cb.onPauseRequest();
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  private onBlur = () => {
    this.keys.clear();
    (Object.keys(this.touch) as ControlName[]).forEach((k) => { this.touch[k] = false; });
  };

  private resize() {
    const parent = this.renderer.domElement.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
  }

  setTouch(control: ControlName, active: boolean) {
    this.touch[control] = active;
    if (active) this.audio.unlock();
  }
  hop() { this.hopQueued = true; this.audio.unlock(); }
  ringBell() {
    if (this.phase !== "playing") return;
    this.audio.unlock();
    this.audio.bell();
    this.showMessage("زنگ دوچرخه! 🔔", 1.4);
  }
  toggleCamera() {
    this.cameraMode = this.cameraMode === "chase" ? "rider" : "chase";
    this.bike.setFirstPerson(this.cameraMode === "rider");
    this.showMessage(this.cameraMode === "rider" ? "دوربین اول‌شخص — فقط فرمون" : "دوربین تعقیب", 1.1);
    this.snapCamera();
  }
  setMuted(m: boolean) { this.audio.setMuted(m); }

  // ── flow ──────────────────────────────────────────────────────────────────
  private setPhase(p: GamePhase) {
    this.phase = p;
    this.cb.onPhase(p);
  }

  preview(spec: BikeSpec) {
    if (this.phase !== "menu") return;
    this.spec = spec;
    this.bike.setColor(spec.color);
    this.snapToStart();
  }

  private snapToStart() {
    this.s = 0; this.x = 0; this.vx = 0; this.v = 0;
    this.vy = 0; this.airY = 0; this.grounded = true;
    this.yawVis = headingAt(0);
    this.pitchVis = pitchAt(0);
    const fr = pathFrameAt(0, 0, _fr);
    this.playerWorld.set(fr.x, roadHeight(0), fr.z);
    this.bike.group.position.copy(this.playerWorld);
    this.bike.group.rotation.set(this.pitchVis, this.yawVis, 0);
    // menu orbit shows the whole bike + rider
    this.bike.setFirstPerson(false);
    this.snapCamera();
    this.emitTelemetry();
  }

  private menuCamPos(out: THREE.Vector3) {
    const fx = Math.sin(this.yawVis), fz = Math.cos(this.yawVis);
    const rx = -Math.cos(this.yawVis), rz = Math.sin(this.yawVis);
    const sway = Math.sin(this.elapsed * 0.22) * 1.15;
    out.set(
      this.playerWorld.x - fx * 4.4 + rx * sway,
      this.playerWorld.y + 1.85 + Math.sin(this.elapsed * 0.35) * 0.3,
      this.playerWorld.z - fz * 4.4 + rz * sway,
    );
  }

  private snapCamera() {
    if (this.phase === "menu") {
      this.menuCamPos(this.camPos);
      const fx = Math.sin(this.yawVis), fz = Math.cos(this.yawVis);
      this.lookPos.set(
        this.playerWorld.x + fx * 2.5,
        this.playerWorld.y + 1.0,
        this.playerWorld.z + fz * 2.5,
      );
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.lookPos);
      return;
    }
    const fr = pathFrameAt(this.s, this.x, _fr);
    this.playerWorld.set(fr.x, roadHeight(this.s) + this.airY, fr.z);
    if (this.cameraMode === "rider") {
      this.bike.group.position.copy(this.playerWorld);
      this.bike.group.rotation.set(this.pitchVis, this.yawVis, 0);
      this.bike.group.updateMatrixWorld(true);
      _v1.set(0, 1.58, 0.22);
      this.bike.group.localToWorld(_v1);
      this.camPos.copy(_v1);
      const af = pathFrameAt(this.s + 7.5, this.x, _fr);
      this.lookPos.set(af.x, roadHeight(this.s + 7.5) + 0.72, af.z);
    } else {
      const camS = Math.max(this.s - 5.6, -6);
      const bf = pathFrameAt(camS, this.x * 0.85, _fr);
      this.camPos.set(bf.x, roadHeight(camS) + 2.4, bf.z);
      const af = pathFrameAt(this.s + 7, this.x, _fr);
      this.lookPos.set(af.x, roadHeight(this.s + 7) + 1.1, af.z);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookPos);
  }

  /** Welding-spark particle pool + contact flash light for wall scrapes. */
  private initSparks() {
    for (let i = 0; i < 260; i++) this.sparkPos[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3));
    const cnv = document.createElement("canvas");
    cnv.width = cnv.height = 64;
    const g = cnv.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,214,140,0.9)");
    grad.addColorStop(1, "rgba(255,140,40,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const mat = new THREE.PointsMaterial({
      size: 0.055, map: new THREE.CanvasTexture(cnv), transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffcf90,
    });
    this.sparkPoints = new THREE.Points(geo, mat);
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 5;
    this.scene.add(this.sparkPoints);
    this.sparkLight = new THREE.PointLight(0xffa63d, 0, 7.5, 2);
    this.scene.add(this.sparkLight);
  }

  /** Emits/animates scrape sparks and drives the grind soundtrack level. */
  private updateSparks(dt: number) {
    if (!this.sparkPoints || !this.sparkPos) return;
    const playing = this.phase === "playing";
    if (playing && this.scrapeIntensity > 0.04 && this.scrapeSide !== 0) {
      this.sparkAcc += (26 + this.scrapeIntensity * 135 + Math.abs(this.v) * 2.6) * dt;
      let n = Math.floor(this.sparkAcc);
      this.sparkAcc -= n;
      n = Math.min(n, 14);
      if (n > 0) {
        const fr2 = pathFrameAt(this.s + 0.45, this.x + this.scrapeSide * 0.3, _fr); // at the front wheel, visible in FP
        const ox = fr2.x, oz = fr2.z;
        const oy = roadHeight(this.s) + 0.68 + this.airY * 0.5;
        const yaw = fr2.yaw;
        const latX = -Math.cos(yaw), latZ = Math.sin(yaw);
        const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
        const away = -this.scrapeSide;
        for (let k = 0; k < n; k++) {
          const i = this.sparkCursor;
          this.sparkCursor = (this.sparkCursor + 1) % 260;
          const i3 = i * 3;
          this.sparkPos[i3] = ox + (Math.random() - 0.5) * 0.12;
          this.sparkPos[i3 + 1] = oy + (Math.random() - 0.5) * 0.3;
          this.sparkPos[i3 + 2] = oz + (Math.random() - 0.5) * 0.12;
          const sp = 0.8 + Math.random() * 2.6 * (0.5 + this.scrapeIntensity);
          const ride = this.v * 0.92 + (Math.random() * 2.4 - 0.5);
          this.sparkVel[i3] = latX * away * sp + fwdX * ride + (Math.random() - 0.5) * 0.7;
          this.sparkVel[i3 + 1] = 1.2 + Math.random() * 3.2;
          this.sparkVel[i3 + 2] = latZ * away * sp + fwdZ * ride + (Math.random() - 0.5) * 0.7;
          this.sparkLife[i] = 0.35 + Math.random() * 0.65;
        }
        if (this.sparkLight) {
          this.sparkLight.position.set(ox, oy + 0.15, oz);
          this.sparkLight.intensity =
            5 + this.scrapeIntensity * 30 * (0.55 + Math.random() * 0.8) + this.scrapeFlash * 55;
        }
      }
    } else if (this.sparkLight) {
      this.sparkLight.intensity *= Math.exp(-dt * 16);
      if (this.sparkLight.intensity < 0.05) this.sparkLight.intensity = 0;
    }
    this.scrapeFlash *= Math.exp(-dt * 9);
    const floorY = roadHeight(this.s) + 0.04;
    for (let i = 0; i < 260; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      const i3 = i * 3;
      if (this.sparkLife[i] <= 0) { this.sparkPos[i3 + 1] = -9999; continue; }
      this.sparkVel[i3 + 1] -= 7.5 * dt;
      this.sparkPos[i3] += this.sparkVel[i3] * dt;
      this.sparkPos[i3 + 1] += this.sparkVel[i3 + 1] * dt;
      this.sparkPos[i3 + 2] += this.sparkVel[i3 + 2] * dt;
      if (this.sparkPos[i3 + 1] < floorY) {
        this.sparkPos[i3 + 1] = floorY;
        this.sparkVel[i3 + 1] *= -0.38;
        this.sparkVel[i3] *= 0.72;
        this.sparkVel[i3 + 2] *= 0.72;
      }
    }
    (this.sparkPoints.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    this.audio.setScrape(playing ? this.scrapeIntensity : 0);
  }

  setStageMode(mode: "day" | "night" | "random") {
    this.stageMode = mode;
    if (mode !== "random") this.applyTheme(mode);
  }

  private applyTheme(theme: "day" | "night") {
    this.world.setTheme(theme);
    this.renderer.toneMappingExposure = theme === "night" ? 1.08 : 1.22;
  }

  start(spec: BikeSpec) {
    this.audio.unlock();
    this.spec = spec;
    this.bike.setColor(spec.color);
    this.bike.setFirstPerson(this.cameraMode === "rider");
    if (this.stageMode === "random") this.applyTheme(Math.random() < 0.5 ? "day" : "night");
    this.world.resetRun();
    this.awardedObstacles.clear();
    this.s = 0; this.x = 0; this.vx = 0; this.v = 0;
    this.vy = 0; this.airY = 0; this.grounded = true; this.airTime = 0;
    this.jumps = 0;
    this.stamina = spec.stamina;
    this.condition = 100;
    this.obstacleCooldown = 0; this.wallCooldown = 0; this.wobbleTimer = 0; this.steerSmooth = 0;
    this.scrapeIntensity = 0; this.scrapeSide = 0; this.scrapeFlash = 0; this.sparkAcc = 0;

    this.timeLeft = START_TIME;
    this.raceTime = 0;
    this.score = 0;
    this.combo = 1; this.comboTimer = 0;
    this.gateIdx = 0;
    this.countdown = 3.2;
    this.finishSent = false;
    this.topSpeed = 0;
    this.shake = 0;
    this.message = ""; this.messageTimeout = 0;
    this.cameraMode = "rider";
    this.bike.setFirstPerson(true);
    this.yawVis = headingAt(0);
    this.pitchVis = pitchAt(0);
    this.snapCamera();
    this.setPhase("countdown");
    this.emitTelemetry();
  }

  restart() { this.start(this.spec); }

  pause() {
    if (this.phase !== "playing" && this.phase !== "countdown") return;
    this.setPhase("paused");
    this.keys.clear();
  }
  resume() {
    if (this.phase !== "paused") return;
    this.audio.unlock();
    this.lastNow = performance.now() / 1000;
    this.setPhase("playing");
  }
  toMenu() {
    this.setPhase("menu");
    this.v = 0;
    this.keys.clear();
    this.snapToStart();
  }

  respawn() {
    if (this.phase !== "playing") return;
    const gateS = this.gateIdx > 0 ? GATE_S[this.gateIdx - 1] : 0;
    this.s = gateS + 1;
    this.x = 0; this.vx = 0; this.v = 0;
    this.vy = 0; this.airY = 0; this.grounded = true; this.airTime = 0;
    this.condition = Math.max(this.condition, 35);
    this.timeLeft = Math.max(0, this.timeLeft - 5);
    this.combo = 1;
    this.showMessage("برگشتی به خط! ‎−۵ ثانیه", 2);
    this.snapCamera();
  }

  // ── helpers ───────────────────────────────────────────────────────────────
  private showMessage(text: string, dur = 2) {
    this.message = text;
    this.messageTimeout = dur;
    this.messageKey++;
  }

  private burst(center: THREE.Vector3, count = 110, power = 5) {
    const palette = [0xd8ff45, 0xff5d38, 0x5bd9ff, 0xffd23e, 0xff6ec7, 0xffffff];
    const col = new THREE.Color();
    for (let n = 0; n < count; n++) {
      const i = this.confettiCursor;
      this.confettiCursor = (this.confettiCursor + 1) % CONFETTI_N;
      this.confettiPos[i * 3] = center.x + (this.prand() - 0.5) * 1.4;
      this.confettiPos[i * 3 + 1] = center.y + (this.prand() - 0.5) * 0.8;
      this.confettiPos[i * 3 + 2] = center.z + (this.prand() - 0.5) * 1.4;
      this.confettiVel[i].set(
        (this.prand() - 0.5) * power * 2,
        2.2 + this.prand() * 4.6,
        (this.prand() - 0.5) * power * 2,
      );
      col.set(palette[Math.floor(this.prand() * palette.length)]);
      this.confettiCol[i * 3] = col.r;
      this.confettiCol[i * 3 + 1] = col.g;
      this.confettiCol[i * 3 + 2] = col.b;
      this.confettiLife[i] = 1.1 + this.prand() * 0.9;
    }
    (this.confetti.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateConfetti(dt: number) {
    let any = false;
    for (let i = 0; i < CONFETTI_N; i++) {
      if (this.confettiLife[i] <= 0) continue;
      any = true;
      this.confettiLife[i] -= dt;
      const vel = this.confettiVel[i];
      if (this.confettiLife[i] <= 0) {
        this.confettiPos[i * 3 + 1] = -999;
        continue;
      }
      vel.y -= 5.2 * dt;
      vel.multiplyScalar(1 - dt * 0.35);
      this.confettiPos[i * 3] += vel.x * dt;
      this.confettiPos[i * 3 + 1] += vel.y * dt;
      this.confettiPos[i * 3 + 2] += vel.z * dt;
    }
    if (any) (this.confetti.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  }

  private readInput() {
    const down = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    let pedal = this.touch.pedal || down("KeyW", "ArrowUp");
    let brake = this.touch.brake || down("KeyS", "ArrowDown");
    let steer = (this.touch.right || down("KeyD", "ArrowRight") ? 1 : 0)
      - (this.touch.left || down("KeyA", "ArrowLeft") ? 1 : 0);
    let sprint = this.touch.sprint || down("ShiftLeft", "ShiftRight");
    const gp = navigator.getGamepads?.()[0];
    if (gp) {
      const ax = Math.abs(gp.axes[0]) > 0.16 ? gp.axes[0] : 0;
      if (ax !== 0) steer = THREE.MathUtils.clamp(ax, -1, 1);
      pedal = pedal || (gp.buttons[7]?.value ?? 0) > 0.15 || gp.buttons[0]?.pressed === true;
      brake = brake || (gp.buttons[6]?.value ?? 0) > 0.15 || gp.buttons[1]?.pressed === true;
      sprint = sprint || gp.buttons[5]?.pressed === true;
      const pressed = (i: number) => gp.buttons[i]?.pressed === true;
      if (pressed(2) && !this.gamepadPrev[2]) this.hopQueued = true;
      if (pressed(3) && !this.gamepadPrev[3]) this.ringBell();
      if (pressed(8) && !this.gamepadPrev[8] && this.phase !== "menu") this.toggleCamera();
      if (pressed(9) && !this.gamepadPrev[9]) this.cb.onPauseRequest();
      gp.buttons.forEach((b, i) => { this.gamepadPrev[i] = b.pressed; });
    }
    return { pedal, brake, sprint, steer };
  }

  // ── physics ───────────────────────────────────────────────────────────────
  private stepPhysics(h: number, input: { pedal: boolean; brake: boolean; sprint: boolean; steer: number }) {
    const prevS = this.s;
    const grade = gradeAt(this.s);
    const slopeAngle = Math.atan(grade);
    const sprinting = input.sprint && input.pedal && this.stamina > 0.5 && this.v > 0.5;
    const topSpeed = this.spec.topSpeed * (sprinting ? 1.18 : 1);

    // gravity along the slope — the whole track descends, so this mostly pushes us forward
    let a = -9.81 * Math.sin(slopeAngle);

    // pedalling
    if (input.pedal && this.v < topSpeed) {
      const ratio = THREE.MathUtils.clamp(1 - Math.max(this.v, 0) / topSpeed, 0, 1);
      a += this.spec.acceleration * (sprinting ? 1.3 : 1) * Math.pow(Math.max(ratio, 0.12), 0.75);
    }
    // rolling resistance + aero drag
    a -= Math.sign(this.v) * 0.32; // cobblestones roll heavy
    a -= 0.0011 * this.v * Math.abs(this.v);

    // braking (holds the bike still on a hill when v ≈ 0)
    if (input.brake) {
      const decel = 7.2 + Math.abs(this.v) * 0.1;
      if (Math.abs(this.v) > decel * h) this.v -= Math.sign(this.v) * decel * h;
      else this.v = 0;
      this.v += a * h * 0.15; // mostly cancelled while braking
    } else {
      this.v += a * h;
    }
    this.v = THREE.MathUtils.clamp(this.v, -3, 44);
    this.topSpeed = Math.max(this.topSpeed, this.v);

    // stamina
    if (sprinting) this.stamina = Math.max(0, this.stamina - 21 * h);
    else this.stamina = Math.min(this.spec.stamina, this.stamina + (input.pedal ? 5 : 11) * h);

    this.obstacleCooldown = Math.max(0, this.obstacleCooldown - h);
    this.wallCooldown = Math.max(0, this.wallCooldown - h);
    this.wobbleTimer = Math.max(0, this.wobbleTimer - h);

    // steering → lateral velocity. Fully manual (semi-assist removed):
    // lateral velocity builds and decays slowly, corners throw the bike
    // wide, and the rider must actively steer and counter-steer.
    this.steerSmooth = THREE.MathUtils.damp(this.steerSmooth, input.steer, 5.0, h);
    let grip = this.grounded ? 2.0 : 1.3;
    if (input.brake && this.grounded) grip *= 1.15;
    if (this.wobbleTimer > 0) grip *= 0.55;
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.v) * 0.12, 0.35, 2.6);
    const steerTarget = this.steerSmooth * this.spec.handling * speedFactor * Math.sign(this.v || 1);
    const steerAuthority = this.grounded ? 1 : 0.45;
    this.vx = THREE.MathUtils.damp(this.vx, steerTarget * steerAuthority + this.vx * (this.grounded ? 0 : 0.4), grip, h);
    // centrifugal drift: corners throw the bike wide hard enough that
    // without active counter-steering you end up at the outer wall
    this.vx += curvatureAt(this.s) * this.v * Math.abs(this.v) * 0.09 * h * (this.grounded ? 1 : 0.35);
    // post-impact wobble shakes the bars for a moment
    if (this.wobbleTimer > 0) this.vx += Math.sin(this.raceTime * 21) * 1.7 * h;
    this.x += this.vx * h;

    // wall/barrier contact — graded by impact so scrapes sting (speed and
    // condition loss + wobble) without ending the run, while a hard slam
    // into the wall is a genuine crash. Repeat hits wreck the bike.
    const xLim = xLimitAt(this.s);
    if (Math.abs(this.x) > xLim && this.airY < 0.85) {
      // sustained grinding contact: sparks + weld flash + scrape sound,
      // positions hard-clamped so the bike never sinks into the wall
      this.scrapeSide = Math.sign(this.x);
      const press = Math.abs(this.vx);
      this.scrapeIntensity = THREE.MathUtils.clamp(0.35 + press * 0.18 + Math.abs(this.v) * 0.012, 0, 1);
      if (press > 2.2) this.scrapeFlash = Math.min(1, press / 6);
      this.x = this.scrapeSide * xLim;
      if (this.wallCooldown <= 0) {
        const impact = Math.abs(this.vx);
        const dmg = impact > 3.2 ? 26 : impact > 1.4 ? 14 : 7;
        this.condition = Math.max(0, this.condition - dmg);
        this.v *= impact > 3.2 ? 0.55 : impact > 1.4 ? 0.7 : 0.86;
        this.combo = 1;
        this.wallCooldown = 0.85;
        this.wobbleTimer = impact > 1.4 ? 1.1 : 0.5;
        this.shake = Math.min(1, 0.35 + impact * 0.12);
        this.audio.crash();
        this.showMessage(
          dmg >= 26 ? `محکم خوردی به دیوار! ‎−${dmg}٪ سلامت`
            : dmg >= 14 ? `به دیوار کشیدی! ‎−${dmg}٪ سلامت`
            : `دیوار رو ساییدی! ‎−${dmg}٪ سلامت`,
          1.7,
        );
        if (this.condition <= 0) { this.finish(false, "دوچرخه از برخورد با دیوارها داغون شد!"); return; }
      }
      this.v *= 1 - 0.4 * h; // grinding friction bleeds speed along the wall
      this.vx = -this.vx * 0.25;
    } else {
      this.scrapeIntensity *= Math.exp(-h * 7);
      if (this.scrapeIntensity < 0.015) this.scrapeIntensity = 0;
    }

    // forward motion
    this.s += this.v * h;
    if (this.s < 0) { this.s = 0; this.v = Math.max(0, this.v); }

    // hops / bunny hop
    if (this.hopQueued) {
      this.hopQueued = false;
      if (this.grounded && this.v > 3) {
        this.vy = 4.4 + Math.min(this.v, 20) * 0.07;
        this.grounded = false;
        this.airY = 0.02;
        this.airTime = 0;
      }
    }

    // jump ramps (سکو)
    if (this.grounded && this.v > 1) {
      for (const r of RAMPS) {
        const lip = r.s + 1.9;
        if (prevS < lip && this.s >= lip && Math.abs(this.x - r.x) < 0.95) {
          this.vy = 3.4 + Math.min(Math.abs(this.v), 40) * 0.21;
          this.grounded = false;
          this.airY = 0.05;
          this.airTime = 0;
          this.jumps++;
          this.audio.bell();
          this.showMessage("هوایییی!", 1.2);
          break;
        }
      }
    }

    // stone ledge drops — ride off the edge and fly
    if (this.grounded && this.v > 5) {
      for (const d of DROPS) {
        if (prevS < d.s && this.s >= d.s) {
          this.grounded = false;
          this.vy = 1.1 + Math.min(this.v, 30) * 0.055;
          this.airY = 0.02;
          this.airTime = 0;
          this.jumps++;
          this.showMessage("پرش از لبه‌ی سنگی! 🪂", 1.3);
          break;
        }
      }
    }

    // airborne / landing
    if (!this.grounded) {
      this.airY += this.vy * h;
      this.vy -= 9.81 * h;
      this.airTime += h;
      if (this.airY <= 0) {
        this.airY = 0;
        this.vy = 0;
        this.grounded = true;
        const onPad = LANDING_PADS.some((p) => Math.abs(this.s - p.s) < 10.0 && Math.abs(this.x - p.x) < 1.25);
        if (this.airTime > 0.35) {
          let bonus = Math.round((130 + this.airTime * 240) * this.combo);
          if (onPad) bonus *= 2;
          this.score += bonus;
          this.combo = Math.min(5, this.combo + (onPad ? 1 : 0));
          this.comboTimer = 8;
          this.showMessage(onPad ? `فرود روی سکو! ‎+${bonus}` : `فرود تمیز ‎+${bonus}`, 1.8);
          this.audio.checkpoint();
          this.shake = Math.max(this.shake, Math.min(0.5, this.airTime * 0.35));
        }
        this.airTime = 0;
      }
    }

    // natural street obstacles (barrels, crates, cafe tables, parked bikes) —
    // clear them with a hop or a ramp flight, brush past for a near-miss
    // bonus, or take the hit
    if (this.airY < 1.2) {
      for (let oi = 0; oi < this.world.obstacles.length; oi++) {
        const o = this.world.obstacles[oi];
        if (prevS < o.s && this.s >= o.s && !this.awardedObstacles.has(oi)) {
          const rr2 = o.r + 0.28;
          const dxm = Math.abs(this.x - o.x);
          if (dxm > rr2 && dxm < rr2 + 0.6) {
            this.awardedObstacles.add(oi);
            this.combo = Math.min(5, this.combo + 1);
            this.comboTimer = 8;
            const bonus = 150 * this.combo;
            this.score += bonus;
            this.showMessage(`عبور خطرناک از کنار مانع ‎+${bonus}`, 1.5);
          }
        }
      }
    }
    if (this.obstacleCooldown <= 0 && this.airY < 0.85) {
      for (const o of this.world.obstacles) {
        const ds = this.s - o.s;
        if (ds > 1.4 || ds < -1.4) continue;
        const dx = this.x - o.x;
        const rr = o.r + 0.28;
        if (ds * ds + dx * dx < rr * rr) {
          const dmg = Math.round(THREE.MathUtils.clamp(Math.abs(this.v) * 0.35, 4, 16));
          this.condition = Math.max(0, this.condition - dmg);
          this.v *= 0.72;
          this.combo = 1;
          this.shake = Math.min(1, 0.4 + dmg / 30);
          this.obstacleCooldown = 1.1;
          this.audio.crash();
          this.vx = (dx >= 0 ? 1 : -1) * 2.4;
          this.showMessage(`به مانع خوردی! ‎−${dmg}٪ سلامت دوچرخه`, 1.6);
          if (this.condition <= 0) { this.finish(false, "دوچرخه داغون شد!"); return; }
          break;
        }
      }
    }

    // gates
    if (this.gateIdx < GATE_S.length - 1) {
      const gs = GATE_S[this.gateIdx];
      if (prevS < gs && this.s >= gs) {
        this.gateIdx++;
        this.timeLeft += GATE_TIME_BONUS;
        const bonus = 500 * this.combo;
        this.score += bonus;
        this.audio.checkpoint();
        this.audio.bell();
        const gfr = pathFrameAt(gs, 0, _fr);
        _v1.set(gfr.x, roadHeight(gs) + 3.4, gfr.z);
        this.burst(_v1, 150, 6);
        this.showMessage(`ایستگاه ${gs.toLocaleString("fa-IR")} متر`, 2.4);
      }
    }

    // finish
    if (this.s >= TRACK_LENGTH) {
      this.finish(true, "به خط پایان رسیدی!");
      return;
    }

    // race clock & score
    this.raceTime += h;
    this.timeLeft -= h;
    this.score += Math.max(0, this.v) * h * 1.9 * this.combo;
    this.comboTimer -= h;
    if (this.comboTimer <= 0) this.combo = 1;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.finish(false, "وقت تموم شد!");
    }
  }

  private finish(success: boolean, reason: string) {
    if (this.finishSent) return;
    this.finishSent = true;
    if (success) this.score += Math.round(this.timeLeft * 20 + this.condition * 8);
    const finalScore = Math.round(this.score);
    const result: GameResult = {
      success,
      score: finalScore,
      rank: rankFor(finalScore, success),
      timeLeft: Math.round(this.timeLeft),
      elapsed: Math.round(this.raceTime),
      topSpeedKmh: Math.round(this.topSpeed * 3.6),
      jumps: this.jumps,
      gates: this.gateIdx + (success ? 1 : 0),
      reason,
    };
    if (success) {
      const ffr = pathFrameAt(TRACK_LENGTH, 0, _fr);
      _v1.set(ffr.x, roadHeight(TRACK_LENGTH) + 3, ffr.z);
      this.burst(_v1, 260, 8);
      this.audio.bell();
      this.audio.checkpoint();
    }
    this.setPhase("finished");
    this.cb.onFinish(result);
  }

  // ── visuals & camera ──────────────────────────────────────────────────────
  private updateVisuals(dt: number, steerInput: number) {
    const gy = roadHeight(this.s);
    const fr = pathFrameAt(this.s, this.x, _fr);
    this.playerWorld.set(fr.x, gy + this.airY, fr.z);
    // rumble over the stone stair sections
    if (this.grounded) {
      for (const st of STAIRS) {
        if (Math.abs(this.s - st.s) < st.len / 2) {
          this.playerWorld.y += 0.045 + Math.abs(Math.sin(this.s * 5.2)) * 0.045;
          break;
        }
      }
    }
    this.bike.group.position.copy(this.playerWorld);

    this.steerVis = THREE.MathUtils.damp(this.steerVis, steerInput, 8, dt);
    const targetYaw = headingAt(this.s)
      + Math.atan2(this.vx * 0.85, Math.max(Math.abs(this.v), 1.2));
    this.yawVis = angleLerp(this.yawVis, targetYaw, 1 - Math.exp(-dt * 7));
    const targetPitch = this.grounded
      ? pitchAt(this.s)
      : Math.atan2(this.vy, Math.max(Math.abs(this.v), 4)) * 0.75;
    this.pitchVis = THREE.MathUtils.damp(this.pitchVis, targetPitch, this.grounded ? 9 : 3.5, dt);
    // positive roll leans the bike toward the rider's RIGHT in bike-local
    // space, so: steer right / drifting right => positive, left curve => negative
    // lean comes only from the rider's own steering/drift — no auto-lean
    // into corners (that was part of the semi-assist feel)
    let lean = THREE.MathUtils.clamp(
      this.steerVis * 0.3 * Math.min(Math.abs(this.v) / 8, 1) + this.vx * 0.04,
      -0.55, 0.55,
    );
    if (this.scrapeIntensity > 0.03 && this.scrapeSide !== 0 && Math.sign(lean) === this.scrapeSide) {
      lean *= 0.3; // keep the bike's top out of the wall while grinding it
    }
    this.leanVis = THREE.MathUtils.damp(this.leanVis, lean, 7, dt);

    this.bike.update(dt, this.v, this.steerVis, this.leanVis, this.pedaling);
    this.bike.group.rotation.y = this.yawVis;
    this.bike.group.rotation.x = this.pitchVis;
  }

  private updateCamera(dt: number) {
    if (this.phase === "menu") {
      this.menuCamPos(_v1);
      this.camPos.lerp(_v1, 1 - Math.exp(-dt * 2.2));
      _v2.set(
        this.playerWorld.x + Math.sin(this.yawVis) * 3,
        this.playerWorld.y + 1.0,
        this.playerWorld.z + Math.cos(this.yawVis) * 3,
      );
      this.lookPos.lerp(_v2, 1 - Math.exp(-dt * 3));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.lookPos);
      if (Math.abs(this.camera.fov - 54) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 3, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.cameraMode === "rider") {
      // first person: camera locked to the bike at head height — the rider is
      // hidden, so only the handlebar / front wheel show in the lower frame
      this.bike.group.updateMatrixWorld(true);
      _v1.set(0, 1.58, 0.22);
      this.bike.group.localToWorld(_v1);
      this.camPos.copy(_v1); // rigid lock: bars never surge ahead of the camera
      const ahead = 7.5 + Math.abs(this.v) * 0.14; // look further ahead at speed
      const af = pathFrameAt(this.s + ahead, this.x + this.vx * 0.12, _fr);
      _v2.set(af.x, roadHeight(this.s + ahead) + this.airY * 0.4 + 0.42, af.z);
      this.lookPos.lerp(_v2, 1 - Math.exp(-dt * 24));
    } else {
      const camS = Math.max(this.s - (4.3 + Math.abs(this.v) * 0.022), -8);
      const bf = pathFrameAt(camS, this.x * 0.72, _fr);
      _v1.set(
        bf.x,
        roadHeight(camS) + 1.95 + Math.abs(this.v) * 0.015 + this.airY * 0.35,
        bf.z,
      );
      this.camPos.lerp(_v1, 1 - Math.exp(-dt * 8));
      const af2 = pathFrameAt(this.s + 7 + Math.abs(this.v) * 0.22, this.x + this.vx * 0.15, _fr);
      _v2.set(af2.x, roadHeight(this.s) + 1.05 + this.airY, af2.z);
      this.lookPos.lerp(_v2, 1 - Math.exp(-dt * 9));
    }
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.003) {
      this.camera.position.x += Math.sin(this.elapsed * 31) * this.shake * 0.045;
      this.camera.position.y += Math.sin(this.elapsed * 43 + 1.3) * this.shake * 0.03;
      this.shake = THREE.MathUtils.damp(this.shake, 0, 5, dt);
    }
    // subtle speed vibration
    if (Math.abs(this.v) > 14) {
      this.camera.position.y += Math.sin(this.elapsed * 29) * 0.0035 * (Math.abs(this.v) - 14) * 0.1;
    }
    this.camera.lookAt(this.lookPos);
    const targetFov = this.cameraMode === "rider"
      ? 71 + Math.min(Math.abs(this.v), 44) * 0.38
      : 62 + Math.min(Math.abs(this.v), 44) * 0.32;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 3.5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitTelemetry() {
    const nextGate = GATE_S[Math.min(this.gateIdx, GATE_S.length - 1)];
    this.cb.onTelemetry({
      speedKmh: Math.abs(this.v) * 3.6,
      distance: Math.max(0, Math.floor(this.s)),
      remaining: Math.max(0, Math.ceil(TRACK_LENGTH - this.s)),
      altitude: Math.round(altitudeAt(this.s)),
      gradePct: gradeAt(this.s) * 100,
      staminaPct: (this.stamina / this.spec.stamina) * 100,
      condition: Math.round(this.condition),
      timeLeft: this.timeLeft,
      elapsed: this.raceTime,
      score: Math.round(this.score),
      combo: this.combo,
      gate: this.gateIdx,
      totalGates: GATE_S.length,
      nextGateIn: Math.max(0, Math.ceil(nextGate - this.s)),
      countdown: Math.min(3, Math.ceil(this.countdown)),
      message: this.messageTimeout > 0 ? this.message : "",
      messageKey: this.messageKey,
      airborne: !this.grounded,
      jumps: this.jumps,
      camera: this.cameraMode,
      fps: this.fps,
    });
  }

  private applyQuality(level: number) {
    const ratios = this.isCoarse
      ? [0.9, 0.78, 0.65]
      : [Math.min(window.devicePixelRatio || 1, 1.25), 1.0, 0.78];
    const pixelRatio = Math.min(window.devicePixelRatio || 1, ratios[level]);
    this.renderer.setPixelRatio(pixelRatio);
    this.composer.setPixelRatio(pixelRatio);
    this.usePostProcessing = false;
    this.gtaoPass.enabled = false;
    if (level >= 2 || (level >= 1 && this.isCoarse)) {
      this.world.sun.shadow.mapSize.set(1024, 1024);
      this.world.sun.shadow.map?.dispose();
      this.world.sun.shadow.map = null;
    }
    this.resize();
  }

  // ── main loop ─────────────────────────────────────────────────────────────
  private animate = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.animate);
    const nowSec = performance.now() / 1000;
    const rawDt = Math.max(0, nowSec - this.lastNow);
    this.lastNow = nowSec;
    const dt = Math.min(rawDt, 0.1);
    this.elapsed += dt;

    // fps + adaptive quality (keeps the ride smooth on weaker devices)
    this.fpsFrames++;
    this.frameCount++;
    this.fpsTime += rawDt;
    if (this.fpsTime >= 0.6) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
      if (this.phase === "playing" && this.fps < 48) this.lowFpsStreak++;
      else this.lowFpsStreak = Math.max(0, this.lowFpsStreak - 1);
      if (this.lowFpsStreak >= 1 && this.qualityLevel < 2) {
        this.qualityLevel++;
        this.lowFpsStreak = 0;
        this.applyQuality(this.qualityLevel);
        this.showMessage("کیفیت خودکار برای روانی بازی تنظیم شد", 2.2);
      }
    }

    const input = this.readInput();
    this.pedaling = false;

    if (this.phase === "countdown") {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.setPhase("playing");
        this.showMessage("برو! 🚀", 1.2);
        this.audio.bell();
      }
    } else if (this.phase === "playing") {
      // fixed-substep physics for stability at 70+ km/h
      let remaining = Math.min(dt, 0.05);
      const step = 1 / 60;
      while (remaining > 0.0001) {
        const h = Math.min(step, remaining);
        this.stepPhysics(h, input);
        remaining -= h;
        if (this.phase !== "playing") break;
      }
      this.pedaling = input.pedal && this.v > 0.2;
    } else if (this.phase === "finished") {
      // coast to a stop behind the results panel
      this.v = Math.max(0, this.v - 3.2 * dt);
      this.s = Math.min(this.s + this.v * dt, TRACK_LENGTH + 12);
      this.pedaling = false;
    }

    if (this.phase !== "paused") {
      this.updateVisuals(dt, input.steer);
      this.world.update(dt, this.playerWorld, Math.min(this.s, TRACK_LENGTH));
      this.updateConfetti(dt);
      this.updateCamera(dt);
      this.messageTimeout = Math.max(0, this.messageTimeout - dt);
    }

    this.audio.update(Math.abs(this.v), this.pedaling, this.phase);
    this.updateSparks(dt);

    this.telemetryTimer += dt;
    if (this.telemetryTimer > 0.08) {
      this.telemetryTimer = 0;
      if (this.phase !== "menu" && this.frameCount % (this.phase === "countdown" ? 10 : 3) === 0) this.emitTelemetry(); // throttled HUD: no re-render flicker
    }

    const shadowMap = this.renderer.shadowMap;
    if (this.phase === "menu") {
      shadowMap.autoUpdate = false;
      // menu sun never moves: bake the shadow map once instead of
      // re-rendering it periodically (that pulsed/flickered the bricks)
      shadowMap.needsUpdate = this.frameCount < 3;
    } else {
      shadowMap.autoUpdate = false;
      const shadowStep = this.qualityLevel >= 2 ? 3 : 2;
      shadowMap.needsUpdate = this.frameCount % shadowStep === 0;
    }
    if (this.usePostProcessing && this.phase !== "menu") {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.audio.dispose();
    disposeObject(this.scene);
    this.composer.dispose();
    this.renderer.dispose();
  }
}
