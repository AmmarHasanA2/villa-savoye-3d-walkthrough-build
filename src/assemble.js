// Turns the generated geometry and materials into a scene graph: one mesh per material and role, instancing for repeats.
import { AlwaysStencilFunc, BackSide, Color, DecrementWrapStencilOp, Euler, FrontSide, Group, IncrementWrapStencilOp, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NotEqualStencilFunc, Plane, PlaneGeometry, Quaternion, Vector3, ZeroStencilOp } from 'three';

export function assemble(model, mats) {
  const root = new Group(), M = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3();
  for (const [key, g] of Object.entries(model.geometries)) {
    const [mat, role] = key.split('|'), mesh = new Mesh(g, mats[mat]);
    mesh.name = key; mesh.userData = { mat, role };
    mesh.castShadow = role !== 'glass' && role !== 'site' && role !== 'apron'; mesh.receiveShadow = role !== 'glass';
    if (role === 'glass') mesh.renderOrder = 3;
    mesh.matrixAutoUpdate = false; root.add(mesh);
  }
  const many = (name, geo, mat, list, place, shadow = true) => {
    const im = new InstancedMesh(geo.clone(), mats[mat], list.length); list.forEach((o, i) => { place(o); im.setMatrixAt(i, M.compose(p, q.setFromEuler(e), s)); });
    if (list.lit) { im.geometry.setAttribute('litA', new InstancedBufferAttribute(list.lit[0], 4, true)); im.geometry.setAttribute('litB', new InstancedBufferAttribute(list.lit[1], 4, true)); }
    im.name = name; im.userData = { mat, role: name }; im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false; root.add(im); return im;
  };
  const I = model.instances, U = model.unit, box = (o) => { p.set(o.x, o.z, -o.y); e.set(0, o.rot, 0); s.set(o.sx, o.sz, o.sy); };
  many('column', U.cylinder, 'stucco', I.columns, (o) => { p.set(o.x, (o.z0 + o.z1) / 2, -o.y); e.set(0, 0, 0); s.set(o.r, o.z1 - o.z0, o.r); });
  many('mullion', U.box, 'frame', I.mullions, box); many('edgePost', U.box, 'frame', I.edgePosts, box);
  many('post', U.post, 'steel', I.posts, (o) => { p.set(o.x, o.z, -o.y); e.set(0, 0, 0); s.set(o.r, o.h, o.r); });
  const lamps = many('lamp', U.globe, 'globe', I.lamps, (o) => { p.set(o.x, o.z - o.d / 2, -o.y); e.set(0, 0, 0); s.setScalar(o.d / 2); }, false); lamps.receiveShadow = false;
  const tree = (o) => { p.set(o.x, -0.05, -o.y); e.set(0, o.rot, 0); s.setScalar(o.s); };
  many('trunk', U.tree.trunk, 'bark', I.trees, tree, false); many('crown', U.tree.crown, 'leaf', I.trees, tree, false);
  const on = new Color(3.4, 2.9, 2.2), off = new Color(); root.userData.lamps = (evening, day) => { off.setRGB(0.5 * day, 0.5 * day, 0.48 * day); I.lamps.forEach((l, i) => lamps.setColorAt(i, l.always ? on : off.clone().lerp(on, evening))); lamps.instanceColor.needsUpdate = true; };
  return root;
}

// Horizontal cut through the building. The solids are counted along each line of sight; where the count is not even the
// eye is looking into cut material, and there the dark drawing colour is laid in.
export class Section {
  constructor(root, model, mats) {
    this.plane = new Plane(new Vector3(0, -1, 0), 100); this.on = false; this.group = new Group(); this.group.visible = false; this.mats = mats;
    const cut = [this.plane]; for (const [side, op] of [[BackSide, IncrementWrapStencilOp], [FrontSide, DecrementWrapStencilOp]]) {
      const m = new MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthTest: false, clippingPlanes: cut, stencilWrite: true, stencilFunc: AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op }), mesh = new Mesh(model.caps, m); mesh.renderOrder = 1; mesh.matrixAutoUpdate = false; this.group.add(mesh); }
    this.cap = new Mesh(new PlaneGeometry(23, 21), new MeshBasicMaterial({ color: 0x26282a, toneMapped: false, fog: false, stencilWrite: true, stencilRef: 0, stencilFunc: NotEqualStencilFunc, stencilFail: ZeroStencilOp, stencilZFail: ZeroStencilOp, stencilZPass: ZeroStencilOp }));
    this.cap.rotation.x = -Math.PI / 2; this.cap.position.set(10.75, 0, -9.5); this.cap.renderOrder = 1.2; this.group.add(this.cap); root.add(this.group); this.root = root;
  }
  // height above grade of the cut, or null for none
  set(z) {
    const on = z !== null; if (on) { this.plane.constant = z; this.cap.position.y = z - 0.0015; }
    if (on === this.on) return; this.on = on; this.group.visible = on;
    for (const [k, m] of Object.entries(this.mats)) if (!/^(grass|bark|leaf)$/.test(k)) { m.clippingPlanes = on ? [this.plane] : null; m.clipShadows = on; m.needsUpdate = true; }
  }
}
