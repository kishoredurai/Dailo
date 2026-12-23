import {
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Point } from "@/components/logo-art";
import { logoTube } from "@/components/motion/logo-tube";

/** Vertices around the tube. */
const SEGMENTS = 32;
/** Rings from the edge of the check's round tip to its point. */
const CAP_RINGS = 10;
const FOV = 24;
/** The mark starts this flat, so the moment it takes over from the flat logo looks like nothing changed. */
const FLAT = 0.02;
const INFLATE_SECONDS = 1.1;
const FINALE_SECONDS = 1.1;

export type LogoScene = {
  /** Resolves once the shaders are compiled and a first, still hidden frame is drawn. */
  ready: Promise<void>;
  /** Rounds out from flat, then sways slowly and leans toward the mouse. */
  idle(): void;
  /** Rounds out during one full turn and lands face-on, like the flat mark. */
  finale(): Promise<void>;
  /** A single frame, rounded and slightly turned, for people who prefer less motion. */
  still(): void;
  dispose(): void;
};

type Options = {
  /** How much of the stage's width the mark covers face-on. */
  markFraction: number;
  onContextLost(): void;
};

const Z = new Vector3(0, 0, 1);
/** The mark's 100 × 100 box becomes -1…1, with y pointing up. */
const toWorld = ([x, y]: Point) => new Vector3((x - 50) / 50, (50 - y) / 50, 0);
const toHeading = ([x, y]: Point) => new Vector3(x, -y, 0).normalize();
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** The mark as one tube: cut flat and slanted at the stem's end, rounded at the check's tip. */
function buildGeometry() {
  const { samples, stemCut } = logoTube();
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new Color();

  const vertex = (position: Vector3, normal: Vector3) => {
    positions.push(position.x, position.y, position.z);
    normals.push(normal.x, normal.y, normal.z);
    colors.push(color.r, color.g, color.b);
    return positions.length / 3 - 1;
  };

  /** Vertices around `center`, facing along `tangent`. `lean` tips the normals forward, for the round tip. */
  const ring = (center: Vector3, tangent: Vector3, radius: number, lean = 0, place = (p: Vector3) => p) => {
    const side = new Vector3(-tangent.y, tangent.x, 0);
    const first = positions.length / 3;
    for (let j = 0; j <= SEGMENTS; j++) {
      const angle = (j / SEGMENTS) * Math.PI * 2;
      const out = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(Z, Math.sin(angle));
      const position = place(center.clone().addScaledVector(out, radius));
      vertex(position, out.multiplyScalar(Math.cos(lean)).addScaledVector(tangent, Math.sin(lean)));
    }
    return first;
  };

  const join = (a: number, b: number) => {
    for (let j = 0; j < SEGMENTS; j++) indices.push(a + j, a + j + 1, b + j, a + j + 1, b + j + 1, b + j);
  };

  // The first ring slides back along the stem onto the cut line, and a flat face closes it.
  const [cutStart, cutEnd] = stemCut.map(toWorld);
  const along = cutEnd.clone().sub(cutStart).normalize();
  const cutNormal = new Vector3(-along.y, along.x, 0);
  const firstHeading = toHeading(samples[0].tangent);
  if (cutNormal.dot(firstHeading) > 0) cutNormal.negate();
  const onCut = (p: Vector3) =>
    p.addScaledVector(firstHeading, -p.clone().sub(cutStart).dot(cutNormal) / firstHeading.dot(cutNormal));

  let previous = -1;
  samples.forEach((sample, i) => {
    color.setRGB(...sample.color, SRGBColorSpace);
    const center = toWorld(sample.point);
    const heading = toHeading(sample.tangent);
    const radius = sample.radius / 50;
    const current = ring(center, heading, radius, 0, i === 0 ? onCut : undefined);
    if (previous >= 0) join(previous, current);
    previous = current;

    if (i === 0) {
      const middle = vertex(onCut(center.clone()), cutNormal);
      const rim = positions.length / 3;
      for (let j = 0; j <= SEGMENTS; j++) {
        const k = (current + j) * 3;
        vertex(new Vector3(positions[k], positions[k + 1], positions[k + 2]), cutNormal);
      }
      for (let j = 0; j < SEGMENTS; j++) indices.push(middle, rim + j + 1, rim + j);
    }

    if (i === samples.length - 1) {
      for (let k = 1; k <= CAP_RINGS; k++) {
        const lean = (k / CAP_RINGS) * (Math.PI / 2);
        const tip = center.clone().addScaledVector(heading, radius * Math.sin(lean));
        const next = ring(tip, heading, radius * Math.cos(lean), lean);
        join(previous, next);
        previous = next;
      }
    }
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Draws the mark in 3D on a canvas that fills `stage`, or returns null where WebGL isn't available. */
export function createLogoScene(stage: HTMLElement, { markFraction, onContextLost }: Options): LogoScene | null {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position: absolute; inset: 0; width: 100%; height: 100%;";
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  stage.append(canvas);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;

  const material = new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    iridescence: 0.35,
    iridescenceIOR: 1.3,
  });
  const mesh = new Mesh(buildGeometry(), material);
  mesh.scale.z = FLAT;
  scene.add(mesh);

  const key = new DirectionalLight(0xffffff, 1.4);
  key.position.set(-2, 3, 4);
  const rim = new DirectionalLight(0xa5e4ff, 2);
  rim.position.set(2.5, -1.5, -3);
  scene.add(key, rim);

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 50);
  camera.position.z = 1 / (markFraction * Math.tan(MathUtils.degToRad(FOV / 2)));

  const draw = () => renderer.render(scene, camera);

  let compiled = false;
  let mode: "idle" | "finale" | null = null;
  let elapsed = 0;
  let last = 0;
  let frame = 0;
  let onScreen = true;
  let landed: (() => void) | null = null;
  const pointer = { x: 0, y: 0 };

  const sway = (dt: number) => {
    mesh.scale.z = MathUtils.lerp(FLAT, 1, easeInOut(Math.min(elapsed / INFLATE_SECONDS, 1)));
    const awake = MathUtils.smoothstep(elapsed, 0.4, 2);
    const yaw = awake * (0.35 * Math.sin(elapsed * 0.55) + pointer.x * 0.5);
    const pitch = awake * (0.08 * Math.sin(elapsed * 0.4 + 1.3) + pointer.y * 0.3);
    const follow = 1 - Math.exp(-dt * 4);
    mesh.rotation.y += (yaw - mesh.rotation.y) * follow;
    mesh.rotation.x += (pitch - mesh.rotation.x) * follow;
    scene.environmentRotation.y = elapsed * 0.3;
  };

  const turn = () => {
    const progress = Math.min(elapsed / FINALE_SECONDS, 1);
    mesh.scale.z = MathUtils.lerp(FLAT, 1, easeOut(Math.min(progress / 0.3, 1)));
    mesh.rotation.y = easeInOut(progress) * Math.PI * 2;
    mesh.rotation.x = Math.sin(progress * Math.PI) * 0.18;
    const landing = Math.max(0, (progress - 0.82) / 0.18);
    mesh.scale.x = mesh.scale.y = 1 + Math.sin(landing * Math.PI) * 0.06;
    scene.environmentRotation.y = progress * 1.5;
    if (progress === 1) {
      mode = null;
      landed?.();
    }
  };

  const tick = (now: number) => {
    frame = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    elapsed += dt;
    if (mode === "idle") sway(dt);
    else if (mode === "finale") turn();
    draw();
    schedule();
  };

  // Only animates while the mark is on screen and the tab is visible.
  function schedule() {
    if (frame) return;
    if (mode && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
    else last = 0;
  }

  const start = (next: "idle" | "finale") => {
    mode = next;
    elapsed = 0;
    schedule();
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (compiled && !mode) draw();
  };
  const resizes = new ResizeObserver(resize);
  resizes.observe(stage);
  resize();

  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    schedule();
  });
  visibility.observe(stage);

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const box = stage.getBoundingClientRect();
    pointer.x = MathUtils.clamp((event.clientX - box.left - box.width / 2) / (window.innerWidth / 2), -1, 1);
    pointer.y = MathUtils.clamp((event.clientY - box.top - box.height / 2) / (window.innerHeight / 2), -1, 1);
  };
  const onPointerLeave = () => {
    pointer.x = 0;
    pointer.y = 0;
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("visibilitychange", schedule);
  canvas.addEventListener("webglcontextlost", onContextLost);

  // Compiling in the background keeps the flat logo's intro smooth; drawing first would compile on the spot.
  const ready = renderer
    .compileAsync(scene, camera)
    .catch(() => {})
    .then(() => {
      compiled = true;
      draw();
    });

  return {
    ready,
    idle: () => start("idle"),
    finale: () =>
      new Promise<void>((resolve) => {
        landed = resolve;
        start("finale");
      }),
    still: () => {
      mesh.scale.z = 1;
      mesh.rotation.set(0.1, -0.4, 0);
      draw();
    },
    dispose: () => {
      mode = null;
      cancelAnimationFrame(frame);
      landed?.();
      resizes.disconnect();
      visibility.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", schedule);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      mesh.geometry.dispose();
      material.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
