import * as Matter from "matter-js";
import "./style.css";

const {
  Engine,
  Render,
  Runner,
  Bodies,
  Body,
  Composite,
  Composites,
  Constraint,
  Events,
} = Matter;

type StringRig = {
  composite: Matter.Composite;
  leftAnchor: Matter.Body;
  rightAnchor: Matter.Body;
  yRatio: number;
};

type SparkBody = Matter.Body & { plugin: { life: number } };

const canvas = document.getElementById("scene") as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error("Canvas #scene not found");
}

const engine = Engine.create();
engine.gravity.scale = 0;
const world = engine.world;

const render = Render.create({
  canvas,
  engine,
  options: {
    width: window.innerWidth,
    height: window.innerHeight,
    background: "rgba(0,0,0,0)",
    wireframes: false,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  },
});

Render.run(render);
const runner = Runner.create();
Runner.run(runner, engine);

let width = window.innerWidth;
let height = window.innerHeight;
let center = { x: width / 2, y: height / 2 };
let time = 0;
let floatingMode = true;

const pointer = {
  x: center.x,
  y: center.y,
  down: false,
  repel: false,
};

const anchors: Matter.Body[] = [];
const nodes: Matter.Body[] = [];
const tethers: Matter.Constraint[] = [];
const strings: StringRig[] = [];
const sparks: SparkBody[] = [];

const palette = [
  185, 200, 215, 230, 245, 265, 285, 305, 325, 345,
];

function reseedNodes() {
  const spreadX = width * 0.45;
  const spreadY = height * 0.35;
  nodes.forEach((body) => {
    Body.setPosition(body, {
      x: center.x + (Math.random() - 0.5) * spreadX,
      y: center.y + (Math.random() - 0.5) * spreadY,
    });
    Body.setVelocity(body, {
      x: (Math.random() - 0.5) * 6,
      y: (Math.random() - 0.5) * 6,
    });
  });
}

function buildScene() {
  Composite.clear(world, false, true);
  anchors.length = 0;
  nodes.length = 0;
  tethers.length = 0;
  strings.length = 0;
  sparks.length = 0;

  for (let i = 0; i < 3; i += 1) {
    const anchor = Bodies.circle(center.x, center.y, 6, {
      isStatic: true,
      render: { visible: false },
    });
    anchors.push(anchor);
  }

  const count = Math.floor((width * height) / 7000);
  for (let i = 0; i < count; i += 1) {
    const radius = 2 + Math.random() * 4;
    const hue = palette[Math.floor(Math.random() * palette.length)];
    const body = Bodies.circle(
      center.x + (Math.random() - 0.5) * width * 0.6,
      center.y + (Math.random() - 0.5) * height * 0.5,
      radius,
      {
        restitution: 0.98,
        frictionAir: 0.02,
        render: {
          fillStyle: `hsla(${hue}, 90%, 65%, 0.9)`,
        },
      }
    );
    body.plugin = { hue, baseRadius: radius };
    nodes.push(body);
  }

  nodes.forEach((body, index) => {
    const anchor = anchors[index % anchors.length];
    const length = 80 + Math.random() * 240;
    const tether = Constraint.create({
      bodyA: body,
      bodyB: anchor,
      length,
      stiffness: 0.0025,
      damping: 0.04,
      render: { visible: false },
    });
    tethers.push(tether);
  });

  [0.28, 0.52, 0.74].forEach((ratio) => {
    strings.push(createString(ratio));
  });

  Composite.add(world, [...anchors, ...nodes, ...tethers]);
  strings.forEach((string) => {
    Composite.add(world, [string.leftAnchor, string.rightAnchor]);
    Composite.add(world, string.composite);
  });

  reseedNodes();
}

function createString(yRatio: number): StringRig {
  const y = height * yRatio;
  const leftAnchor = Bodies.circle(width * 0.12, y, 8, {
    isStatic: true,
    render: { visible: false },
  });
  const rightAnchor = Bodies.circle(width * 0.88, y, 8, {
    isStatic: true,
    render: { visible: false },
  });

  const group = Body.nextGroup(true);
  const segments = 22;
  const spacing = (rightAnchor.position.x - leftAnchor.position.x) / (segments - 1);

  const chain = Composites.stack(
    leftAnchor.position.x,
    y,
    segments,
    1,
    0,
    0,
    (x, yPos) =>
      Bodies.circle(x, yPos, 3, {
        collisionFilter: { group },
        frictionAir: 0.05,
        render: {
          fillStyle: "rgba(200, 235, 255, 0.45)",
        },
      })
  );

  Composites.chain(chain, 0.5, 0, -0.5, 0, {
    stiffness: 0.92,
    length: spacing,
    render: { visible: false },
  });

  const first = chain.bodies[0];
  const last = chain.bodies[chain.bodies.length - 1];

  const leftConstraint = Constraint.create({
    bodyA: first,
    bodyB: leftAnchor,
    length: 0,
    stiffness: 1,
  });
  const rightConstraint = Constraint.create({
    bodyA: last,
    bodyB: rightAnchor,
    length: 0,
    stiffness: 1,
  });

  Composite.add(chain, [leftConstraint, rightConstraint]);

  return {
    composite: chain,
    leftAnchor,
    rightAnchor,
    yRatio,
  };
}

function updateAnchors(delta: number) {
  time += delta * 0.001;
  const drift = Math.min(width, height) * 0.22;

  anchors.forEach((anchor, index) => {
    const base = time * (0.6 + index * 0.18);
    const radius = drift * (0.7 + index * 0.15);
    const x = center.x + Math.cos(base + index) * radius;
    const y = center.y + Math.sin(base * 1.4 - index) * radius * 0.7;
    Body.setPosition(anchor, { x, y });
  });
}

function wrapBody(body: Matter.Body) {
  const margin = 120;
  let { x, y } = body.position;

  if (x < -margin) x = width + margin;
  if (x > width + margin) x = -margin;
  if (y < -margin) y = height + margin;
  if (y > height + margin) y = -margin;

  if (x !== body.position.x || y !== body.position.y) {
    Body.setPosition(body, { x, y });
  }
}

function applyFields() {
  const anchorStrength = floatingMode ? 0.000025 : 0.00004;
  const pointerStrength = pointer.down ? 0.00009 : 0;
  const swirlStrength = floatingMode ? 0.0000006 : 0.0000011;

  nodes.forEach((body) => {
    let forceX = 0;
    let forceY = 0;

    anchors.forEach((anchor) => {
      const dx = anchor.position.x - body.position.x;
      const dy = anchor.position.y - body.position.y;
      const distSq = dx * dx + dy * dy + 800;
      const force = anchorStrength / distSq;
      forceX += dx * force;
      forceY += dy * force;
    });

    if (pointer.down) {
      const dx = pointer.x - body.position.x;
      const dy = pointer.y - body.position.y;
      const distSq = dx * dx + dy * dy + 600;
      const polarity = pointer.repel ? -1 : 1;
      const force = (pointerStrength * polarity) / distSq;
      forceX += dx * force;
      forceY += dy * force;
    }

    const dx = body.position.x - center.x;
    const dy = body.position.y - center.y;
    forceX += -dy * swirlStrength;
    forceY += dx * swirlStrength;

    Body.applyForce(body, body.position, { x: forceX, y: forceY });
    wrapBody(body);
  });

  sparks.forEach((spark) => {
    wrapBody(spark);
  });
}

function updateColors(frame: number) {
  if (frame % 2 !== 0) return;

  nodes.forEach((body) => {
    const hueBase = (body.plugin as { hue: number }).hue;
    const speedBoost = Math.min(body.speed * 30, 90);
    const hue = (hueBase + speedBoost + time * 18) % 360;
    body.render.fillStyle = `hsla(${hue}, 90%, 65%, 0.9)`;
  });
}

function supernova(x: number, y: number) {
  const blastRadius = Math.min(width, height) * 0.35;
  nodes.forEach((body) => {
    const dx = body.position.x - x;
    const dy = body.position.y - y;
    const dist = Math.sqrt(dx * dx + dy * dy) + 20;
    if (dist < blastRadius) {
      const force = 0.02 / dist;
      Body.applyForce(body, body.position, { x: dx * force, y: dy * force });
    }
  });

  for (let i = 0; i < 90; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.random() * 20;
    const spark = Bodies.circle(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 1 + Math.random() * 2, {
      frictionAir: 0.04,
      restitution: 0.9,
      render: {
        fillStyle: `hsla(${220 + Math.random() * 120}, 95%, 70%, 0.9)`,
        opacity: 0.8,
      },
    }) as SparkBody;
    spark.plugin = { life: 1 };
    Body.setVelocity(spark, {
      x: Math.cos(angle) * (6 + Math.random() * 10),
      y: Math.sin(angle) * (6 + Math.random() * 10),
    });
    sparks.push(spark);
    Composite.add(world, spark);
  }
}

function updateSparks() {
  for (let i = sparks.length - 1; i >= 0; i -= 1) {
    const spark = sparks[i];
    spark.plugin.life -= 0.018;
    if (spark.plugin.life <= 0) {
      Composite.remove(world, spark);
      sparks.splice(i, 1);
      continue;
    }
    spark.render.opacity = Math.max(0, spark.plugin.life);
  }
}

function drawGlow(ctx: CanvasRenderingContext2D, body: Matter.Body, intensity = 1) {
  const radius = (body.circleRadius || 3) * 5 * intensity;
  const hueBase = (body.plugin as { hue: number } | undefined)?.hue ?? 200;
  const gradient = ctx.createRadialGradient(
    body.position.x,
    body.position.y,
    0,
    body.position.x,
    body.position.y,
    radius
  );
  gradient.addColorStop(0, `hsla(${hueBase}, 100%, 70%, 0.22)`);
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(body.position.x, body.position.y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function renderOverlays() {
  const ctx = render.context;
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "rgba(5, 6, 10, 0.16)";
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  anchors.forEach((anchor, index) => {
    const ring = 18 + index * 6;
    ctx.strokeStyle = `rgba(121, 242, 255, ${0.12 + index * 0.08})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(anchor.position.x, anchor.position.y, ring, 0, Math.PI * 2);
    ctx.stroke();
  });

  if (pointer.down) {
    ctx.strokeStyle = pointer.repel ? "rgba(255, 122, 217, 0.7)" : "rgba(121, 242, 255, 0.7)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, 34, 0, Math.PI * 2);
    ctx.stroke();
  }

  nodes.forEach((body) => {
    if (body.speed > 1.8) {
      drawGlow(ctx, body, Math.min(body.speed / 6, 1.2));
    }
  });

  ctx.restore();
}

function updateStringAnchors() {
  strings.forEach((string) => {
    const y = height * string.yRatio;
    Body.setPosition(string.leftAnchor, { x: width * 0.12, y });
    Body.setPosition(string.rightAnchor, { x: width * 0.88, y });
  });
}

function resize() {
  width = window.innerWidth;
  height = window.innerHeight;
  center = { x: width / 2, y: height / 2 };

  render.options.width = width;
  render.options.height = height;

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  render.options.pixelRatio = pixelRatio;
  Render.setPixelRatio(render, pixelRatio);

  updateStringAnchors();
}

window.addEventListener("resize", resize);
window.addEventListener("pointerdown", (event) => {
  pointer.down = true;
  pointer.repel = event.shiftKey || event.button === 2;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
});
window.addEventListener("pointermove", (event) => {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
});
window.addEventListener("pointerup", () => {
  pointer.down = false;
});
window.addEventListener("pointercancel", () => {
  pointer.down = false;
});
window.addEventListener("dblclick", (event) => {
  supernova(event.clientX, event.clientY);
});
window.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

window.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    supernova(pointer.x || center.x, pointer.y || center.y);
  }
  if (event.key === "r" || event.key === "R") {
    reseedNodes();
  }
  if (event.key === "g" || event.key === "G") {
    floatingMode = !floatingMode;
  }
});

let frame = 0;
Events.on(engine, "beforeUpdate", (event) => {
  frame += 1;
  updateAnchors(event.delta);
  applyFields();
  updateColors(frame);
});

Events.on(engine, "afterUpdate", () => {
  updateSparks();
});

Events.on(render, "afterRender", () => {
  renderOverlays();
});

buildScene();
resize();
