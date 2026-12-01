'use strict';

// The approved design is a 24-year-old adult. All geometry is generated locally.
const character = (() => {
  const group = new THREE.Group();
  group.name = 'adult-character';
  group.userData.age = 24;
  body.add(group);
  const meshes = [];
  const ramp = new THREE.DataTexture(new Uint8Array([100, 175, 225, 255]), 4, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  const toon = color => new THREE.MeshToonMaterial({color, gradientMap: ramp, side: THREE.DoubleSide});
  const skin = toon('#eac3ad'), hair = toon('#20212b'), hairLight = toon('#343744');
  const coat = toon('#303139'), lapel = toon('#393b46'), shirt = toon('#f4f2ed');
  const burgundy = toon('#742c43'), seam = toon('#20212a'), button = toon('#62616a');

  function add(name, geometry, material) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.userData.character = true;
    group.add(mesh);
    meshes.push(mesh);
    return mesh;
  }
  function ellipsoid(name, center, scale, material) {
    const geometry = new THREE.SphereGeometry(1, 32, 24);
    geometry.scale(...scale);
    geometry.translate(...center);
    return add(name, geometry, material);
  }
  function curve(name, points, radius, material) {
    return add(name, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 24, radius, 6, false), material);
  }
  const sections = [
    [3.86, .66, .45, -.38], [4.06, .64, .46, -.34], [4.36, .58, .46, -.31],
    [4.65, .61, .49, -.32], [4.98, .70, .51, -.34], [5.26, .78, .44, -.34],
    [5.49, .80, .33, -.30], [5.59, .63, .24, -.24], [5.70, .21, .18, -.17]
  ];
  const tangents = curveSlopes(sections);
  function section(y, k) { return sampleCurve(sections, tangents, y, k); }
  function frontAt(x, y, ease = .018) {
    const front = section(y, 2), back = section(y, 3), w = section(y, 1);
    return (front + back) / 2 + (front - back) / 2 * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) + ease;
  }
  function frontPatch(name, xy, material, ease = .024) {
    const points = xy.map(([x, y]) => new THREE.Vector2(x, y));
    const triangles = THREE.ShapeUtils.triangulateShape(points, []), positions = [];
    const divisions = 10;
    function vertex(a, b, c, i, j) {
      const x = a.x + (b.x - a.x) * i / divisions + (c.x - a.x) * j / divisions;
      const y = a.y + (b.y - a.y) * i / divisions + (c.y - a.y) * j / divisions;
      positions.push(x, y, frontAt(x, y, ease));
    }
    for (const ids of triangles) {
      const [a, b, c] = ids.map(i => points[i]);
      for (let i = 0; i < divisions; i++) for (let j = 0; j < divisions - i; j++) {
        vertex(a, b, c, i, j); vertex(a, b, c, i + 1, j); vertex(a, b, c, i, j + 1);
        if (i + j < divisions - 1) {
          vertex(a, b, c, i + 1, j); vertex(a, b, c, i + 1, j + 1); vertex(a, b, c, i, j + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return add(name, geometry, material);
  }
  add('tailored-blazer', grid(96, 64, (u, v) => {
    const a = (u - .5) * TAU, y = 3.86 + v * 1.84;
    const front = section(y, 2), back = section(y, 3);
    const split = .07 * Math.exp(-((Math.sin(a) / .10) ** 2)) * Math.max(0, Math.cos(a)) * (1 - smooth(0, .14, v));
    return new THREE.Vector3(section(y, 1) * Math.sin(a), y + split, (front + back) / 2 + (front - back) / 2 * Math.cos(a));
  }), coat);
  ellipsoid('neck', [0, 5.79, .015], [.185, .32, .175], skin);
  frontPatch('white-shirt', [[-.19, 5.70], [-.34, 5.43], [0, 4.49], [.34, 5.43], [.19, 5.70]], shirt, .028);
  for (const side of [-1, 1]) {
    frontPatch('blazer-lapel', [[side * .21, 5.67], [side * .49, 5.45], [side * .37, 5.23], [side * .43, 5.16], [0, 4.47], [side * .25, 5.36]], lapel, .045);
    curve('lapel-stitch', [[side * .46, 5.43], [side * .34, 5.24], [side * .39, 5.16], [.015 * side, 4.52]].map(([x, y]) => [x, y, frontAt(x, y, .051)]), .007, seam);
    frontPatch('shirt-collar', [[side * .17, 5.78], [side * .29, 5.52], [side * .16, 5.40], [0, 5.60]], shirt, .070);
    frontPatch('pocket-flap', [[side * .21, 4.19], [side * .52, 4.22], [side * .52, 4.12], [side * .22, 4.09]], lapel, .040);
    frontPatch('bow-loop', [[side * .025, 5.49], [side * .24, 5.57], [side * .27, 5.39], [side * .04, 5.43]], burgundy, .111);
    frontPatch('bow-tail', [[side * .025, 5.44], [side * .14, 5.40], [side * .15, 5.20], [side * .065, 5.26]], burgundy, .078);
  }
  ellipsoid('bow-knot', [0, 5.47, frontAt(0, 5.47, .12)], [.055, .065, .035], burgundy);
  curve('shirt-placket', [[0, 5.34], [0, 5.08], [0, 4.80]].map(([x, y]) => [x, y, frontAt(x, y, .038)]), .005, shirt);
  for (const y of [5.27, 5.06, 4.85]) ellipsoid('shirt-button', [0, y, frontAt(0, y, .044)], [.015, .015, .008], shirt);
  for (const y of [4.48, 4.10]) ellipsoid('blazer-button', [.015, y, frontAt(.015, y, .046)], [.041, .041, .017], button);
  curve('front-seam', [[.015, 4.43], [.015, 4.23], [.015, 4.01]].map(([x, y]) => [x, y, frontAt(x, y, .028)]), .006, seam);

  function sleeve(side) {
    ellipsoid('blazer-shoulder', [side * .76, 5.38, -.025], [.24, .23, .21], coat);
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * .74, 5.42, -.025), new THREE.Vector3(side * .91, 5.02, .005),
      new THREE.Vector3(side * 1.04, 4.60, .025), new THREE.Vector3(side * 1.13, 3.97, .065)
    ]);
    add('blazer-sleeve', grid(32, 48, (u, v) => {
      const p = path.getPoint(v), t = path.getTangent(v).normalize();
      const n = new THREE.Vector3(-t.y, t.x, 0).normalize(), b = new THREE.Vector3().crossVectors(n, t);
      const a = u * TAU, radius = .235 - .10 * v + .006 * Math.sin(v * 28) * Math.exp(-(((v - .55) / .12) ** 2));
      return p.addScaledVector(n, Math.sin(a) * radius).addScaledVector(b, Math.cos(a) * radius * .88);
    }), coat);
    ellipsoid('shirt-cuff', [side * 1.135, 3.955, .065], [.128, .070, .12], shirt);
    ellipsoid('hand-palm', [side * 1.16, 3.78, .075], [.104, .175, .067], skin);
    for (let i = 0; i < 4; i++) {
      const x = side * (1.16 + (i - 1.5) * .048), length = [.18, .235, .22, .17][i];
      curve('finger', [[x, 3.70, .075], [x + side * .010, 3.57, .08], [x + side * .013, 3.62 - length, .12]], .026, skin);
      ellipsoid('fingertip', [x + side * .013, 3.62 - length, .12], [.026, .029, .026], skin);
    }
    curve('thumb', [[side * 1.075, 3.84, .10], [side * 1.02, 3.73, .16], [side * 1.045, 3.63, .18]], .038, skin);
  }
  sleeve(-1);
  sleeve(1);

  function faceTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    const base = ctx.createLinearGradient(360, 0, 670, 0);
    base.addColorStop(0, '#d6ad98'); base.addColorStop(.36, '#f0d2bd');
    base.addColorStop(.60, '#f3d6c2'); base.addColorStop(1, '#d6ad98');
    ctx.fillStyle = base; ctx.fillRect(0, 0, 1024, 1024);
    for (const x of [419, 605]) {
      const blush = ctx.createRadialGradient(x, 556, 1, x, 556, 42);
      blush.addColorStop(0, '#d8898028'); blush.addColorStop(1, '#d8898000');
      ctx.fillStyle = blush; ctx.fillRect(x - 44, 513, 88, 88);
    }
    function eye(cx, mirror) {
      ctx.save(); ctx.translate(cx, 491); ctx.scale(mirror, 1);
      ctx.beginPath(); ctx.moveTo(-42, 0); ctx.bezierCurveTo(-19, -32, 19, -31, 41, -5);
      ctx.bezierCurveTo(26, 18, -15, 24, -42, 0); ctx.closePath();
      ctx.fillStyle = '#fffaf5'; ctx.fill();
      ctx.save(); ctx.clip();
      const iris = ctx.createLinearGradient(0, -26, 0, 23);
      iris.addColorStop(0, '#26212b'); iris.addColorStop(.6, '#685245'); iris.addColorStop(1, '#ba9471');
      ctx.fillStyle = iris; ctx.beginPath(); ctx.ellipse(0, -1, 21, 29, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#211d27'; ctx.beginPath(); ctx.ellipse(0, -3, 8, 22, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fffdf9'; ctx.beginPath(); ctx.ellipse(-9, -13, 7, 8, -.3, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10, 12, 3, 4, 0, 0, TAU); ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#342b33'; ctx.lineCap = 'round'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(-46, -6); ctx.bezierCurveTo(-19, -32, 19, -31, 41, -5); ctx.stroke();
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-31, 12); ctx.quadraticCurveTo(1, 24, 28, 10); ctx.stroke();
      ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-34, -44); ctx.quadraticCurveTo(-2, -59, 30, -44); ctx.stroke();
      ctx.restore();
    }
    eye(443, 1); eye(581, -1);
    ctx.strokeStyle = '#c39b8b'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(513, 575); ctx.quadraticCurveTo(506, 605, 515, 608); ctx.stroke();
    ctx.strokeStyle = '#a66e72'; ctx.beginPath(); ctx.moveTo(495, 692); ctx.quadraticCurveTo(513, 686, 529, 693); ctx.stroke();
    ctx.strokeStyle = '#fff0df'; ctx.beginPath(); ctx.moveTo(502, 701); ctx.lineTo(521, 701); ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const face = new THREE.MeshBasicMaterial({map: faceTexture(), side: THREE.DoubleSide});
  add('face', grid(96, 72, (u, v) => {
    const a = (u - .5) * TAU, p = (v - .5) * Math.PI, sy = Math.sin(p), c = Math.cos(p);
    const jaw = 1 - .24 * smooth(.0, .95, -sy);
    const x = .405 * Math.sin(a) * c * jaw, y = 6.40 + (sy < 0 ? .46 : .61) * sy;
    const nose = .048 * Math.exp(-((x / .065) ** 2) - ((y - 6.30) / .10) ** 2) * Math.max(0, Math.cos(a)) ** 12;
    return new THREE.Vector3(x, y, .015 + .343 * Math.cos(a) * c + nose);
  }), face);
  for (const side of [-1, 1]) ellipsoid('ear', [side * .38, 6.35, .015], [.073, .115, .065], skin);

  add('hair-crown', grid(96, 40, (u, v) => {
    const a = (u - .5) * TAU, bottom = 6.16 + .47 * Math.max(0, Math.cos(a)) ** 3;
    const p = Math.acos((bottom - 6.42) / .65) * (1 - v);
    return new THREE.Vector3(.437 * Math.sin(p) * Math.sin(a), 6.42 + .65 * Math.cos(p), -.012 + .385 * Math.sin(p) * Math.cos(a));
  }), hair);
  add('long-straight-hair', grid(80, 64, (u, v) => {
    const a = Math.PI * (.5 + u), width = .44 + .17 * smooth(0, .42, v) - .025 * v;
    const y = 6.52 - 2.17 * v + .045 * v ** 10 * Math.cos(u * 14 * Math.PI);
    const ripple = .008 * Math.cos(u * 52 * Math.PI) * Math.sin(Math.PI * v);
    return new THREE.Vector3((width + ripple) * Math.sin(a), y, -.05 + (.38 + .06 * v + ripple) * Math.cos(a));
  }), hair);

  function lock(name, points, width, material = hair) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    add(name, grid(10, 36, (u, v) => {
      const p = path.getPoint(v), w = width * (.60 + .40 * Math.sin(v * Math.PI)) * (1 - smooth(.76, 1, v));
      const across = (u - .5) * 2;
      p.x += across * w;
      p.z += .020 * (1 - across * across);
      return p;
    }), material);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * .095, tip = 6.54 + .065 * Math.abs(i) / 3;
    lock('fringe', [[x * .40, 6.98, .16], [x * .78, 6.84, .33], [x, 6.66, .38], [x + .018, tip, .36]], .064);
  }
  for (const side of [-1, 1]) {
    lock('face-framing-hair', [[side * .31, 6.82, .19], [side * .40, 6.40, .19], [side * .45, 5.65, .09], [side * .48, 4.52, .01]], .092);
    lock('side-hair-highlight', [[side * .393, 6.55, .225], [side * .433, 6.08, .15], [side * .477, 5.35, .075], [side * .48, 4.72, .05]], .012, hairLight);
  }
  for (let i = 1; i < 12; i++) {
    const a = Math.PI * (.5 + i / 12);
    curve('hair-strand', [0, .3, .7, 1].map(v => [( .45 + .14 * smooth(0, .42, v)) * Math.sin(a), 6.49 - 2.10 * v, -.05 + (.392 + .06 * v) * Math.cos(a)]), .0035, hairLight);
  }

  function syncOutfit() {
    const selected = wardrobe.skirts[fabric.skirt];
    const base = selected.rgb || [[42, 44, 48], [96, 114, 133], [108, 53, 62], [218, 216, 212]][fabric.skirt];
    const rgb = dyes[fabric.shade][1] || base;
    coat.color.setRGB(...rgb.map(v => v / 255), THREE.SRGBColorSpace);
    lapel.color.copy(coat.color).multiplyScalar(1.18);
  }
  return {group, meshes, syncOutfit, top: 7.10, bottom: -1.49};
})();
