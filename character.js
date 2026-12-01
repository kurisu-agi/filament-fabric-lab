'use strict';

// The approved design is a 24-year-old adult. All geometry is generated locally.
const character = (() => {
  const group = new THREE.Group();
  group.name = 'adult-character';
  group.userData.age = 24;
  body.add(group);
  const meshes = [];
  const weave = document.createElement('canvas'); weave.width = weave.height = 128;
  const weavePen = weave.getContext('2d'), threads = weavePen.createImageData(128,128);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const value=225+12*Math.sin(x*Math.PI/2)+8*Math.sin(y*Math.PI/2)+4*Math.sin(x*17+y*31);
    const at=(y*128+x)*4; threads.data.set([value,value,value,255],at);
  }
  weavePen.putImageData(threads,0,0);
  const textile = new THREE.CanvasTexture(weave);
  textile.wrapS=textile.wrapT=THREE.RepeatWrapping; textile.repeat.set(8,10);
  const cloth = color => new THREE.MeshStandardMaterial({color,roughness:.87,bumpMap:textile,bumpScale:.002,side:THREE.DoubleSide});
  const skin = new THREE.MeshStandardMaterial({color:'#e8c4b2',roughness:.83});
  const coat = cloth('#303139'), lapel = cloth('#393b46'), shirt = cloth('#f4f2ed');
  const burgundy = cloth('#742c43'), seam = cloth('#242530');
  const nail = new THREE.MeshStandardMaterial({color:'#dbb7a6',roughness:.64});
  const collarFold = cloth('#b9b5af');
  const button = new THREE.MeshStandardMaterial({color:'#3b3945',roughness:.48,metalness:.15});
  const hair = new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms:{base:{value:new THREE.Color('#24222c')}},
    vertexShader:`varying vec3 N,P; varying vec2 chart;
      void main(){N=normalize(mat3(modelMatrix)*normal);P=(modelMatrix*vec4(position,1.)).xyz;chart=uv;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    fragmentShader:`uniform vec3 base; varying vec3 N,P; varying vec2 chart;
      void main(){
        vec3 n=normalize(N),L=normalize(vec3(-.6,.8,1.)),V=normalize(cameraPosition-P);
        if(!gl_FrontFacing)n=-n;
        float diffuse=.63+.37*max(0.,dot(n,L));
        float fiber=.94+.06*sin(chart.x*380.);
        float sheen=pow(max(0.,dot(reflect(-L,n),V)),28.);
        float ribbon=exp(-pow((P.y-6.83)/.085,2.))*.009+exp(-pow((P.y-6.0)/.24,2.))*.003;
        vec3 color=base*diffuse*fiber+vec3(.80,.77,.95)*(sheen*.016+ribbon*max(0.,n.z));
        color+=vec3(.009,.012,.020)*pow(1.-abs(dot(n,V)),3.);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  const outlineMaterial = new THREE.ShaderMaterial({
    side:THREE.BackSide,
    vertexShader:`void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position+normal*.005,1.);}`,
    fragmentShader:`void main(){gl_FragColor=vec4(.008,.007,.012,1.);
      #include <colorspace_fragment>
    }`
  });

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
  function outline(mesh) {
    const line = new THREE.Mesh(mesh.geometry,outlineMaterial);
    line.name=mesh.name+'-outline'; group.add(line);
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
    const triangles = THREE.ShapeUtils.triangulateShape(points, []), positions = [], normals = [], uv = [];
    const divisions = 10;
    function vertex(a, b, c, i, j) {
      const x = a.x + (b.x - a.x) * i / divisions + (c.x - a.x) * j / divisions;
      const y = a.y + (b.y - a.y) * i / divisions + (c.y - a.y) * j / divisions;
      positions.push(x, y, frontAt(x, y, ease));
      const n=new THREE.Vector3(frontAt(x-.001,y)-frontAt(x+.001,y),frontAt(x,y-.001)-frontAt(x,y+.001),.002).normalize();
      normals.push(n.x,n.y,n.z); uv.push(x,y);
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
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    return add(name, geometry, material);
  }
  const blazer=add('tailored-blazer', grid(96, 64, (u, v) => {
    const a = (u - .5) * TAU, y = 3.86 + v * 1.84;
    const front = section(y, 2), back = section(y, 3);
    const split = .07 * Math.exp(-((Math.sin(a) / .10) ** 2)) * Math.max(0, Math.cos(a)) * (1 - smooth(0, .14, v));
    const dart=.005*Math.sin(y*32+a*3)*Math.exp(-Math.pow((y-4.32)/.22,2));
    const neckline=.08*Math.max(0,Math.cos(a))*smooth(.80,1,v);
    return new THREE.Vector3(section(y, 1) * Math.sin(a), y + split-neckline, (front + back) / 2 + ((front - back) / 2+dart) * Math.cos(a));
  }), coat);
  outline(blazer);
  ellipsoid('neck', [0, 5.79, -.015], [.145, .30, .14], skin);
  frontPatch('white-shirt', [[-.17, 5.68], [-.32, 5.43], [0, 4.49], [.32, 5.43], [.17, 5.68]], shirt, .028);
  for (const side of [-1, 1]) {
    frontPatch('blazer-lapel', [[side * .21, 5.67], [side * .49, 5.45], [side * .37, 5.23], [side * .43, 5.16], [0, 4.47], [side * .25, 5.36]], lapel, .045);
    curve('lapel-stitch', [[side * .46, 5.43], [side * .34, 5.24], [side * .39, 5.16], [.015 * side, 4.52]].map(([x, y]) => [x, y, frontAt(x, y, .051)]), .003, seam);
    frontPatch('shirt-collar', [[side * .15, 5.77], [side * .29, 5.54], [side * .16, 5.38], [side*.015, 5.57]], shirt, .070);
    curve('collar-fold',[[side*.15,5.75],[side*.27,5.54],[side*.16,5.40]].map(([x,y])=>[x,y,frontAt(x,y,.074)]),.0025,collarFold);
    frontPatch('pocket-flap', [[side * .21, 4.19], [side * .52, 4.22], [side * .52, 4.12], [side * .22, 4.09]], lapel, .040);
    add('bow-loop',grid(20,28,(u,v)=>{
      const x=side*(.03+.24*v),y=5.47+(u-.5)*(.08+.16*v);
      return new THREE.Vector3(x,y,frontAt(x,y,.10+.05*Math.sin(v*Math.PI)*(1-(2*u-1)**2)));
    }),burgundy);
    frontPatch('bow-tail', [[side * .025, 5.44], [side * .14, 5.40], [side * .15, 5.20], [side * .065, 5.26]], burgundy, .078);
    curve('tailoring-dart',[[side*.27,5.06],[side*.23,4.65],[side*.30,4.29]].map(([x,y])=>[x,y,frontAt(x,y,.012)]),.0025,seam);
    curve('pocket-welt',[[side*.22,4.20],[side*.37,4.22],[side*.51,4.23]].map(([x,y])=>[x,y,frontAt(x,y,.045)]),.0035,seam);
  }
  ellipsoid('bow-knot', [0, 5.47, frontAt(0, 5.47, .12)], [.055, .065, .035], burgundy);
  curve('shirt-placket', [[0, 5.34], [0, 5.08], [0, 4.80]].map(([x, y]) => [x, y, frontAt(x, y, .038)]), .005, shirt);
  for (const y of [5.27, 5.06, 4.85]) ellipsoid('shirt-button', [0, y, frontAt(0, y, .044)], [.015, .015, .008], shirt);
  for (const y of [4.48, 4.10]) {
    const z=frontAt(.015,y,.046);
    ellipsoid('blazer-button',[.015,y,z],[.035,.035,.012],button);
    const rim=add('button-rim',new THREE.TorusGeometry(.028,.003,6,24),button);rim.position.set(.015,y,z+.012);
    for(const dx of [-.008,.008])for(const dy of [-.008,.008])ellipsoid('button-hole',[.015+dx,y+dy,z+.013],[.003,.003,.0015],seam);
  }
  curve('front-seam', [[.015, 4.43], [.015, 4.23], [.015, 4.01]].map(([x, y]) => [x, y, frontAt(x, y, .028)]), .006, seam);

  function sleeve(side) {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * .62, 5.34, -.025), new THREE.Vector3(side * .87, 5.10, .005),
      new THREE.Vector3(side * 1.04, 4.60, .025), new THREE.Vector3(side * 1.13, 3.97, .065)
    ]);
    const sleeveMesh=add('blazer-sleeve', grid(40, 64, (u, v) => {
      const p = path.getPoint(v), t = path.getTangent(v).normalize();
      const n = new THREE.Vector3(-t.y, t.x, 0).normalize(), b = new THREE.Vector3().crossVectors(n, t);
      const a = u * TAU, radius = THREE.MathUtils.lerp(.19,.235-.10*v,smooth(0,.14,v)) + .006 * Math.sin(v * 28) * Math.exp(-(((v - .55) / .12) ** 2));
      return p.addScaledVector(n, Math.sin(a) * radius).addScaledVector(b, Math.cos(a) * radius * .88);
    }), coat);
    outline(sleeveMesh);
    ellipsoid('shirt-cuff', [side * 1.135, 3.955, .065], [.128, .070, .12], shirt);
    ellipsoid('hand-palm', [side * 1.16, 3.78, .075], [.098, .16, .067], skin);
    for (let i = 0; i < 4; i++) {
      const x = side * (1.16 + (i - 1.5) * .048), length = [.18, .235, .22, .17][i];
      curve('finger', [[x, 3.70, .075], [x + side * .010, 3.57, .08], [x + side * .013, 3.62 - length, .12]], .026, skin);
      ellipsoid('fingertip', [x + side * .013, 3.62 - length, .12], [.026, .029, .026], skin);
      ellipsoid('fingernail',[x+side*.013,3.66-length,.140],[.015,.026,.006],nail);
    }
    curve('thumb', [[side * 1.075, 3.84, .10], [side * 1.02, 3.73, .16], [side * 1.045, 3.63, .18]], .038, skin);
  }
  sleeve(-1);
  sleeve(1);

  function faceTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2048;
    const ctx = canvas.getContext('2d');
    ctx.scale(2,2);
    const base = ctx.createLinearGradient(360, 0, 670, 0);
    base.addColorStop(0, '#d6ad98'); base.addColorStop(.36, '#f0d2bd');
    base.addColorStop(.60, '#f3d6c2'); base.addColorStop(1, '#d6ad98');
    ctx.fillStyle = base; ctx.fillRect(0, 0, 1024, 1024);
    for (const x of [422, 602]) {
      const blush = ctx.createRadialGradient(x, 647, 1, x, 647, 50);
      blush.addColorStop(0, '#d8898028'); blush.addColorStop(1, '#d8898000');
      ctx.fillStyle = blush; ctx.fillRect(x - 50, 597, 100, 100);
    }
    function eye(cx, mirror) {
      ctx.save(); ctx.translate(cx, 558); ctx.scale(mirror, 1.7);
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
      ctx.strokeStyle = '#342b33'; ctx.lineCap = 'round'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-46, -6); ctx.bezierCurveTo(-19, -32, 19, -31, 41, -5); ctx.stroke();
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-31, 12); ctx.quadraticCurveTo(1, 24, 28, 10); ctx.stroke();
      ctx.lineWidth=1.5;ctx.strokeStyle='#b68d82';ctx.beginPath();ctx.moveTo(-32,-31);ctx.quadraticCurveTo(0,-48,29,-27);ctx.stroke();
      ctx.strokeStyle='#342b33';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-38,-4);ctx.lineTo(-48,-13);ctx.moveTo(-32,-13);ctx.lineTo(-39,-24);ctx.stroke();
      ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-34, -56); ctx.quadraticCurveTo(-2, -70, 30, -55); ctx.stroke();
      ctx.restore();
    }
    eye(443, 1); eye(581, -1);
    ctx.strokeStyle = '#c39b8b'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(514, 675); ctx.quadraticCurveTo(506, 717, 517, 723); ctx.stroke();
    ctx.strokeStyle='#e9bdb0';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(496,825);ctx.quadraticCurveTo(512,819,529,826);ctx.stroke();
    ctx.strokeStyle = '#a66e72'; ctx.lineWidth=1.5;ctx.beginPath(); ctx.moveTo(495, 825); ctx.quadraticCurveTo(513, 820, 529, 826); ctx.stroke();
    ctx.strokeStyle = '#fff0df'; ctx.beginPath(); ctx.moveTo(502, 835); ctx.quadraticCurveTo(512,838,521,835); ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const face = new THREE.ShaderMaterial({
    uniforms:{paint:{value:faceTexture()}},
    vertexShader:`varying vec3 N;varying vec2 chart;
      void main(){N=normalize(mat3(modelMatrix)*normal);chart=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D paint;varying vec3 N;varying vec2 chart;
      void main(){vec3 color=texture2D(paint,chart).rgb;
        color*=.87+.13*max(0.,dot(normalize(N),normalize(vec3(-.6,.7,1.))));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  const headRows=[
    [5.94,.025,.145,-.045],[6.015,.13,.235,-.10],[6.12,.24,.29,-.20],
    [6.28,.32,.322,-.295],[6.44,.36,.32,-.34],[6.62,.36,.29,-.35],
    [6.79,.32,.25,-.32],[6.95,.20,.15,-.22],[7.04,.006,-.02,-.04]
  ],headSlopes=curveSlopes(headRows);
  const headMesh=add('face', grid(128, 96, (u, v) => {
    const a=(u-.5)*TAU,y=5.94+v*1.10,s=Math.sin(a),c=Math.cos(a);
    const width=sampleCurve(headRows,headSlopes,y,1),front=sampleCurve(headRows,headSlopes,y,2),back=sampleCurve(headRows,headSlopes,y,3);
    const x=width*s,forward=Math.max(0,c);
    const nose=.033*Math.exp(-Math.pow(x/.058,2)-Math.pow((y-6.27)/.080,2))*forward**16;
    const mouth=.004*Math.exp(-Math.pow(x/.075,2)-Math.pow((y-6.16)/.032,2))*forward**12;
    const arc=c>0?Math.pow(c,.55):c;
    return new THREE.Vector3(x,y,(front+back)/2+(front-back)/2*arc+nose+mouth);
  }), face);
  outline(headMesh);
  for (const side of [-1, 1]) {
    ellipsoid('ear', [side * .35, 6.35, .015], [.066, .108, .058], skin);
    curve('ear-fold',[[side*.382,6.41,.045],[side*.394,6.36,.065],[side*.374,6.31,.057]],.005,skin);
  }

  const crown=add('hair-crown', grid(128, 64, (u, v) => {
    const a = (u - .5) * TAU, bottom = 6.16 + .47 * Math.max(0, Math.cos(a)) ** 3;
    const p = Math.acos((bottom - 6.42) / .65) * (1 - v);
    return new THREE.Vector3(.437 * Math.sin(p) * Math.sin(a), 6.42 + .65 * Math.cos(p), -.012 + .385 * Math.sin(p) * Math.cos(a));
  }), hair);
  outline(crown);
  add('long-straight-hair', grid(80, 64, (u, v) => {
    const a = Math.PI * (.5 + u), width = .44 + .13 * Math.sin(v*Math.PI*.86) - .015 * v;
    const end=4.45+.25*Math.pow(Math.abs(Math.sin(a)),1.4);
    const y = THREE.MathUtils.lerp(6.52,end,v) + .01 * v ** 10 * Math.cos(u * 14 * Math.PI);
    const ripple = .008 * Math.cos(u * 52 * Math.PI) * Math.sin(Math.PI * v);
    return new THREE.Vector3((width + ripple) * Math.sin(a), y, -.05 + (.38 + .06 * v + ripple) * Math.cos(a));
  }), hair);

  function lock(name, points, width, normal = new THREE.Vector3(0,0,1)) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const mesh=add(name, grid(16, 48, (u, v) => {
      const p = path.getPoint(v), w = width * (.72 + .28 * Math.sin(v * Math.PI)) * (1 - smooth(.65, 1, v));
      const across = (u - .5) * 2;
      const axis=new THREE.Vector3().crossVectors(normal,path.getTangent(v)).normalize();
      return p.addScaledVector(axis,across*w).addScaledVector(normal,.024*(1-across*across));
    }), hair);
    outline(mesh);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * .095, tip = [6.43,6.53,6.50,6.55,6.57,6.49,6.40][i+3];
    lock('fringe', [[x * .30-.015, 6.99, .10], [x * .77, 6.83, .34], [x, 6.64, .39], [x + .018, tip, .36]], .072);
  }
  for (const side of [-1, 1]) {
    lock('face-framing-hair', [[side * .23, 6.85, .16], [side * .39, 6.25, .23], [side * .43, 5.55, .12], [side * .46, 4.65, .04]], .070);
    lock('temple-wisp',[[side*.22,6.87,.16],[side*.34,6.50,.32],[side*.33,6.25,.32],[side*.30,6.13,.30]],.032);
  }
  for (let i = 1; i < 15; i++) {
    const a=Math.PI*(.5+i/15),s=Math.sin(a),c=Math.cos(a),tip=4.42+.25*Math.pow(Math.abs(s),1.4)+.025*Math.sin(i*1.7);
    lock('back-hair-lock',[[.27*s,6.83,-.025+.27*c],[.47*s,6.32,-.05+.40*c],[.56*s,5.35,-.05+.46*c],[.49*s,tip,-.05+.45*c]],.062,new THREE.Vector3(s,0,c));
  }

  function syncOutfit() {
    const selected = wardrobe.skirts[fabric.skirt];
    const base = selected.rgb || [[42, 44, 48], [96, 114, 133], [108, 53, 62], [218, 216, 212]][fabric.skirt];
    const rgb = dyes[fabric.shade][1] || base;
    coat.color.setRGB(...rgb.map(v => v / 255), THREE.SRGBColorSpace);
    lapel.color.copy(coat.color).multiplyScalar(1.12);
  }
  return {group, meshes, syncOutfit, top: 7.10, bottom: -1.49};
})();
