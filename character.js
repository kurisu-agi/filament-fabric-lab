'use strict';

// Dimensions are in the cloth lab's body space. The face chart is a frontal
// orthographic drawing. The nose, lips, jaw and orbit also have a side profile.
const character = (() => {
  const group = new THREE.Group();
  group.name = 'adult-character';
  group.userData.age = 24;
  body.add(group);
  const meshes = [];
  const vec = (x, y, z) => new THREE.Vector3(x, y, z);
  const mix = THREE.MathUtils.lerp;
  const bell = (x, center, width) => Math.exp(-((x - center) ** 2) / (width * width));
  const table = rows => {
    const slopes = curveSlopes(rows);
    return (y, column) => sampleCurve(rows, slopes, y, column);
  };

  function add(name, geometry, material) {
    const {position,normal,uv}=geometry.attributes;
    geometry.setAttribute('bindPoint',position.clone());
    if(material.userData.woven){
      for(let i=0;i<position.count;i++)
        uv.setXY(i,.40*position.getX(i)+.27*(1-Math.abs(normal.getZ(i)))*position.getZ(i),.72*position.getY(i));
    }
    if(material.userData.hairFiber){
      const stride=geometry.userData.columns+1,flow=new Float32Array(3*position.count);
      const along=vec(),previous=vec();
      for(let i=0;i<position.count;i++){
        const lo=i<stride?i:i-stride,hi=i+stride>=position.count?i:i+stride;
        along.fromBufferAttribute(position,hi).sub(previous.fromBufferAttribute(position,lo)).normalize().toArray(flow,3*i);
      }
      geometry.setAttribute('hairFlow',new THREE.BufferAttribute(flow,3));
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.userData.character = true;
    group.add(mesh);
    meshes.push(mesh);
    return mesh;
  }

  // Open pattern pieces keep their own edge normals. Only a closed ring has a
  // duplicate vertex at its seam and needs the seam normals averaged.
  function surface(cols, rows, point, closed = false) {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const p = point(i / cols, j / rows);
        pos.push(p.x, p.y, p.z);
        uv.push(i / cols, j / rows);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * (cols + 1) + i, next = k + cols + 1;
      idx.push(k, k + 1, next + 1, k, next + 1, next);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.userData.columns=cols;
    g.computeVertexNormals();
    if(closed){g.userData.seam=[cols,rows];closeNormalSeam(g,cols,rows);}
    return g;
  }

  function oval(name, center, radii, mat, tilt = 0) {
    const g = new THREE.SphereGeometry(1, 22, 14);
    g.scale(...radii);
    g.rotateZ(tilt);
    g.translate(...center);
    return add(name, g, mat);
  }

  // All the small ink and piping marks of one material share a draw call.
  const strokes = new Map();
  function stroke(name, pts, radius, mat) {
    if (!strokes.has(mat)) strokes.set(mat, {name, pos: [], norm: [], idx: []});
    const batch = strokes.get(mat);
    const path = new THREE.CatmullRomCurve3(pts.map(p => vec(...p)));
    const g = new THREE.TubeGeometry(path, Math.max(6, pts.length * 4), radius, 5, false);
    const start = batch.pos.length / 3;
    batch.pos.push(...g.attributes.position.array);
    batch.norm.push(...g.attributes.normal.array);
    for (const i of g.index.array) batch.idx.push(i + start);
    g.dispose();
  }

  // Use the same studio, wool tile and skin fields as the existing skirt and legs.
  // Bind coordinates keep the weave and pore pattern fixed to the moving surface.
  const bindVertex=vertexShader.replace('void main()', 'attribute vec3 bindPoint; void main()')
    .replace('vLocal=position;', 'vLocal=bindPoint;');
  function material(fragment,uniforms={}) {
    const m=surfaceMaterial(common+fragment,uniforms,{side:THREE.DoubleSide});
    m.vertexShader=bindVertex;
    return m;
  }
  function cloth(value,pile=.83,sheen=0) {
    const tint=new THREE.Color(value);
    const m=material(skirtFabric+`
      uniform vec3 tint; uniform float pile,sheen;
      void main(){
        vec3 N=normalize(gl_FrontFacing?vNormal:-vNormal);
        vec3 dye=sRGBTransferOETF(vec4(tint,1.)).rgb;
        vec3 base=flannel(dye,vUv,N,pile,1.);
        vec3 halfV=normalize(keyLight()+sightLine()),thread=normalize(cross(vec3(0,1,0),N)+vec3(.00001));
        float across=dot(thread,halfV);
        float lobe=pow(max(dot(N,halfV),0.),15.)*exp(-6.*across*across);
        gl_FragColor=vec4(base+sheen*(.6*dye+vec3(.13))*lobe,1.);
      }`,{...skirtUniforms,skirtStyle:{value:0},tint:{value:tint},pile:{value:pile},sheen:{value:sheen}});
    m.color=tint;m.userData.woven=true;
    return m;
  }
  function skinMaterial(drawing,pigment=[1,1,1]) {
    return material(skinLayers+torsoLight+`
      ${drawing?'uniform sampler2D drawing;':''}
      uniform vec3 pigment;
      void main(){
        vec3 N=normalize(gl_FrontFacing?vNormal:-vNormal);
        ${drawing?`SkinLayer tissue;
          // The face uses the body's base complexion and the same studio response.
          // Its broad cheek colour is painted without the leg's follicle pattern.
          tissue.color=vec3(.934,.743,.650);
          tissue.normal=N;
          tissue.roughness=.57;
          vec4 paint=texture2D(drawing,vUv);
          if(paint.a<.75 && vLocal.z>.16)discard;
          vec3 mark=paint.rgb/vec3(1.,.8863,.8157);
          tissue.color*=mix(vec3(1.),mark,smoothstep(.01,.14,vLocal.z));
          tissue.roughness+=.075*(1.-mark.r);`:`float cheek=bell(abs(vLocal.x),.24,.085)*bell(vLocal.y,6.29,.09);
          SkinLayer tissue=skinAtUV(N,.045+.16*cheek,.17,0.,vUv.x,skinTiles,skinOffset);`}
        tissue.color*=pigment;
        vec3 lit=lightTorso(illuminateSkin(tissue,0.,1.),tissue.normal);
        ${drawing?`float front=smoothstep(.06,.27,vLocal.z);
          lit=mix(lit,tissue.color*(.93+.08*max(dot(N,keyLight()),0.)),.37*front);`:''}
        gl_FragColor=vec4(lit,1.);
      }`,{...skinUniforms(2.7,.51,.31),pigment:{value:new THREE.Vector3(...pigment)},...(drawing?{drawing:{value:drawing}}:{})});
  }
  const skin=skinMaterial();
  const coat=cloth('#303039'),lapel=cloth('#373541'),pocket=cloth('#363540');
  const shirt=cloth('#f6f3f8',.22),shirtShade=cloth('#d2cdd5',.2);
  const silk=cloth('#79293e',.23,.44),silkShadow=cloth('#551f30',.23,.40),foldedSilk=silk;
  const coatInk=cloth('#16161b',.25),hardButton=cloth('#444148',.05,.50);
  const nail=skinMaterial(null,[1.03,.92,.90]);
  const earShadow=skinMaterial(null,[.86,.74,.70]),earInk=skinMaterial(null,[.70,.55,.52]);

  // End below the waistband. The gently squared hip section clears the skirt
  // pleats, while the centre-front quarters round up towards the fastening.
  const jacket = table([
    [3.55,.950,.540,-.757], [3.70,.904,.523,-.716], [3.88,.820,.504,-.620],
    [4.07,.721,.487,-.430], [4.30,.627,.455,-.357], [4.47,.614,.454,-.349],
    [4.65,.634,.486,-.351], [4.92,.682,.530,-.365], [5.13,.722,.527,-.372],
    [5.32,.744,.452,-.364], [5.48,.736,.366,-.325], [5.59,.704,.292,-.274],
    [5.66,.633,.238,-.235], [5.71,.480,.193,-.216], [5.77,.271,.159,-.171],
    [5.805,.176,.130,-.151]
  ]);
  function chestEase(x,y) {
    return .034*bell(Math.abs(x),.29,.18)*bell(y,5.03,.23)
      -.011*bell(x,0,.11)*bell(y,5.06,.24);
  }
  function front(x, y) {
    const w = jacket(y, 1), f = jacket(y, 2), b = jacket(y, 3);
    const c = Math.sqrt(Math.max(0, 1 - (x / w) ** 2));
    return (f+b)/2 + (f-b)/2 * c ** .86 + chestEase(x,y)*c;
  }
  const baseY = 3.55, collarY = 5.805;
  const opening = table([[3.55,.017],[4.67,.017],[4.78,.030],[5.05,.135],
    [5.34,.240],[5.55,.268],[5.70,.213],[5.805,.155]]);
  function coatPoint(u, v) {
    const level = mix(baseY, collarY, v);
    const limit = Math.asin(Math.min(.97, opening(level, 1) / jacket(level, 1)));
    const a = mix(limit, TAU-limit, u);
    const hem = .173 * bell(Math.min(a, TAU-a), 0, .125)
              + .035 * Math.abs(Math.sin(a)) ** 3;
    const y = level + hem * (1-smooth(0,.23,v));
    const w = jacket(y,1), f = jacket(y,2), b = jacket(y,3), c = Math.cos(a);
    // The joined thigh roots make the rear of the skirt fuller on the
    // diagonals than an ellipse, especially immediately below the belt.
    const hip = (1-smooth(3.91,4.18,y))*Math.max(0,-c);
    const z = (f+b)/2 + (f-b)/2 * (c > 0 ? c ** .86 : c)
      - .185*hip*Math.sin(2*a)**2 + chestEase(w*Math.sin(a),y)*Math.max(0,c);
    return vec(w*Math.sin(a), y, z);
  }
  add('tailored-blazer', surface(96, 54, coatPoint), coat);
  for (const edge of [0,1]) {
    add('front-facing',surface(3,54,(u,v)=>{
      const p=coatPoint(edge,v);
      p.z-=.026*(1-u);p.x+=(edge===0?1:-1)*.003*(1-u);return p;
    }),lapel);
  }

  // A curved insert or facing sampled through ordered horizontal stations.
  // Each station is [height, left edge, right edge].
  function panel(name, rows, side, mat, offset, bulge = 0) {
    const get = table(rows), lo = rows[0][0], hi = rows[rows.length - 1][0];
    return add(name, surface(12, 40, (u,v) => {
      const y = mix(lo, hi, v), x = side * mix(get(y,1),get(y,2),u);
      return vec(x,y,front(x,y) + offset + bulge * Math.sin(Math.PI*u));
    }), mat);
  }

  function bandPoint(a,v) {
    const c=Math.cos(a);
    return vec(Math.sin(a)*mix(.232,.165,v),
      mix(5.697,5.892,v)-.135*Math.max(0,c)**1.8,
      -.013+c*mix(.211,.156,v));
  }
  // The shirt and stand share a sewn ring, including the dip at the throat.
  // Its upper corners disappear inside the armhole and the coat collar.
  add('white-shirt',surface(64,34,(u,v)=>{
    const a=(u-.5)*TAU, c=Math.cos(a), level=mix(4.645,5.53,Math.min(v/.82,1));
    const x=jacket(level,1)*.81*Math.sin(a), f=jacket(level,2), b=jacket(level,3);
    const z=(f+b)/2+((f-b)/2-.023)*(c>0?c**.84:c)
      +chestEase(x,level)*Math.max(0,c);
    return vec(x,level,z).lerp(bandPoint(a,0),Math.max(0,(v-.82)/.18));
  },true),shirt);
  add('back-collar',surface(52,6,(u,v)=>{
    const lower=coatPoint(u,1);
    const limit=Math.asin(opening(collarY,1)/jacket(collarY,1));
    const a=mix(limit,TAU-limit,u);
    return lower.lerp(bandPoint(a,.77),v);
  }),lapel);
  const lengthAt = (points, dz) => points.map(([x,y]) => [x,y,front(x,y)+dz]);
  for (const s of [-1,1]) {
    // The notched gorge has two cut edges with the top collar lapping the lapel.
    const revers=[[4.73,.018,.021],[5.02,.118,.215],[5.23,.192,.346],
      [5.428,.245,.476],[5.497,.259,.365],[5.543,.257,.444],
      [5.67,.207,.336],[5.754,.154,.242]];
    // Cut corners are explicit vertices in the pattern and in its piping.
    function lapelPoint(u,v) {
      const row=v*(revers.length-1), k=Math.min(revers.length-2,Math.floor(row));
      const lower=revers[k], upper=revers[k+1], t=row-k;
      const y=mix(lower[0],upper[0],t);
      const x=s*mix(mix(lower[1],upper[1],t),mix(lower[2],upper[2],t),u);
      return vec(x,y,front(x,y)+.007+.010*Math.sin(Math.PI*u));
    }
    add('notched-lapel',surface(12,7*(revers.length-1),lapelPoint),lapel);
    const inkEdge=surface(2,7*(revers.length-1),(u,v)=>{
      const p=lapelPoint(.976+.024*u,v);p.z+=.0007;return p;
    });
    add('lapel-piping',inkEdge,coatInk);
    stroke('gorge-seam',lengthAt([[s*.267,5.548],[s*.316,5.520],[s*.365,5.497]],.015),.0018,coatInk);
    stroke('jacket-edgestitch', lengthAt([[.35,5.08],[.324,4.83],[.298,4.49],[.32,4.24],[.42,3.67]]
      .map(([x,y])=>[s*x,y]),.003), .0026,coatInk);

    // A welt and a drooping flap cut on the hip, both following its curvature.
    const flap = (u,v) => {
      const x = s*mix(.298,.574,u), y = 4.071 + .031*u + .126*v
        + .018*(1-v)**3 * (Math.abs(u-.5)*2)**8;
      return vec(x,y,front(x,y)+.009+.008*(1-v));
    };
    add('pocket-flap', surface(22,8,flap), pocket);
    stroke('jacket-edgestitch', [[0,1],[.5,1],[1,1],[1,0],[.85,0],[.15,0],[0,0],[0,.86]]
      .map(([u,v])=>flap(u,v).toArray()), .004,coatInk);
    stroke('jacket-edgestitch', Array.from({length:21},(_,i)=>coatPoint(s===1?i/90:1-i/90,.001)
      .toArray()), .006,coatInk);
  }
  // A narrow underlap fills the buttoned section, ending at the front split.
  panel('coat-underlap',[[3.72,-.022,.022],[4.54,-.029,.030],[4.721,-.027,.031]],1,coat,-.010);
  stroke('jacket-edgestitch',lengthAt([[.017,3.73],[.017,4.18],[.017,4.50],[.022,4.77]],.003),.004,coatInk);
  for (const y of [4.72,4.31]) {
    const x = .025, z = front(x,y)+.014;
    oval('horn-button',[x,y,z],[.043,.043,.015],coatInk);
    oval('button-face',[x,y,z+.010],[.034,.034,.012],hardButton);
    for (const dx of [-.009,.009]) stroke('button-holes',[[x+dx,y-.006,z+.021],
      [x+dx,y+.006,z+.021]],.0035,coatInk);
  }
  for (const y of [5.29,5.06,4.89]) oval('shirt-button',[0,y,front(0,y)-.019],[.017,.017,.007],shirtShade);
  stroke('shirt-stitching',lengthAt([[-.031,5.50],[-.031,5.32],[-.031,5.07],[-.025,4.91]],-.020),.0025,shirtShade);

  // The neck disappears inside a standing shirt band, whose front dips under
  // the chin. Its back edge sits higher at the nape.
  const neck = table([[5.68,.207,.149,-.172],[5.79,.176,.125,-.166],
    [5.93,.150,.115,-.148],[6.08,.155,.094,-.161],[6.23,.198,.074,-.205]]);
  add('neck', surface(48,22,(u,v)=>{
    const a = u*TAU, y = mix(5.68,6.23,v), f=neck(y,2), b=neck(y,3);
    return vec(neck(y,1)*Math.sin(a),y,(f+b)/2+(f-b)/2*Math.cos(a));
  },true),skin);
  add('standing-shirt-collar',surface(54,10,(u,v)=>bandPoint((u-.5)*TAU,v),true),shirt);
  for (const s of [-1,1]) {
    const collarPoint = (u,v) => {
      const angle=s*mix(.055,1.72,u), top=bandPoint(angle,1);
      const x=s*(.018+.178*u);
      const y=5.702-.098*u;
      const foot=vec(x,y,front(x,y)+.019);
      const point=foot.lerp(top,v);
      point.z+=.025*Math.sin(Math.PI*v);return point;
    };
    add('collar-point',surface(14,16,collarPoint),shirt);
    stroke('collar-topstitch',[[0,1],[0,.64],[0,.18],[0,0],[.48,0],[1,0],[1,.38],[1,.70]]
      .map(([u,v])=>collarPoint(u,v).toArray()),.0025,shirtShade);
    const loop = (u,v) => {
      const x=s*(.032+.202*u), spread=.035+.076*u;
      const y=5.638+.025*u+spread*(2*v-1)*(1-.12*u**8);
      const fold=.055*Math.sin(Math.PI*u)**.7 * (.3+.7*Math.sin(Math.PI*v))
        -.016*bell(v,.54,.16)*Math.sin(Math.PI*u);
      return vec(x,y,front(x,y)+.039+fold);
    };
    add('silk-bow-loop',surface(26,18,loop),foldedSilk);
    add('ribbon-return',surface(16,5,(u,v)=>{
      const p=loop(1,u);
      p.x-=s*.011*(1-v);p.z-=.027*(1-v);return p;
    }),silkShadow);

    panel('ribbon-tail',[[5.363,.127,.132],[5.395,.089,.220],[5.505,.054,.172],
      [5.62,.006,.074]],s,silk,.039,.018);
  }
  oval('bow-knot',[0,5.639,front(0,5.639)+.066],[.049,.053,.033],silkShadow,-.10);

  // Set-in sleeve heads blend into the shoulder slope. Narrower cuffs hang
  // slightly out from the hips, with the palm turned towards the thigh.
  const arm = table([
    [3.391,1.165,.044,.143,.118],[3.52,1.143,.044,.142,.120],
    [3.91,1.050,.027,.147,.129],[4.23,.962,-.017,.155,.143],
    [4.37,.913,-.041,.158,.150],[4.49,.875,-.050,.143,.140],
    [4.68,.837,-.054,.142,.158],[5.05,.785,-.044,.154,.185],
    [5.34,.744,-.047,.166,.204],[5.50,.712,-.049,.157,.183],
    [5.60,.681,-.054,.127,.145],[5.666,.639,-.064,.069,.093],
    [5.681,.614,-.073,.012,.019]
  ]);
  function sleevePoint(s,a,h) {
    const sn=Math.sin(a), c=Math.cos(a);
    const folds=.022*bell(h,4.42+.11*sn,.050)-.020*bell(h,4.49+.11*sn,.047)
      +.016*bell(h,4.60-.095*c,.055)+.009*bell(h,4.81+.16*sn,.060);
    return vec(s*(arm(h,1)+(arm(h,3)+folds)*sn),
      h+.045*sn*(1-smooth(3.45,3.84,h)),arm(h,2)+(arm(h,4)+folds)*c);
  }
  const palm = table([
    [-.235,.002,.002],[-.22,.045,.040],[-.18,.088,.056],[-.11,.117,.065],
    [.02,.131,.075],[.12,.106,.073],[.20,.083,.065],[.25,.078,.061]
  ]);
  for (const s of [-1,1]) {
    add('blazer-sleeve',surface(40,56,(u,v)=>sleevePoint(s,s*u*TAU,mix(3.391,5.681,v)),true),coat);
    add('shirt-cuff',surface(36,6,(u,v)=>{
      const a=s*u*TAU, p=sleevePoint(s,a,3.397);
      p.x-=s*.011*Math.sin(a);p.z-=.012*Math.cos(a);
      p.y-=.045*(1-v);return p;
    },true),shirt);
    add('cuff-facing',surface(32,3,(u,v)=>{
      const a=s*u*TAU,p=sleevePoint(s,a,3.397);
      p.x-=s*(.011+.080*(1-v))*Math.sin(a);
      p.z-=(.012+.077*(1-v))*Math.cos(a);
      p.y-=.045-.007*(1-v);return p;
    },true),shirtShade);
    for(const h of [3.53,3.635]) {
      const p=sleevePoint(s,2.22,h);
      oval('sleeve-button',p.toArray(),[.021,.023,.021],hardButton);
    }
    const center=[1.178,3.18,.057];
    function handPoint(l,h,d) {
      const turn=.86, c=Math.cos(turn),n=Math.sin(turn);
      return vec(s*(center[0]-.11*h+l*c+d*n),center[1]+h,center[2]-l*n+d*c);
    }
    add('hand-palm',surface(36,24,(u,v)=>{
      const a=s*u*TAU, h=mix(-.235,.25,v);
      return handPoint(palm(h,1)*Math.sin(a),h,palm(h,2)*Math.cos(a));
    },true),skin);
    // Each digit tapers through the knuckle and distal joint and curls into
    // the palm. All sections including the end pads belong to one surface.
    function digit(name, stations) {
      const path=new THREE.CatmullRomCurve3(stations.map(([l,h,d])=>handPoint(l,h,d)));
      const radii=table(stations.map((p,i)=>[i/(stations.length-1),p[3]]));
      const dorsal=handPoint(0,0,1).sub(handPoint(0,0,0));
      function fingerPoint(t,a,isNail=false) {
        const p=path.getPoint(t), axis=path.getTangent(t).normalize();
        const across=vec(0,0,1).cross(axis).normalize(), other=axis.clone().cross(across);
        if(isNail) a+=Math.atan2(-dorsal.dot(other)/.87,dorsal.dot(across));
        const r=radii(t,1)+(isNail?.001:0);
        return p.addScaledVector(across,r*Math.cos(a)).addScaledVector(other,-.87*r*Math.sin(a));
      }
      add(name,surface(14,24,(u,v)=>fingerPoint(1-v,u*TAU),true),skin);
      add('nail-plate',surface(14,3,(u,v)=>{
        const a=u*TAU;
        return fingerPoint(.73+.091*v*Math.sin(a),.63*v*Math.cos(a),true);
      },true),nail);
    }
    const lengths=[.218,.256,.236,.183];
    for (let k=0;k<4;k++) {
      const l=(k-1.5)*.056, h=-.129-.027*Math.sin(Math.PI*k/3), len=lengths[k];
      const r=[.033,.034,.032,.027][k];
      digit('finger',[[l,h,.010,r],[l*1.06,h-len*.4,.011,r*.99],
        [l*1.11,h-len*.77,-.007,r*.83],[l*1.09-.011,h-len,-.038,r*.61],
        [l*1.09-.014,h-len-.010,-.045,.002]]);
    }
    digit('thumb',[[-.062,.073,.035,.052],[-.117,.024,.045,.048],
      [-.150,-.056,.030,.041],[-.171,-.131,.007,.034],[-.166,-.176,-.007,.024],
      [-.162,-.183,-.013,.002]]);
  }

  const chartScale = 334, chartTop = 7.121;
  function facePainting() {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 1320;
    const p = canvas.getContext('2d');
    p.scale(3,3);
    const shape = (d,fill) => { p.fillStyle=fill; p.fill(new Path2D(d)); };
    function line(d, color, width) {
      p.strokeStyle=color; p.lineWidth=width; p.lineCap='round'; p.lineJoin='round';
      p.stroke(new Path2D(d));
    }
    function ellipse(x,y,rx,ry,color,angle=0) {
      p.beginPath();p.ellipse(x,y,rx,ry,angle,0,TAU);p.fillStyle=color;p.fill();
    }
    function wash(x,y,rx,ry,color) {
      p.save();p.translate(x,y);p.scale(rx,ry);
      const g=p.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,color); g.addColorStop(1,'rgba(237,152,139,0)');
      ellipse(0,0,1,1,g);p.restore();
    }
    p.fillStyle='#ffe2d0'; p.fillRect(0,0,400,440);
    wash(117,286,46,24,'rgba(236,144,131,.15)');
    wash(283,286,46,24,'rgba(236,144,131,.15)');
    function eye(right) {
      p.save();
      if (right) { p.translate(400,1);p.scale(-1,1); }
      p.translate(0,250);p.scale(1,.87);p.translate(0,-250);
      // The inner corner is lower and lighter. The upper lid trims both
      // the iris and its reflection, exactly as in the frontal design.
      const lid='M 101 246 C 114 231 145 229 159 244 Q 166 251 168 258 '+
        'Q 163 263 156 268 C 139 280 114 273 104 261 Q 100 254 101 246 Z';
      const white=p.createLinearGradient(0,235,0,273);
      white.addColorStop(0,'#b8a7a8');white.addColorStop(.44,'#f7eae4');white.addColorStop(1,'#fff8ee');
      shape(lid,white);
      p.save();p.clip(new Path2D(lid));
      const iris=p.createLinearGradient(0,235,0,274);
      iris.addColorStop(0,'#30252b');iris.addColorStop(.30,'#483337');
      iris.addColorStop(.72,'#765447');iris.addColorStop(1,'#ad8065');
      ellipse(135.5,250.5,18.5,23.5,'#352a30');
      ellipse(135.5,250,16.8,22.2,iris);
      shape('M121 259 Q123 268 132 269 Q127 264 127 259Z','#98705c');
      shape('M140 267 Q148 266 150 258 L145 261Z','#b38a6c');
      ellipse(135.7,249,7.3,14.3,'#37282c');
      ellipse(right?131:141,244.5,3.0,4.0,'#fff6ea',-.28);
      ellipse(right?141:130,264,2.0,2.3,'#d4ac8b');
      ellipse(right?143:128,248.7,1.35,1.55,'#d6b5a6');
      p.globalCompositeOperation='destination-out';
      p.fillStyle='rgba(0,0,0,.50)';p.fillRect(92,220,82,62);
      p.restore();
      shape('M94 237 Q101 241 105 239 Q125 225 149 235 Q162 240 169 257 '+
        'Q158 245 151 243 C136 236 115 239 106 249 Q104 254 105 260 '+
        'Q99 256 97 250 L92 245 L99 247Z','#302326');
      shape('M104 243 Q100 236 98 233 Q104 238 113 238Z','#31252a');
      line('M109 264 Q113 270 121 272','#80564f',1.35);
      line('M144 273 Q150 273 155 270','#9f7165',1.05);
      line('M105 232 Q126 218 148 229 Q155 231 160 237','#b08073',1.4);
      shape('M101 214 Q120 200 148 207 Q160 209 170 216 Q159 213 147 212 '+
        'Q121 205 101 215Z','#4a3534');
      p.restore();
    }
    eye(false);eye(true);
    for(const x of [192.3,207.7])wash(x,307.5,1.75,.92,'rgba(139,91,79,.52)');
    wash(200,341.5,20,6.0,'rgba(199,123,107,.42)');
    shape('M182 340 Q191 339.1 197 339.7 Q200 340.1 204 339.7 Q211 339.2 218 340 '+
      'Q213 341.2 204 341.0 Q199 341.4 195 341 Q187 341 182 340Z','#956657');
    wash(200,345.1,9,1.4,'rgba(255,236,220,.64)');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
  const faceMat=skinMaterial(facePainting());
  // The anterior stations follow the original portrait. The deep posterior
  // stations are independent of the chin and mandibular angle.
  const head=table([
    [0,.026,.132,.047,5.970,6.059],[.032,.081,.213,-.038,5.932,6.104],
    [.065,.130,.264,-.101,5.945,6.142],[.116,.180,.289,-.188,5.981,6.186],
    [.19,.246,.305,-.290,6.052,6.220],[.28,.314,.322,-.374,6.156,6.269],
    [.38,.362,.326,-.438,6.272,6.344],[.49,.381,.331,-.485,6.381,6.419],
    [.62,.389,.347,-.511,6.505,6.530],[.76,.384,.350,-.508,6.648,6.668],
    [.89,.348,.322,-.467,6.776,6.790],[1.02,.263,.233,-.383,6.904,6.915],
    [1.12,.114,.064,-.212,6.995,7.000],[1.155,.010,-.058,-.083,7.027,7.027]
  ]);
  // Height, forward projection and half width of the nasal dorsum.
  const nasalProfile=table([
    [6.155,0,.057],[6.182,.001,.057],[6.197,.011,.056],[6.211,.034,.056],
    [6.224,.041,.053],[6.239,.034,.052],[6.261,.022,.053],[6.292,.011,.051],
    [6.325,.004,.054],[6.374,0,.055],[6.463,0,.060]
  ]);
  function skullPoint(u,v,detail=true) {
    const a=(u-.5)*TAU,c=Math.cos(a),h=v*1.155,forward=Math.max(0,c);
    const x=head(h,1)*Math.sin(a),f=head(h,2),b=head(h,3);
    let y=mix(head(h,4),head(h,5),.5*(1-c));
    const angle=bell(h,.19,.083)*bell(c,.17,.43);
    y-=.039*angle;
    let z=(f+b)/2+(f-b)/2*(c>0?c**.60:c);
    const lateral=Math.abs(x),eyeHeight=6.369+.11*(lateral-.192);
    const orbit=Math.hypot((lateral-.192)/.108,(y-eyeHeight)/.061);
    const cheek=.018*bell(lateral,.235,.098)*bell(y,6.28,.093)
      -.011*bell(lateral,.257,.081)*bell(y,6.152,.077);
    const section=1/(1+1.45*(x/nasalProfile(y,2))**2);
    const nose=nasalProfile(y,1)*section**2+.004*bell(lateral,.037,.017)*bell(y,6.206,.019)
      -.0025*bell(lateral,.023,.009)*bell(y,6.200,.009);
    const lips=bell(x,0,.076)*(.012*bell(y,6.114,.013)+.015*bell(y,6.085,.019)
      -.005*bell(y,6.101,.010));
    z+=forward**3*(cheek+(detail?1:.45)*nose+lips);
    if(detail && c>0 && orbit<1.78)z=mix(z,globeDepth(lateral,y)+.0018,1-smooth(.85,1.78,orbit));
    const upper=smooth(6.50,6.93,y),scalp=1-.25*upper;
    return vec(x*scalp-.066*upper,y-.017*upper,mix(-.137,z,scalp)-.043*upper);
  }
  function faceChart(geometry) {
    const p=geometry.attributes.position,uv=geometry.attributes.uv;
    for(let i=0;i<p.count;i++)uv.setXY(i,(200+p.getX(i)*chartScale)/400,
      1-(chartTop-p.getY(i))*chartScale/440);
    return geometry;
  }
  function globeDepth(x,y){
    const r=((x-.163)/.166)**2+((y-6.370)/.195)**2;
    const cap=((x-.193)/.063)**2+((y-6.370)/.068)**2;
    return .221+.090*Math.sqrt(Math.max(.15,1-r))-.105*(x-.19)+.003*Math.max(0,1-cap)**2;
  }
  const faceShell=surface(192,136,skullPoint,true);
  const position=faceShell.attributes.position,normal=faceShell.attributes.normal,uv=faceShell.attributes.uv;
  // Skin carries light across the orbital margin and the nose. Blend toward
  // the underlying cheek plane while preserving the modeled silhouette.
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),u=uv.getX(i),v=uv.getY(i);
    if(position.getZ(i)<.13)continue;
    const orbit=Math.hypot((Math.abs(x)-.192)/.129,(y-6.355)/.079);
    const weight=Math.max(.87*(1-smooth(.8,1.65,orbit)),.54*bell(x,0,.081)*bell(y,6.243,.099));
    if(weight<.004)continue;
    const du=skullPoint(u+.001,v,false).sub(skullPoint(u-.001,v,false));
    const dv=skullPoint(u,v+.001,false).sub(skullPoint(u,v-.001,false));
    const n=vec().fromBufferAttribute(normal,i).lerp(du.cross(dv).normalize(),weight).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  add('face',faceChart(faceShell),faceMat);
  // The painted lash and lid belong to the continuous facial surface. The
  // opening reveals a shallower, independently curved globe behind its edge.
  const ocular=material(`
    uniform sampler2D drawing;
    void main(){
      vec4 pigment=texture2D(drawing,vUv);
      if(pigment.a>=.75)discard;
      vec3 N=normalize(vNormal),H=normalize(keyLight()+sightLine());
      float sheen=.085*pow(max(dot(N,H),0.),80.);
      vec3 color=pigment.rgb*(.91+.08*max(dot(N,keyLight()),0.))+vec3(sheen);
      gl_FragColor=vec4(color,1.);
    }`,{drawing:faceMat.uniforms.drawing});
  for(const side of [-1,1])add('eye-globe',faceChart(surface(48,28,(u,v)=>{
    const x=mix(.077,.319,side>0?u:1-u),y=mix(6.296,6.446,v);
    return vec(side*x,y,globeDepth(x,y));
  })),ocular);
  // The helix shell is cantilevered behind the temple. Its concha faces
  // forward and out, so a portion of each ear reads in either view.
  for (const s of [-1,1]) {
    function earPoint(u,v) {
      const a=u*TAU, l=v*(.075+.012*Math.sin(a))*Math.cos(a);
      const h=v*.123*Math.sin(a)+.22*l;
      const relief=.022*(1-v)+.025*bell(v,.77,.19);
      return vec(s*(.371+.57*l+.82*relief+.13*h),6.316+h,-.090-.82*l+.57*relief);
    }
    add('ear',surface(40,14,earPoint),skin);
    const rim=(a,r,dz)=>{
      const p=earPoint(a/TAU,r);p.x+=s*.82*dz;p.z+=.57*dz;return p.toArray();
    };
    stroke('ear-concha',[[-1.8,.54],[-1.16,.46],[-.28,.42],[.86,.40],[1.73,.50],[2.50,.64]]
      .map(([a,r])=>rim(a,r,.003)),.009,earShadow);
    stroke('ear-crease',[[.88,.41],[1.39,.47],[1.88,.48],[2.39,.57]].map(([a,r])=>rim(a,r,.011)),.003,earInk);
  }

  // Each hair surface carries a shared longitudinal coordinate. The bands
  // curl around the head and break at the individual locks. A finer, darker
  // root follows the same part from crown through the ends of the back fall.
  function hairPaint(strand=false) {
    const m=material(`
      uniform float strand; varying vec3 fiberFlow;
      void main(){
        vec3 N=normalize(gl_FrontFacing?vNormal:-vNormal),V=sightLine();
        vec3 T=normalize(fiberFlow-N*dot(fiberFlow,N)+vec3(1.e-7));
        float a=atan(vLocal.x,vLocal.z+.090);
        float sweep=a+.10*sin(2.4*a+vLocal.y*.64);
        float stream=sweep*2.8+.27*sin(1.9*sweep);
        float fibres=.6*band(mix(stream*37.,vUv.x*31.,strand))+.25*band(stream*104.);
        float value=noise(vec2(stream*1.85,vLocal.y*.68));
        float lanes=4.1*sweep+.24*sin(8.*sweep)+.08*sin(14.7*sweep+.4*vLocal.y);
        float cleft=pow(.5+.5*cos(tau*lanes),16.)*(.32+.68*(1.-smoothstep(6.31,6.90,vLocal.y)));
        float edge=strand*pow(abs(2.*vUv.x-1.),5.);
        vec3 L=keyLight(),H=normalize(V+L);
        float nl=max(0.,dot(N,L)),facing=max(0.,dot(N,V)),th=dot(T,H);
        float sheen=exp(-30.*(th-.05)*(th-.05))+.18*exp(-105.*(th+.18)*(th+.18));
        vec3 color=vec3(.151,.138,.154)*(.80+.18*nl+.15*value+.050*fibres-.11*edge-.17*cleft);
        color+=vec3(.118,.108,.125)*sheen*(.48+.50*nl)*(.78+.22*value);
        float grain=strand*(.7*band(3.4*vUv.x+.12*sin(vUv.y*7.))+.3*band(7.9*vUv.x+.21*vUv.y));
        vec3 overhead=normalize(V+normalize(vec3(-.38,.88,.60)));
        float ht=dot(T,overhead)-.09;
        color+=vec3(.076,.068,.083)*exp(-64.*ht*ht)*(.46+.50*nl)*(.80+.20*grain);
        color+=vec3(.008,.007,.008)*grain;
        vec3 strip=normalize(V+edgeLight());
        float st=dot(T,strip)-.04;
        color+=vec3(.086,.079,.094)*exp(-32.*st*st)*max(dot(N,edgeLight()),0.)*(.67+.34*value-.45*cleft);
        color+=studioReflection(reflect(-V,N),.52)*(.028+.050*pow(1.-facing,2.));
        gl_FragColor=vec4(color,1.);
      }`,{strand:{value:strand?1:0}});
    m.userData.hairFiber=true;
    m.vertexShader=bindVertex.replace('varying vec2 vUv;','attribute vec3 hairFlow; varying vec3 fiberFlow; varying vec2 vUv;')
      .replace('vLocal=bindPoint;','vLocal=bindPoint; fiberFlow=mat3(modelMatrix)*hairFlow;');
    return m;
  }
  const hair=hairPaint(),strand=hairPaint(true),hairline=material(`void main(){
    gl_FragColor=vec4(.105,.096,.114,1.);
  }`);
  const domeY=6.430,domeH=.631;
  // Coronal sections through a swept part, parietal width and lower occiput.
  // Each station specifies width, temple depth and the front and back limits.
  const crown=table([
    [0,0,-.143,-.143,-.143],[.25,.125,-.135,-.011,-.281],
    [.54,.259,-.118,.122,-.418],[.82,.356,-.094,.241,-.521],
    [1.08,.417,-.067,.320,-.580],[1.34,.443,-.052,.368,-.599],
    [1.55,.439,-.046,.373,-.587],[1.77,.428,-.044,.369,-.571],
    [2.1,.404,-.058,.339,-.535]
  ]);
  const partX=p=>-.070*Math.max(0,Math.cos(p))**2;
  function dome(a,p,lift=0){
    const c=Math.cos(a),sn=Math.sin(a),w=crown(p,1),temple=crown(p,2);
    const depth=c>=0?(crown(p,3)-temple)*c**.80:(temple-crown(p,4))*c;
    return vec(partX(p)+(w+lift*Math.sin(p))*sn,domeY+(domeH+lift)*Math.cos(p),
      temple+depth+lift*Math.sin(p)*c);
  }
  const capBottom=a=>6.435+.245*smooth(-.20,.86,Math.cos(a));
  const polar=y=>Math.acos(clamp((y-domeY)/domeH,-1,1));
  const curtainStart=1.66, curtainArc=TAU-2*curtainStart;
  add('hair-crown',surface(64,36,(u,v)=>{
    const a=mix(-curtainStart,curtainStart,u);
    return dome(a,mix(polar(capBottom(a)),.001,v));
  }),hair);

  // The back uses the same head ring at its top. Below the ears the whole
  // curtain sweeps behind the shoulders and turns inward toward the ends.
  const curtain = table([
    [3.88,.529,-.575,-.708], [4.01,.552,-.526,-.656],
    [4.22,.579,-.479,-.603],[4.55,.595,-.430,-.552],[4.97,.585,-.399,-.527],
    [5.36,.557,-.365,-.548],[5.66,.518,-.266,-.551],
    [5.90,.478,-.187,-.558],[6.15,.445,-.108,-.568],[6.44,.439,-.048,-.585]
  ]);
  const cutEdge=table([
    [0,.042],[.028,.017],[.061,-.003],[.079,-.012],[.089,.014],[.130,.003],
    [.151,-.025],[.163,.013],[.209,.011],[.254,-.007],[.270,-.021],[.284,.019],
    [.323,.009],[.372,-.002],[.389,-.034],[.400,.015],[.438,.007],[.461,-.006],
    [.497,-.016],[.522,.020],[.553,.013],[.606,-.017],[.624,-.036],[.639,.019],
    [.676,.011],[.695,-.001],[.717,.011],[.751,-.010],[.777,-.022],[.794,.019],
    [.837,.008],[.878,-.006],[.898,-.026],[.909,.013],[.951,.007],[1,.040]
  ]);
  function backHair(u,v) {
    const a=curtainStart+u*curtainArc, s=Math.sin(a), c=Math.cos(a), crownY=capBottom(a);
    const tip=3.968+.112*Math.abs(s)**2+cutEdge(u,1);
    const y=mix(tip,crownY,v), w=curtain(y,1), edge=curtain(y,2), rear=curtain(y,3);
    const lane=u+.016*Math.sin(1.7*TAU*u+v*2.4)+.008*Math.sin(3.8*TAU*u-1.2*v);
    const groove=(.016*Math.cos(4.3*TAU*lane)+.007*Math.cos(7.8*TAU*lane-.59))*(1-smooth(.72,1,v));
    const tuck=.084*(1-smooth(0,.26,v))*(.62+.38*Math.abs(s));
    const p=vec((w+groove-tuck)*s,y,edge+(edge-rear+groove)*c);
    return p.lerp(dome(a,polar(y)),smooth(6.15,6.42,y));
  }
  // Continuous meridians share both vertices and normals across the occiput.
  // The front cap and the back fan meet at the two temple meridians.
  add('long-straight-hair',surface(112,76,(u,v)=>{
    const row=v*76;
    if(row<=40)return backHair(u,row/40);
    const a=curtainStart+u*curtainArc;
    return dome(a,mix(polar(capBottom(a)),.001,(row-40)/36));
  }),hair);
  // Overlapping tapered sections turn towards different points along the
  // blunt cut. They carry the same longitudinal grain all the way to the tip.
  const backLocks=[];
  const backSections=[
    [.055,.029,.055,.011],[.127,.037,.036,-.022],[.219,.041,.062,.018],
    [.311,.031,.031,-.019],[.402,.037,.048,.026],[.494,.029,.039,.014],
    [.587,.044,.057,-.023],[.683,.035,.043,.021],[.778,.043,.053,-.020],
    [.870,.035,.037,.016],[.953,.027,.058,-.013],
    [.174,.009,.090,.025],[.457,.011,.076,-.017],[.733,.008,.087,.023]
  ];
  for(const [i,[middle,halfWidth,length,bend]] of backSections.entries()){
    // Four principal sections start at the part and continue over the
    // occiput. The remaining wisps emerge at staggered heights below them.
    const fromCrown=[0,3,6,10].includes(i),anchor=fromCrown?.60:1;
    const lock=(u,v)=>{
      const q=2*u-1,t=Math.min(1,v/anchor),upper=fromCrown?Math.max(0,(v-anchor)/(1-anchor)):0;
      const root=fromCrown?1-smooth(.57,1,upper):1-smooth(.64,1,t);
      const taper=.001+.999*smooth(0,.31,t)*root;
      const flow=bend*Math.sin(1.16*Math.PI*t+i*.27)*(1-t);
      const gather=(.50-middle)*.15*(1-smooth(0,.28,t));
      const along=middle+flow+gather+q*halfWidth*taper*(fromCrown?1.35:1);
      const a=curtainStart+along*curtainArc,across=1-q*q;
      const lift=.002+root*(fromCrown?.013:.007)*across*(.52+.48*Math.sin(Math.PI*v));
      if(upper>0){
        const p=mix(polar(capBottom(a)),.071+.009*i,upper);
        const fan=(.19+.04*Math.sin(i))*smooth(0,.90,upper)+.055*Math.sin(Math.PI*upper)**2;
        return dome(a+fan,p,lift);
      }
      const rootV=fromCrown?1:.79+.18*(.5+.5*Math.sin(2.38*i));
      const p=backHair(along,t*rootV);
      p.x+=lift*Math.sin(a);p.z+=lift*Math.cos(a);
      const feather=length*(1-smooth(0,.36,t));
      p.y-=feather;p.z+=.53*feather*Math.cos(a);return p;
    };
    const m=add('back-hair-section',surface(10,fromCrown?55:30,lock),strand);
    backLocks.push({mesh:m,point:t=>lock(.5,anchor*(1-t)),middle});
  }
  for(const s of [-1,1]) {
    add('side-hair-return',surface(18,42,(u,v)=>{
      const p=backHair(s===1?0:1,v);
      const belowEar=bell(p.y,5.99,.22);
      const width=.006+(.083*smooth(5.50,5.84,p.y)+.116*belowEar)*(1-smooth(6.10,6.28,p.y));
      p.x-=s*.052*u*(.35+.65*belowEar)*(1-smooth(.84,1,v));
      p.z+=width*u;p.y-=.037*u*(1-v);return p;
    }),hair);
  }
  // The inner face returns into the nape. The small turn at the hem gives the
  // cut edge thickness without making it read as an extruded solid block.
  add('hair-lining',surface(96,28,(u,v)=>{
    const p=backHair(u,v), a=curtainStart+u*curtainArc;
    const gather=smooth(0,.065,v)*(1-smooth(.82,1,v));
    p.x-=(.001+.042*gather)*Math.sin(a);
    p.z+=(.001+.085*gather)*(-Math.cos(a))+.008*Math.sin(Math.PI*v);
    return p;
  }),hair);

  // Hairline landmarks in the same frontal chart as the eyes. The narrow
  // openings above the lids and the blunt central lock define the haircut.
  // Lift this drawing onto the forehead along scalp meridians, so the roots,
  // ends and part retain their depth when the head is seen in profile.
  const fringeEdge=table([
    [75,268],[96,247],[108,243],[117,212],[121,201],[125,239],[130,230],
    [141,194],[150,162],[154,208],[159,226],[166,242],[168,201],
    [176,226],[185,243],[187,229],[195,238],[207,245],[214,240],
    [219,216],[221,239],[227,223],[232,194],[234,239],[241,225],
    [249,161],[257,190],[265,213],[271,223],[276,238],[279,204],
    [286,222],[295,242],[304,251],[325,269]
  ]);
  const partLines=[75,105,125,149,167,186,215,233,249,276,296,325];
  const hairShadow=new Path2D();
  const fringeLocks=[];
  for(let i=0;i<partLines.length-1;i++){
    const left=partLines[i],right=partLines[i+1];
    function fringePoint(u,v){
      const t=1-v,px=mix(left,right,u),x=(px-200)/chartScale;
      const endP=polar(chartTop-(fringeEdge(px,1)-3.7)/chartScale);
      const endA=Math.asin(clamp((x-partX(endP))/crown(endP,1),-.999,.999));
      const p=mix(.046+.007*(i%3),endP,t);
      const a=endA+(.09+.12*endA)*Math.sin(Math.PI*t)+.12*endA*(1-t);
      const rib=Math.sin(Math.PI*u);
      const lift=(.003+.004*(i%3)+.008*rib)*smooth(.04,.42,t)+.005*rib*Math.sin(Math.PI*t);
      return dome(a,p,lift);
    }
    const cols=Math.max(12,Math.ceil((right-left)/1.0));
    const mesh=add(i===5?'centre-fringe':'fringe',surface(cols,52,fringePoint),strand);
    fringeLocks.push({mesh,point:t=>fringePoint(.52,.20*(1-t))});
    const tip=fringePoint(0,0);
    hairShadow.moveTo(200+tip.x*chartScale,120);
    for(let k=0;k<=cols;k++){
      const end=fringePoint(k/cols,0);
      hairShadow.lineTo(200+(end.x+.003)*chartScale,(chartTop-end.y+.004)*chartScale);
    }
    hairShadow.lineTo(right,120);hairShadow.closePath();
  }
  const drawing=faceMat.uniforms.drawing.value,pen=drawing.image.getContext('2d');
  pen.save();pen.globalCompositeOperation='multiply';
  pen.fillStyle='rgba(187,139,127,.20)';pen.fill(hairShadow);pen.restore();
  drawing.needsUpdate=true;

  // Hair sweeps backward over the temporal bone and meets the upper helix.
  // This little fan closes the wedge of scalp between bangs and the nape.
  for (const side of [-1,1]) {
    const temporal=(u,v)=>{
      const a=side*(.90+.98*u-.27*Math.sin(Math.PI*v));
      const low=6.333+.103*smooth(.14,.72,u)-.048*smooth(.70,1,u);
      const p=dome(a,mix(polar(low),.64+.13*u,v),mix(.006+.009*Math.sin(Math.PI*u),-.002,smooth(.70,1,v)));
      p.z-=.019*(1-v)**3;return p;
    };
    add('swept-hair-over-ear',surface(24,23,temporal),hair);
    for(const start of [.23,.48,.72]) {
      const path=Array.from({length:7},(_,i)=>{
        const t=i/6,p=temporal(start+.22*t,.82-.78*t);
        p.x+=side*.001;p.z+=.001;return p.toArray();
      });
      stroke('hair-part-lines',path,.0026,hairline);
    }
  }
  // Shorter temple pieces leave the bowl of the ear visible. The two longer
  // forelocks turn over the collar and then lie on the front of the jacket.
  const freeLocks=[];
  function tress(name, guide, widths, side) {
    const path=new THREE.CatmullRomCurve3(guide.map(([x,y,z])=>vec(side*x,y,z)));
    const width=table(widths.map((w,i)=>[i/(widths.length-1),w]));
    const mesh=add(name,surface(10,36,(u,v)=>{
      const t=1-v,p=path.getPoint(t),q=2*u-1;
      const tangent=path.getTangent(t);
      const facing=vec(side*.38,0,1).normalize();
      const across=vec().crossVectors(tangent,facing).normalize();
      const w=width(t,1)*(.018+.982*smooth(0,.12,t));
      p.addScaledVector(across,q*w).addScaledVector(facing,.013*(1-q*q)*Math.min(1,w/.04));
      if(p.y>6.43){
        const theta=polar(p.y);
        const a=Math.atan2((p.x-partX(theta))/Math.max(.01,crown(theta,1)),(p.z-crown(theta,2))/.46);
        const raised=.003+.006*(1-q*q);
        p.lerp(dome(a,theta,raised),smooth(6.43,6.70,p.y));
      }
      return p;
    }),strand);
    freeLocks.push({mesh,point:t=>path.getPoint(t)});
  }
  for (const s of [-1,1]) {
    const d=s>0?.019:0;
    tress('temple-lock',[[.108,7.004,.037],[.287,6.84,.222],[.355,6.60,.269],
      [.365,6.42,.260],[.360,6.18,.245],[.345,5.974,.211],[.321,5.76+d,.168]],
      [.040,.073,.072,.060,.045,.031,.001],s);
    tress('chest-length-lock',[[.265,6.90,.081],[.412,6.65,.155],[.429,6.32,.153],
      [.425,6.10,.177],[.425,5.980,.187],[.418,5.874,.192],
      [.405,5.774,.197],[.390,5.700+d,.204]],
      [.026,.048,.051,.038,.028,.020,.010,.0005],s);
    // A separate flyaway tracks the edge of the back fall in silhouette.
    tress('loose-side-strand',[[.377,6.80,-.124],[.462,6.46,-.142],[.485,6.02,-.210],
      [.533,5.65,-.321],[.605,5.11,-.392],[.635,4.65,-.406],[.584,4.19,-.445]],
      [.006,.009,.009,.008,.008,.006,.0007],s);
    tress('temple-wisp',[[.32,6.76,.235],[.388,6.50,.246],[.400,6.23,.227],
      [.397,5.98,.203],[.387,5.79,.204],[.365,5.62+d,.247]],
      [.004,.011,.010,.008,.005,.0006],s);
    tress('outer-fall-wisp',[[.39,6.57,-.29],[.477,6.22,-.27],[.518,5.90,-.27],
      [.572,5.52,-.33],[.620,5.08,-.40],[.646,4.68,-.45],[.630,4.33+d,-.50]],
      [.005,.011,.014,.014,.011,.007,.0007],s);
  }
  for (const [mat,batch] of strokes) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(batch.pos,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(batch.norm,3));
    g.setIndex(batch.idx);
    g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(batch.pos.length/3*2),2));
    add(batch.name,g,mat);
  }

  // A small set of pinned guide chains carries the mass. Render vertices only
  // interpolate their offsets once per displayed frame.
  const guides=[],nodes=[];
  function guide(sample,count,drag,stiffness,damping,inertia,travel,contact='') {
    const first=nodes.length;
    for(let j=0;j<=count;j++){
      const rest=sample(j/count),axis=vec(),parent=nodes[first+j-1];
      if(j)axis.subVectors(rest,parent.rest);
      const length=axis.length();
      if(j)axis.multiplyScalar(1/length);
      nodes.push({rest,p:rest.clone(),prev:rest.clone(),axis,length,
        radius:travel*(j/count)**.78,azimuth:Math.atan2(rest.x,rest.z)});
    }
    const g={first,count,drag,stiffness,damping,inertia,contact};
    guides.push(g);return g;
  }
  const backGuides=Array.from({length:13},(_,i)=>
    guide(t=>backHair(i/12,1-t),5,1.12,34,4.7,.80,.41,'back'));
  const hemGuides=Array.from({length:17},(_,i)=>
    guide(t=>coatPoint(i/16,mix(.34,0,t)),3,.70,85,5.3,.45,.13,'hem'));
  const armGuides=[-1,1].map(s=>guide(t=>{
    const h=mix(5.63,3.39,t),y=h;
    return vec(s*arm(y,1),h,arm(y,2));
  },3,.16,53,6.8,.55,.16,'arm'));
  const tailGuides=[-1,1].map(s=>guide(t=>{
    const x=s*mix(.031,.132,t),y=mix(5.63,5.365,t);
    return vec(x,y,front(x,y)+.056);
  },3,1.85,77,4.9,.75,.090,'bow'));
  const loopGuides=[-1,1].map(s=>guide(t=>{
    const x=s*(.031+.197*t),y=5.64+.020*t;
    return vec(x,y,front(x,y)+.055);
  },2,1.05,110,5.6,.55,.061,'bow'));
  const freeGuides=new Map();
  for(const {mesh,point} of fringeLocks)
    freeGuides.set(mesh,guide(point,2,.11,165,11,.09,.010));
  for(const {mesh,point} of freeLocks){
    let first=0;while(first<.8 && point(first).y>6.40)first+=.02;
    freeGuides.set(mesh,guide(t=>point(mix(first,1,t)),4,.88,56,4.9,.60,.23,'lock'));
  }
  for(const {mesh,point,middle} of backLocks)
    freeGuides.set(mesh,guide(point,5,1.14+.13*Math.cos(middle*24),34,4.7,.81,.41,'back'));
  const spine=guide(t=>vec(0,4.06+1.62*t,.057*t),1,.125,148,10,.48,.055);
  const armNames=new Set(['blazer-sleeve','sleeve-button','shirt-cuff','cuff-facing',
    'hand-palm','finger','thumb','nail-plate']);
  const backNames=new Set(['long-straight-hair','hair-lining','side-hair-return']);
  const ribbonNames=new Set(['silk-bow-loop','ribbon-return','ribbon-tail']);

  function bindGeometry(mesh) {
    const geo=mesh.geometry,p=geo.attributes.position,uv=geo.attributes.uv,name=mesh.name;
    const armPiece=armNames.has(name),back=backNames.has(name),free=freeGuides.get(mesh);
    const ids=new Uint16Array(p.count*4),weights=new Float32Array(ids.length),spineWeight=new Float32Array(p.count);
    let deforms=false;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i),side=Number(x>=0);
      spineWeight[i]=armPiece||back||free?1:smooth(4.04,5.49,y);
      let g,h,blend=0,t;
      if(free)g=free;
      else if(armPiece){
        g=armGuides[side];
        if(name==='hand-palm'||name==='finger'||name==='thumb'||name==='nail-plate')t=g.count;
      }
      else if(ribbonNames.has(name)){
        g=name==='ribbon-tail'?tailGuides[side]:loopGuides[side];
        if(name!=='ribbon-tail')t=clamp((Math.abs(x)-.031)/.197,0,1)*g.count;
      }else if(back||y<4.32){
        let u;
        if(back)u=name==='side-hair-return'?(side?0:1):uv.getX(i);
        else{
          const mid=(jacket(y,2)+jacket(y,3))/2;
          const a=Math.atan2(x/jacket(y,1),(z-mid)/(jacket(y,2)-mid));
          u=(a<0?a+TAU:a)/TAU;
        }
        const ring=back?backGuides:hemGuides,sector=clamp(u,0,1)*(ring.length-1);
        const k=Math.min(ring.length-2,Math.floor(sector));
        g=ring[k];h=ring[k+1];blend=sector-k;
      }
      if(!g)continue;
      deforms=true;
      const bind=(guide,slot,w)=>{
        let q=t;
        if(q===undefined){
          let j=0;
          while(j<guide.count-1 && y<nodes[guide.first+j+1].rest.y)j++;
          const y0=nodes[guide.first+j].rest.y,y1=nodes[guide.first+j+1].rest.y;
          q=j+clamp((y0-y)/(y0-y1),0,1);
        }
        const k=Math.min(guide.count-1,Math.floor(q)),v=q-k;
        ids[4*i+slot]=guide.first+k;ids[4*i+slot+1]=guide.first+k+1;
        weights[4*i+slot]=w*(1-v);weights[4*i+slot+1]=w*v;
      };
      bind(g,0,1-blend);
      if(h)bind(h,2,blend);
    }
    p.setUsage(THREE.DynamicDrawUsage);
    geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return {geo,ids,weights,spineWeight,deforms,restNormal:geo.attributes.normal.array.slice(),
      rigid:spineWeight.every(w=>w===1)&&(!deforms||['hand-palm','finger','thumb','nail-plate'].includes(name))};
  }
  const bindings=meshes.map(bindGeometry),offset=new Float32Array(nodes.length*3);
  const inverse=new THREE.Quaternion(),axisUp=vec(),wind=vec(),delta=vec(),air=vec();
  const turnMatrix=new THREE.Matrix4(),spinCenter=vec(0,hipLandmark,dressCenterZ);
  const posture=new THREE.Euler(),postureMatrix=new THREE.Matrix4();
  let twist=0,twistSpeed=0,awake=0,dirty=false;

  function collideGuide(node,contact) {
    const {p,rest}=node;
    if((contact==='lock'||contact==='back') && p.y>=3.39 && p.y<=5.64){
      const dx=(Math.abs(p.x)-arm(p.y,1))/arm(p.y,3);
      if(Math.abs(dx)<1){
        const dz=arm(p.y,4)*Math.sqrt(1-dx*dx),center=arm(p.y,2);
        if(rest.z<center)p.z=Math.min(p.z,Math.max(rest.z,center-dz-.010));
        else p.z=Math.max(p.z,Math.min(rest.z,center+dz+.010));
      }
    }
    if(contact==='hem'){
      const radius=Math.hypot(rest.x,rest.z),nx=rest.x/radius,nz=rest.z/radius;
      const inside=(rest.x-p.x)*nx+(rest.z-p.z)*nz-.006;
      if(inside>0){p.x+=nx*inside;p.z+=nz*inside;}
    }else if(contact==='arm'){
      const side=Math.sign(rest.x);p.x=side*Math.max(side*p.x,Math.abs(rest.x)-.074);
    }else if(p.y>=3.55 && p.y<5.79 && Math.abs(p.x)<jacket(p.y,1)){
      const side=p.x/jacket(p.y,1),c=Math.sqrt(Math.max(0,1-side*side));
      const f=jacket(p.y,2),b=jacket(p.y,3);
      if(contact==='back'||(contact==='lock'&&rest.z<0)){
        const ease=.185*(1-smooth(3.91,4.18,p.y))*c*(2*side*c)**2;
        const shell=(f+b-(f-b)*c)/2-ease;
        // The base pattern already follows the shoulders. Preserve its fitted
        // ease on the inside layers when contact projects the guide outward.
        p.z=Math.min(p.z,Math.max(rest.z,shell-.024));
      }else if(contact==='lock'||contact==='bow'){
        p.z=Math.max(p.z,Math.min(rest.z,front(p.x,p.y)+.018));
      }
    }
  }
  function step(dt,windTime,windStrength,turn=0){
    if(!(dt>0))return;
    const powered=windStrength>0 && windTime%2<1.24;
    if(powered||turn)awake=4;
    if(!awake)return;
    inverse.copy(body.quaternion).invert();
    axisUp.set(0,1,0).applyQuaternion(inverse);
    const direction=gustHeading(Math.floor(windTime/2))-standYaw;
    wind.set(Math.cos(direction),0,Math.sin(direction)).applyQuaternion(inverse);
    // Re-express both position samples as the wearer turns beneath them.
    for(const g of guides){
      const damping=Math.exp(-g.damping*dt);
      if(turn)turnMatrix.makeRotationAxis(axisUp,turn*g.inertia);
      for(let j=1;j<=g.count;j++){
        const n=nodes[g.first+j],parent=nodes[g.first+j-1],{p,prev,rest}=n;
        if(turn){
          p.sub(spinCenter).applyMatrix4(turnMatrix).add(spinCenter);
          prev.sub(spinCenter).applyMatrix4(turnMatrix).add(spinCenter);
        }
        const along=wind.x*rest.x+wind.z*rest.z,radial=Math.hypot(rest.x,rest.z);
        const speed=powered?gustSpeed(windTime,windStrength,.09*(along+1.25),
          .81-.19*along/Math.max(.01,radial),n.azimuth):0;
        delta.subVectors(p,prev);
        air.copy(wind).multiplyScalar(speed).addScaledVector(delta,-1/dt);
        const drag=g.drag*air.length();
        air.multiplyScalar(drag/(1+dt*drag));
        // At rest the shape of a cut panel or combed lock balances transverse
        // gravity through bending. Its remaining load acts along the bind link.
        air.addScaledVector(n.axis,-9.80665/.20*axisUp.dot(n.axis));
        prev.copy(p);
        p.addScaledVector(delta,damping).addScaledVector(air,dt*dt);
        p.addScaledVector(delta.subVectors(rest,prev),g.stiffness*dt*dt);
        delta.subVectors(p,parent.p).setLength(n.length);
        p.copy(parent.p).add(delta);
        delta.subVectors(p,rest).clampLength(0,n.radius);
        p.copy(rest).add(delta);
        if(g.contact)collideGuide(n,g.contact);
      }
    }
    twist+=turn*.53;
    twistSpeed+=(-69*twist-8*twistSpeed)*dt;
    twist=clamp(twist+twistSpeed*dt,-.122,.122);
    awake=Math.max(0,awake-dt);dirty=true;
    if(!awake)resetMotion();
  }

  function updateNormals(geometry){
    const p=geometry.attributes.position.array,n=geometry.attributes.normal.array,idx=geometry.index.array;
    n.fill(0);
    for(let f=0;f<idx.length;f+=3){
      const a=3*idx[f],b=3*idx[f+1],c=3*idx[f+2];
      const bx=p[b]-p[a],by=p[b+1]-p[a+1],bz=p[b+2]-p[a+2];
      const cx=p[c]-p[a],cy=p[c+1]-p[a+1],cz=p[c+2]-p[a+2];
      const x=by*cz-bz*cy,y=bz*cx-bx*cz,z=bx*cy-by*cx;
      n[a]+=x;n[a+1]+=y;n[a+2]+=z;n[b]+=x;n[b+1]+=y;n[b+2]+=z;n[c]+=x;n[c+1]+=y;n[c+2]+=z;
    }
    for(let i=0;i<n.length;i+=3){
      const x=n[i],y=n[i+1],z=n[i+2],inv=1/(Math.sqrt(x*x+y*y+z*z)||1);
      n[i]=x*inv;n[i+1]=y*inv;n[i+2]=z*inv;
    }
    if(geometry.userData.seam)closeNormalSeam(geometry,...geometry.userData.seam);
  }
  function flush(){
    if(!dirty)return;
    for(let i=0;i<nodes.length;i++)
      delta.subVectors(nodes[i].p,nodes[i].rest).toArray(offset,3*i);
    const chest=nodes[spine.first+1];
    posture.set((chest.p.z-chest.rest.z)/1.62,twist,-(chest.p.x-chest.rest.x)/1.62);
    const m=postureMatrix.makeRotationFromEuler(posture).elements;
    for(const binding of bindings){
      const {geo,ids,weights,spineWeight,deforms,restNormal,rigid}=binding;
      let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
      const pos=geo.attributes.position.array,rest=geo.attributes.bindPoint.array,norm=geo.attributes.normal.array;
      for(let i=0,k=0;i<spineWeight.length;i++,k+=3){
        let x=rest[k],y=rest[k+1]-4.06,z=rest[k+2];
        if(deforms){
          for(let j=4*i;j<4*i+4;j++){
            const at=ids[j]*3,w=weights[j];
            x+=offset[at]*w;y+=offset[at+1]*w;z+=offset[at+2]*w;
          }
        }
        const w=spineWeight[i],fixed=1-w;
        pos[k]=fixed*x+w*(m[0]*x+m[4]*y+m[8]*z);
        pos[k+1]=4.06+fixed*y+w*(m[1]*x+m[5]*y+m[9]*z);
        pos[k+2]=fixed*z+w*(m[2]*x+m[6]*y+m[10]*z);
        minX=Math.min(minX,pos[k]);minY=Math.min(minY,pos[k+1]);minZ=Math.min(minZ,pos[k+2]);
        maxX=Math.max(maxX,pos[k]);maxY=Math.max(maxY,pos[k+1]);maxZ=Math.max(maxZ,pos[k+2]);
        if(rigid){
          const a=restNormal[k],b=restNormal[k+1],c=restNormal[k+2];
          norm[k]=m[0]*a+m[4]*b+m[8]*c;
          norm[k+1]=m[1]*a+m[5]*b+m[9]*c;
          norm[k+2]=m[2]*a+m[6]*b+m[10]*c;
        }
      }
      if(!rigid)updateNormals(geo);
      geo.attributes.position.needsUpdate=true;geo.attributes.normal.needsUpdate=true;
      geo.boundingBox.min.set(minX,minY,minZ);geo.boundingBox.max.set(maxX,maxY,maxZ);
      geo.boundingBox.getBoundingSphere(geo.boundingSphere);
    }
    dirty=false;
  }
  function resetMotion(){
    for(const n of nodes){n.p.copy(n.rest);n.prev.copy(n.rest);}
    twist=twistSpeed=awake=0;dirty=true;
    flush();
  }

  function syncOutfit() {
    const base=wardrobe.skirts[fabric.skirt].rgb ||
      [[42,44,48],[96,114,133],[108,53,62],[218,216,212]][fabric.skirt];
    const rgb=dyes[fabric.shade][1] || base;
    coat.color.setRGB(...rgb.map(c=>c/255),THREE.SRGBColorSpace);
    lapel.color.copy(coat.color).multiplyScalar(1.20);
    pocket.color.copy(coat.color).multiplyScalar(1.06);
    coatInk.color.copy(coat.color).multiplyScalar(.46);
  }
  return {group,meshes,syncOutfit,step,flush,resetMotion,top:7.10,bottom:-1.49};
})();
