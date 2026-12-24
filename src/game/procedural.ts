import * as THREE from "three";

export function mulberry32(seed: number) {
  return function random() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function textureFromCanvas(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  return texture;
}

export function makeAsphaltTexture(cobble = false) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const random = mulberry32(cobble ? 8821 : 3381);
  ctx.fillStyle = cobble ? "#77756e" : "#4a4b49";
  ctx.fillRect(0, 0, size, size);

  if (cobble) {
    const rowH = 30;
    for (let row = -1; row < size / rowH + 1; row++) {
      const offset = row % 2 ? -24 : 0;
      for (let col = -1; col < 12; col++) {
        const x = col * 49 + offset;
        const y = row * rowH;
        const shade = Math.floor(91 + random() * 48);
        ctx.fillStyle = `rgb(${shade + 5},${shade + 3},${shade})`;
        ctx.strokeStyle = "rgba(34,35,33,.72)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x + 2, y + 2, 45 + random() * 3, 25 + random() * 2, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,.08)";
        ctx.fillRect(x + 7, y + 5, 32, 2);
      }
    }
  } else {
    for (let i = 0; i < 26000; i++) {
      const v = Math.floor(45 + random() * 70);
      ctx.fillStyle = `rgba(${v},${v},${v - 2},${0.08 + random() * 0.24})`;
      const r = random() * 1.8;
      ctx.fillRect(random() * size, random() * size, r, r);
    }
    for (let i = 0; i < 18; i++) {
      ctx.strokeStyle = `rgba(20,22,20,${0.12 + random() * 0.18})`;
      ctx.lineWidth = 0.5 + random();
      ctx.beginPath();
      let x = random() * size;
      let y = random() * size;
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += (random() - 0.5) * 45;
        y += random() * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  return textureFromCanvas(canvas, cobble ? 18 : 28, cobble ? 18 : 28);
}

export function makeSidewalkTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const random = mulberry32(774);
  ctx.fillStyle = "#aaa79e";
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 64) {
    for (let x = 0; x < size; x += 64) {
      const v = Math.floor(145 + random() * 30);
      ctx.fillStyle = `rgb(${v + 6},${v + 4},${v})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
      for (let i = 0; i < 50; i++) {
        ctx.fillStyle = `rgba(50,48,44,${random() * 0.15})`;
        ctx.fillRect(x + random() * 60, y + random() * 60, 1, 1);
      }
    }
  }
  return textureFromCanvas(canvas, 5, 5);
}

export function makePlasterTexture(seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const random = mulberry32(seed);
  ctx.fillStyle = "#d1cec5";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 5500; i++) {
    const shade = random() > 0.5 ? 255 : 45;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${random() * 0.035})`;
    ctx.fillRect(random() * 128, random() * 128, 1 + random(), 1 + random());
  }
  for (let i = 0; i < 6; i++) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, "rgba(40,35,30,0)");
    gradient.addColorStop(1, `rgba(40,35,30,${random() * 0.08})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(random() * 128, 0, 3 + random() * 9, 128);
  }
  return textureFromCanvas(canvas, 2, 3);
}

export function makeSignTexture(text: string, background = "#193b35", foreground = "#f4f0dd", subtitle = "") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = foreground;
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = foreground;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${subtitle ? 42 : 50}px Arial, sans-serif`;
  ctx.fillText(text.toUpperCase(), 256, subtitle ? 49 : 65, 470);
  if (subtitle) {
    ctx.font = "22px Arial, sans-serif";
    ctx.fillText(subtitle.toUpperCase(), 256, 91, 460);
  }
  const texture = textureFromCanvas(canvas);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export function makeCloudTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const random = mulberry32(1172);
  for (let i = 0; i < 35; i++) {
    const x = 45 + random() * 166;
    const y = 75 + random() * 100;
    const r = 25 + random() * 45;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,.16)");
    g.addColorStop(0.5, "rgba(245,248,250,.10)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return textureFromCanvas(canvas);
}

const UP = new THREE.Vector3(0, 1, 0);
const rodDirection = new THREE.Vector3();

export function setRod(mesh: THREE.Object3D, start: THREE.Vector3, end: THREE.Vector3, thickness?: number) {
  rodDirection.subVectors(end, start);
  const length = rodDirection.length();
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, rodDirection.normalize());
  mesh.scale.set(thickness ?? 1, length, thickness ?? 1);
}

export function makeRod(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  radialSegments = 8,
) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, radialSegments), material);
  setRod(mesh, start, end);
  mesh.castShadow = true;
  return mesh;
}

export function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.LineSegments) {
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        Object.values(material).forEach((value) => {
          if (value instanceof THREE.Texture) value.dispose();
        });
        material.dispose();
      });
    }
  });
}
