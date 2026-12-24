import * as THREE from "three";
import { makeRod, setRod } from "./procedural";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function bumpCanvasTex(
  size: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = 1,
) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

/** fine stochastic grain (skin pores, matte finishes) */
function grainBump() {
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return bumpCanvasTex(128, (ctx) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 5200; i++) {
      const v = 96 + Math.floor(rnd() * 64);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(rnd() * 128, rnd() * 128, 1.4, 1.4);
    }
  }, 5);
}

/** woven fabric (jersey weave) */
function fabricBump() {
  return bumpCanvasTex(128, (ctx) => {
    ctx.fillStyle = "#7f7f7f";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 3) {
      ctx.fillStyle = (y / 3) % 2 ? "rgba(255,255,255,0.20)" : "rgba(0,0,0,0.20)";
      ctx.fillRect(0, y, 128, 1.4);
    }
    for (let x = 0; x < 128; x += 3) {
      ctx.fillStyle = (x / 3) % 2 ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.12)";
      ctx.fillRect(x, 0, 1.4, 128);
    }
  }, 7);
}

/** tyre tread blocks */
function treadBump() {
  return bumpCanvasTex(128, (ctx) => {
    ctx.fillStyle = "#6f6f6f";
    ctx.fillRect(0, 0, 128, 128);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const x = col * 32 + (row % 2 ? 8 : -6);
        ctx.fillStyle = "#a8a8a8";
        ctx.fillRect(x, row * 32 + 5, 24, 11);
        ctx.fillRect(x + 3, row * 32 + 20, 18, 9);
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(x, row * 32 + 5, 24, 2.5);
      }
    }
  }, 1);
}

export class Bicycle {
  group = new THREE.Group();
  private frameMaterial: THREE.MeshPhysicalMaterial;
  private rearWheel = new THREE.Group();
  private frontWheel = new THREE.Group();
  private frontSteer = new THREE.Group();
  private crank = new THREE.Group();
  private leftUpper: THREE.Mesh;
  private leftLower: THREE.Mesh;
  private rightUpper: THREE.Mesh;
  private rightLower: THREE.Mesh;
  private leftFore: THREE.Mesh;
  private rightFore: THREE.Mesh;
  private leftSleeve: THREE.Mesh;
  private rightSleeve: THREE.Mesh;
  private leftShoe: THREE.Mesh;
  private rightShoe: THREE.Mesh;
  private riderHead = new THREE.Group();
  private riderTorso: THREE.Mesh;
  private riderParts: THREE.Object3D[] = [];
  private fpArms: THREE.Mesh[] = [];
  private pedalPhase = 0;
  private wheelPhase = 0;

  constructor(color = "#d8ff45") {
    this.group.name = "player-bicycle";
    this.frameMaterial = new THREE.MeshPhysicalMaterial({
      color, metalness: 0.55, roughness: 0.34, clearcoat: 0.9, clearcoatRoughness: 0.28, envMapIntensity: 0.9,
    });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x111312, roughness: 0.88, metalness: 0.03 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xa7aca8, metalness: 0.92, roughness: 0.2 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x202523, metalness: 0.8, roughness: 0.3 });
    const saddleMat = new THREE.MeshStandardMaterial({ color: 0x171a18, roughness: 0.7 });
    const grainTex = grainBump();
    const fabricTex = fabricBump();
    const treadTex = treadBump();
    treadTex.repeat.set(26, 2);
    const skin = new THREE.MeshStandardMaterial({ color: 0xd9ac7e, roughness: 0.55, bumpMap: grainTex, bumpScale: 0.02, emissive: 0x1c0f06, emissiveIntensity: 0.55 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x121215, roughness: 0.52, bumpMap: grainTex, bumpScale: 0.015, envMapIntensity: 0.9 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x141515, roughness: 0.94, bumpMap: treadTex, bumpScale: 0.55 });
    const jersey = new THREE.MeshStandardMaterial({ color: 0x202c2a, roughness: 0.82, bumpMap: fabricTex, bumpScale: 0.035 });
    const jerseyAccent = new THREE.MeshStandardMaterial({ color: 0xd8ff45, roughness: 0.78, bumpMap: fabricTex, bumpScale: 0.035 });
    const shorts = new THREE.MeshStandardMaterial({ color: 0x111718, roughness: 0.82 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xe8ece5, metalness: 0.15, roughness: 0.35 });

    const wheel = (host: THREE.Group, z: number) => {
      host.position.set(0, 0.36, z);
      const tireGeometry = new THREE.TorusGeometry(0.345, 0.028, 10, 40);
      tireGeometry.rotateY(Math.PI / 2);
      const tire = new THREE.Mesh(tireGeometry, tireMat);
      tire.castShadow = true;
      host.add(tire);
      const rimGeometry = new THREE.TorusGeometry(0.313, 0.009, 6, 40);
      rimGeometry.rotateY(Math.PI / 2);
      host.add(new THREE.Mesh(rimGeometry, metal));
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.13, 12), darkMetal);
      hub.rotation.z = Math.PI / 2;
      host.add(hub);
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const start = v(i % 2 ? -0.035 : 0.035, 0, 0);
        const end = v(0, Math.cos(a) * 0.309, Math.sin(a) * 0.309);
        host.add(makeRod(start, end, 0.0024, metal, 4));
      }
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.005, 24), metal);
      disc.rotation.z = Math.PI / 2;
      disc.position.x = 0.047;
      host.add(disc);
    };

    wheel(this.rearWheel, -0.67);
    this.group.add(this.rearWheel);
    this.frontSteer.position.z = 0.56;
    wheel(this.frontWheel, 0.16);
    this.frontSteer.add(this.frontWheel);
    this.group.add(this.frontSteer);

    const rear = v(0, 0.36, -0.67);
    const crank = v(0, 0.48, -0.08);
    const seat = v(0, 1.01, -0.3);
    const headTop = v(0, 1.01, -0.08);
    const headBottom = v(0, 0.7, 0.02);
    const front = v(0, 0.36, 0.16);
    const tubes: [THREE.Vector3, THREE.Vector3, number][] = [
      [rear, crank, 0.025], [rear, seat, 0.022], [seat, crank, 0.032],
      [seat, headTop, 0.029], [headTop, crank, 0.034], [headTop, headBottom, 0.035],
    ];
    tubes.forEach(([a, b, r]) => this.group.add(makeRod(a, b, r, this.frameMaterial, 10)));
    this.frontSteer.add(makeRod(front, headBottom, 0.025, this.frameMaterial, 10));
    this.frontSteer.add(makeRod(v(-0.055, 0.36, 0.16), v(-0.055, 0.73, 0.01), 0.013, darkMetal));
    this.frontSteer.add(makeRod(v(0.055, 0.36, 0.16), v(0.055, 0.73, 0.01), 0.013, darkMetal));
    this.frontSteer.add(makeRod(headTop, v(0, 1.09, 0.02), 0.022, darkMetal));

    const handlebar = makeRod(v(-0.29, 1.07, 0.035), v(0.29, 1.07, 0.035), 0.014, darkMetal, 10);
    this.frontSteer.add(handlebar);
    // cockpit detail: swept grips with flanges, brake perches + lever blades,
    // and routed cables — the parts you stare at in first person
    for (const side of [-1, 1]) {
      this.frontSteer.add(makeRod(v(side * 0.28, 1.07, 0.035), v(side * 0.28, 0.99, 0.11), 0.017, rubber, 10));
      const flange = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.007, 8, 16), rubber);
      flange.position.set(side * 0.283, 1.048, 0.068);
      flange.rotation.set(0.85, Math.PI / 2, 0);
      this.frontSteer.add(flange);
      const perch = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.042, 0.08), darkMetal);
      perch.position.set(side * 0.235, 1.072, 0.055);
      perch.rotation.x = 0.18;
      this.frontSteer.add(perch);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.118, 0.024), metal);
      lever.position.set(side * 0.235, 1.0, 0.132);
      lever.rotation.set(-0.95, 0, side * 0.08);
      this.frontSteer.add(lever);
      const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.03, 8), darkMetal);
      pivot.position.set(side * 0.235, 1.045, 0.095);
      pivot.rotation.z = Math.PI / 2;
      this.frontSteer.add(pivot);
      const cablePts = [
        v(side * 0.235, 1.062, 0.07), v(side * 0.278, 1.0, 0.165),
        v(side * 0.19, 0.905, 0.215), v(side * 0.07, 0.832, 0.095), v(side * 0.015, 0.79, 0.02),
      ];
      const cable = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 20, 0.0055, 5), rubber);
      this.frontSteer.add(cable);
    }
    const stemBlock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.038, 0.082), darkMetal);
    stemBlock.position.set(0, 1.075, 0.03);
    stemBlock.rotation.x = 0.35;
    this.frontSteer.add(stemBlock);
    for (const bx of [-0.016, 0.016]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.016, 6), metal);
      bolt.position.set(bx, 1.09, 0.066);
      bolt.rotation.x = Math.PI / 2 - 0.35;
      this.frontSteer.add(bolt);
    }

    this.group.add(makeRod(seat, v(0, 1.1, -0.31), 0.018, metal));
    const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), saddleMat);
    saddle.scale.set(0.62, 0.22, 1.12);
    saddle.position.set(0, 1.1, -0.33);
    saddle.rotation.x = -0.08;
    saddle.castShadow = true;
    this.group.add(saddle);

    this.crank.position.copy(crank);
    const chainring = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.009, 6, 24), metal);
    chainring.rotation.y = Math.PI / 2;
    this.crank.add(chainring);
    this.crank.add(makeRod(v(-0.14, -0.15, 0), v(-0.14, 0.15, 0), 0.012, metal));
    this.crank.add(makeRod(v(0.14, 0.15, 0), v(0.14, -0.15, 0), 0.012, metal));
    this.group.add(this.crank);
    const chain = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.61), darkMetal);
    chain.position.set(0.04, 0.44, -0.38);
    this.group.add(chain);

    const lampMat = new THREE.MeshStandardMaterial({ color: 0xeef9e8, emissive: 0xe8ffd7, emissiveIntensity: 2.5 });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.07, 12), darkMetal);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.91, 0.16);
    this.frontSteer.add(lamp);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.032, 12), lampMat);
    lens.position.set(0, 0.91, 0.198);
    this.frontSteer.add(lens);

    // Rider: articulated limbs are updated with the crank, not a static pose.
    this.riderTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.02, 1, 14), jersey);
    setRod(this.riderTorso, v(0, 1.13, -0.28), v(0, 1.52, 0.14), 0.165);
    this.group.add(this.riderTorso);
    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.24, 4, 10), jersey);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.set(0, 1.5, 0.13);
    this.group.add(shoulders);
    const chestBand = makeRod(v(0, 1.29, -0.105), v(0, 1.355, -0.025), 0.149, jerseyAccent, 14);
    this.group.add(chestBand);
    const hips = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), shorts);
    hips.scale.set(1, 0.72, 1.1);
    hips.position.set(0, 1.15, -0.28);
    hips.castShadow = true;
    this.group.add(hips);
    this.riderParts.push(this.riderTorso, shoulders, chestBand, hips);

    this.riderHead.position.set(0, 1.72, 0.28);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), skin);
    head.castShadow = true;
    this.riderHead.add(head);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.137, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetMat);
    helmet.position.y = 0.035;
    helmet.scale.z = 1.16;
    helmet.castShadow = true;
    this.riderHead.add(helmet);
    for (let i = -2; i <= 2; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.012, 0.12), darkMetal);
      vent.position.set(i * 0.038, 0.145 - Math.abs(i) * 0.008, 0);
      this.riderHead.add(vent);
    }
    const shades = new THREE.Mesh(
      new THREE.BoxGeometry(0.145, 0.038, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x14181c, metalness: 0.4, roughness: 0.16, envMapIntensity: 1.3 }),
    );
    shades.position.set(0, 0.012, 0.102);
    shades.rotation.x = -0.12;
    this.riderHead.add(shades);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.007, 6, 20), darkMetal);
    strap.position.set(0, -0.05, 0.015);
    strap.rotation.x = 1.25;
    this.riderHead.add(strap);
    this.group.add(this.riderHead);
    this.riderParts.push(this.riderHead);

    // Arms are built for the chase view; in first person they hide entirely
    // and only the gloved hands (parented to the steering group) remain.
    const addArm = (side: number) => {
      const shoulder = v(side * 0.19, 1.42, -0.02);
      const elbow = v(side * 0.33, 1.08, 0.26);
      const sleeveEnd = shoulder.clone().lerp(elbow, 0.52);
      const upperSleeve = makeRod(shoulder, sleeveEnd, 0.054, jersey, 10);
      const upperSkin = makeRod(sleeveEnd, elbow, 0.04, skin, 10);
      this.group.add(upperSleeve, upperSkin);
      const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skin);
      elbowBall.position.copy(elbow);
      this.group.add(elbowBall);
      // whole arm hides in first person — only the gloved hands stay on the grips
      this.riderParts.push(upperSleeve, upperSkin, elbowBall);
      // tapered forearm (thick near elbow, slim at wrist)
      const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 1.06, 1, 12), skin);
      setRod(foreArm, elbow, v(side * 0.28, 1.06, 0.62), 0.033);
      this.group.add(foreArm);
      // jersey sleeve covering the proximal forearm (hides the rod joint,
      // reads as fabric at the frame edge in first person)
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.1, 1, 12), jersey);
      const foreSleeveEnd = elbow.clone().lerp(v(side * 0.28, 1.06, 0.62), 0.42);
      setRod(sleeve, elbow, foreSleeveEnd, 0.048);
      this.group.add(sleeve);
      this.riderParts.push(foreArm, sleeve);
      // gloved hand on the grip, built to read as a hand from the rider's
      // POV: elongated tilted back-of-hand, a knuckle row at its front
      // edge, curled fingers wrapping under the grip, an elongated thumb
      // on the inner side, and a cuff meeting the forearm stub
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 10), glove);
      hand.position.set(side * 0.278, 1.080, 0.052);
      hand.scale.set(0.95, 0.48, 1.32);
      hand.rotation.set(0.42, 0, side * -0.06);
      this.frontSteer.add(hand);
      const knuckles: THREE.Mesh[] = [];
      for (let k = -1; k <= 1; k++) {
        const kn = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 10, 8), glove);
        kn.position.set(side * 0.278 + k * 0.021, 1.056, 0.100);
        kn.scale.set(1, 0.8, 1.2);
        this.frontSteer.add(kn);
        knuckles.push(kn);
      }
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), glove);
      thumb.position.set(side * 0.232, 1.052, 0.082);
      thumb.scale.set(0.62, 0.55, 1.5);
      thumb.rotation.set(0.5, side * 0.35, 0);
      this.frontSteer.add(thumb);
      const fingers = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0125, 8, 16, 4.4), glove);
      fingers.position.set(side * 0.278, 1.058, 0.060);
      fingers.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -0.73, 0.68).normalize());
      fingers.rotateZ(2.3);
      this.frontSteer.add(fingers);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.045, 0.075, 12), glove);
      cuff.position.set(side * 0.285, 1.068, 0.012);
      cuff.rotation.x = 1.15;
      this.frontSteer.add(cuff);
      const wristband = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.016, 8, 18), glove);
      wristband.position.set(side * 0.287, 1.066, 0.004);
      wristband.rotation.x = 0.95;
      this.frontSteer.add(wristband);
      // first-person arm stub: short forearm + elbow + upper-arm start,
      // parented to the steering group so the glove, forearm and bars
      // move as one rigid cockpit — the hand never drifts off the grip
      const wristP = v(side * 0.29, 1.062, 0.0);
      const elbowFp = v(side * 0.38, 0.94, -0.12);
      const fpFore = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.05, 1, 12), skin);
      setRod(fpFore, wristP, elbowFp, 0.035);
      this.frontSteer.add(fpFore);
      const fpSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.08, 1, 12), jersey);
      setRod(fpSleeve, wristP.clone().lerp(elbowFp, 0.45), elbowFp, 0.046);
      this.frontSteer.add(fpSleeve);
      const fpElbow = new THREE.Mesh(new THREE.SphereGeometry(0.041, 10, 8), skin);
      fpElbow.position.copy(elbowFp);
      this.frontSteer.add(fpElbow);
      const fpUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.08, 1, 12), jersey);
      setRod(fpUpper, elbowFp, v(side * 0.50, 0.66, -0.42), 0.047);
      this.frontSteer.add(fpUpper);
      this.fpArms.push(fpFore, fpSleeve, fpElbow, fpUpper);
      fpFore.visible = fpSleeve.visible = fpElbow.visible = fpUpper.visible = false;
      [foreArm, sleeve, hand, thumb, fingers, cuff, wristband, ...knuckles].forEach((m) => { m.userData.fp = true; });
      return { fore: foreArm, sleeve };
    };
    const leftArm = addArm(-1);
    this.leftFore = leftArm.fore; this.leftSleeve = leftArm.sleeve;
    const rightArm = addArm(1);
    this.rightFore = rightArm.fore; this.rightSleeve = rightArm.sleeve;

    const limb = (radius: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.85, 1, 8), material);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.riderParts.push(mesh);
      return mesh;
    };
    this.leftUpper = limb(0.071, shorts);
    this.leftLower = limb(0.048, skin);
    this.rightUpper = limb(0.071, shorts);
    this.rightLower = limb(0.048, skin);
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.5, envMapIntensity: 0.7 });
    const makeShoe = () => {
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), shoeMat);
      shoe.scale.set(0.72, 0.42, 1.75);
      shoe.castShadow = true;
      this.group.add(shoe);
      this.riderParts.push(shoe);
      return shoe;
    };
    this.leftShoe = makeShoe();
    this.rightShoe = makeShoe();

    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = !object.userData.fp;
      }
    });
  }

  setColor(color: string) {
    this.frameMaterial.color.set(color);
  }

  setFirstPerson(enabled: boolean) {
    // first person: hide head/torso/hips/legs and the chase arms —
    // the gloved hands, short forearm stubs and bars remain visible
    for (const part of this.riderParts) part.visible = !enabled;
    for (const part of this.fpArms) part.visible = enabled;
  }

  update(dt: number, speed: number, steering: number, lean: number, pedaling: boolean) {
    const distance = speed * dt;
    this.wheelPhase += distance / 0.345; // forward roll
    this.rearWheel.rotation.x = this.wheelPhase;
    this.frontWheel.rotation.x = this.wheelPhase;
    // NOTE: in bike-local space +X is the rider's LEFT (the group yaw equals
    // the path heading), so steering right needs a NEGATIVE local yaw here.
    this.frontSteer.rotation.y = THREE.MathUtils.damp(this.frontSteer.rotation.y, -steering * 0.32, 10, dt);
    this.group.rotation.z = THREE.MathUtils.damp(this.group.rotation.z, lean, 12, dt);

    // forearms follow the grips as the bars turn
    const steerYaw = this.frontSteer.rotation.y;
    const cosT = Math.cos(steerYaw);
    const sinT = Math.sin(steerYaw);
    const updateFore = (fore: THREE.Mesh, sleeve: THREE.Mesh, side: number) => {
      const lx = side * 0.28;
      const hand = v(lx * cosT + 0.055 * sinT, 1.06, 0.56 - lx * sinT + 0.055 * cosT);
      const elbowP = v(side * 0.33, 1.08, 0.26);
      setRod(fore, elbowP, hand, 0.033);
      setRod(sleeve, elbowP, elbowP.clone().lerp(hand, 0.42), 0.048);
    };
    updateFore(this.leftFore, this.leftSleeve, -1);
    updateFore(this.rightFore, this.rightSleeve, 1);

    if (pedaling && speed > 0.15) this.pedalPhase += dt * (2.2 + speed * 0.63);
    this.crank.rotation.x = this.pedalPhase;

    const updateLeg = (side: number, upper: THREE.Mesh, lower: THREE.Mesh, shoe: THREE.Mesh, phase: number) => {
      const hip = v(side * 0.12, 1.15, -0.28);
      const foot = v(side * 0.15, 0.48 + Math.cos(phase) * 0.15, -0.08 + Math.sin(phase) * 0.15);
      const knee = hip.clone().lerp(foot, 0.52);
      knee.z += 0.22;
      knee.y += 0.06;
      setRod(upper, hip, knee);
      setRod(lower, knee, foot);
      shoe.position.set(foot.x, foot.y + 0.04, foot.z + 0.04);
      shoe.rotation.set(Math.sin(phase) * 0.35, 0, 0);
    };
    updateLeg(-1, this.leftUpper, this.leftLower, this.leftShoe, this.pedalPhase);
    updateLeg(1, this.rightUpper, this.rightLower, this.rightShoe, this.pedalPhase + Math.PI);
    this.riderHead.rotation.y = steering * -0.09;
  }
}
