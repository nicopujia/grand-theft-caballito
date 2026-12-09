// ---------- people: photo-scanned humans (CC0, elbolilloduro via Mesh2Motion) with shared animations ----------
const PEOPLE = {
  models: {}, clips: {}, scale: 1, yawFix: 0,
  PED_POOL: ['male_5', 'male_6', 'male_10', 'male_15', 'male_32', 'female_8', 'female_9', 'female_31', 'doctor_m'],
};
// metres per second each locomotion clip covers at timeScale 1
const CLIP_SPEED = { Walk: 1.35, Jog: 3.4, Sprint: 6.2 };

async function loadPeople(loader, names, progress) {
  const anims = await loader.loadAsync('assets/people/anims.glb');
  for (const c of anims.animations) PEOPLE.clips[c.name] = c;
  let i = 0;
  for (const n of names) {
    const g = await loader.loadAsync(`assets/people/${n}.glb`);
    g.scene.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        const m = o.material; if (m) { m.roughness = Math.max(0.55, m.roughness ?? 0.8); m.metalness = 0; }
      }
    });
    PEOPLE.models[n] = g.scene; progress && progress(++i / names.length);
  }
  // normalise height to ~1.75 m whatever unit the files were authored in
  const probe = PEOPLE.models[names[0]], box = new T.Box3().setFromObject(probe), h = box.max.y - box.min.y;
  PEOPLE.scale = h > 0 ? 1.75 / h : 1;
}

class Human {
  constructor(model) {
    this.model = model;
    const src = PEOPLE.models[model] || PEOPLE.models[PEOPLE.PED_POOL[0]];
    this.root = new T.Group(); this.inner = new T.Group(); this.root.add(this.inner);
    this.body = SkeletonUtils.clone(src); this.body.scale.setScalar(PEOPLE.scale); this.body.rotation.y = PEOPLE.yawFix;
    this.inner.add(this.body);
    this.mixer = new T.AnimationMixer(this.body); this.actions = {}; this.cur = null; this.lod = 0;
  }
  act(name) {
    if (!this.actions[name]) { const c = PEOPLE.clips[name]; if (!c) return null; this.actions[name] = this.mixer.clipAction(c); }
    return this.actions[name];
  }
  play(name, fade = 0.25, once = false) {
    if (this.cur === name) return this.actions[name];
    const a = this.act(name); if (!a) return null;
    a.reset(); a.setLoop(once ? T.LoopOnce : T.LoopRepeat, Infinity); a.clampWhenFinished = once; a.timeScale = 1; a.enabled = true;
    const prev = this.cur && this.actions[this.cur];
    if (prev) a.crossFadeFrom(prev, fade, false);
    a.play(); this.cur = name; return a;
  }
  // pick idle, walk, jog or sprint from ground speed and match the stride
  locomote(speed) {
    const n = speed < 0.25 ? 'Idle_A' : speed < 2.3 ? 'Walk' : speed < 5 ? 'Jog' : 'Sprint';
    const a = this.play(n, 0.3); if (a && CLIP_SPEED[n]) a.timeScale = clamp(speed / CLIP_SPEED[n], 0.6, 1.6);
  }
  update(dt, distToCam) {
    // far away people animate at a lower rate
    const step = distToCam > 90 ? 4 : distToCam > 45 ? 2 : 1;
    this.lod = (this.lod + 1) % step; this.acc = (this.acc || 0) + dt;
    if (this.lod === 0) { this.mixer.update(this.acc); this.acc = 0; }
  }
  dispose(scene) { scene.remove(this.root); this.mixer.stopAllAction(); }
}

// bronze statues use the same scans, frozen in a pose
function statueHuman(model, pose) {
  const h = new Human(model); const a = h.play(pose || 'Idle_FoldArms', 0); h.mixer.update(0.7);
  const bronze = new T.MeshStandardMaterial({ color: 0x6b5a3a, metalness: 0.85, roughness: 0.38 });
  h.body.traverse(o => { if (o.isMesh) { o.material = bronze; } });
  return h;
}
