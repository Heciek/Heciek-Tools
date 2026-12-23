// Ruchome tła motywów z grafik. Obraz liczy karta graficzna na małym płótnie, które przeglądarka rozciąga na całe okno:
// tło jest rozmyte, więc różnicy nie widać, a pracy jest kilkanaście razy mniej. Ziarno to osobna, nieruchoma warstwa.
const KLATKI = 20;
const SKALA = 5; // ile pikseli okna przypada na jeden piksel płótna

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// r: rodzaj (0 łuna, 1 jedwab, 2 plamy), s: długość pętli w sekundach, k: kolory z grafiki od tła do najjaśniejszego, z: przesunięcie wzoru, p: przy łunie ile gaśnie w ciemniejszych miejscach, przy jedwabiu jak mocno świecą fałdy.
export const TLA = {
  jad: { r: 1, s: 30, k: ['#ebfbf6', '#bcf4e4', '#6ddebe', '#0f846e', '#043d37'], z: 5.2, p: 0.95 },
  sol: { r: 0, s: 10, k: ['#070604', '#211304', '#744205', '#d68310', '#e2b045'], z: 3.4, p: .22 },
  cob: { r: 1, s: 30, k: ['#010825', '#010e3a', '#042587', '#1248d9', '#73a5fb'], z: 1.7, p: 1.05 },
  ros: { r: 0, s: 10, k: ['#070507', '#220814', '#82103f', '#d0205f', '#ee679a'], z: .6, p: 0.25 },
  was: { r: 2, s: 12, k: ['#fbf6ee', '#d1c1bb', '#655452', '#0f0b0b', '#c8290f'], z: 0, p: 0 },
  aur: { r: 0, s: 10, k: ['#050807', '#062820', '#0b8568', '#12a783', '#62dbb2'], z: 2.2, p: 0.3 },
  orc: { r: 1, s: 30, k: ['#05020c', '#0e0318', '#210935', '#511676', '#a838cc'], z: 8.3, p: 0.85 },
  vio: { r: 0, s: 10, k: ['#050509', '#110724', '#451b8f', '#6c2be0', '#a480ef'], z: 4.7, p: 0.25 },
  emb: { r: 0, s: 10, k: ['#060606', '#410e05', '#8c220a', '#be370f', '#e06833'], z: 5.6, p: 0.2 },
};

const WIERZCHOLKI = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
// f to faza pętli od 0 do 2π. Wchodzi tylko przez sinusy z całkowitą krotnością, więc koniec pętli zawsze pasuje do początku.
const PIKSELE = `precision highp float;
uniform vec2 w;uniform float f,z,p;uniform int r;uniform vec3 k[5];
vec3 rampa(float t){t=clamp(t,0.,1.)*4.;vec3 c=mix(k[0],k[1],min(t,1.));c=mix(c,k[2],clamp(t-1.,0.,1.));c=mix(c,k[3],clamp(t-2.,0.,1.));return mix(c,k[4],smoothstep(0.,1.,t-3.));}
void main(){
  vec2 u=gl_FragCoord.xy/w;float y=1.-u.y,sz=w.x/w.y;vec3 c;
  if(r==0){
    float g=y+.07*sin(u.x*3.1+z+sin(f)*.9)+.035*sin(u.x*5.3-z*2.+f)+.015*sin(f+z);
    float t=smoothstep(.3,.86,g);t=pow(t,1.35)*(1.-p*(.5+.5*sin(u.x*2.6+z*1.7+.7*sin(f+1.))));
    c=mix(rampa(t),k[0],smoothstep(.86,1.06,g));
  }else if(r==1){
    vec2 q=vec2(u.x*sz,y)*1.7+z;
    for(int i=1;i<6;i++){float n=float(i);q+=vec2(.6/n*sin(n*1.3*q.y+z+.55*sin(f+n*1.7)),.52/n*cos(n*1.45*q.x+z*1.3-.55*cos(f+n)));}
    float a=.5+.5*sin(q.x*1.7+q.y*1.1),b=.5+.5*sin(q.x*2.1-q.y*2.6+z);
    float faldy=a*a*.7+pow(1.-abs(2.*b-1.),3.)*a*.55+.12*b;
    c=rampa(faldy*p);
    c=mix(k[0],c,smoothstep(.02,.22,y)*(1.-.7*smoothstep(.86,1.05,y)));
  }else{
    vec2 q=vec2((u.x-.5)*sz,y);
    float cz=exp(-pow(length((q-vec2(-.42+.12*sin(f),.5+.05*cos(f)))*vec2(1.1,2.3)),2.6));
    float cw=exp(-pow(length((q-vec2(.72+.08*cos(f),.46+.08*sin(f)))*vec2(1.45,1.9)),2.4));
    float m=clamp(cz+cw,0.,1.);
    c=mix(mix(k[0],k[1],smoothstep(0.,.3,m)),k[4],smoothstep(.12,.85,cw));
    c=mix(c,k[2],smoothstep(.1,.45,cz)*.9);c=mix(c,k[3],smoothstep(.25,.8,cz));
    c=mix(k[0],c,smoothstep(.05,.34,y)*(1.-smoothstep(.72,1.,y)));
  }
  gl_FragColor=vec4(c,1.);
}`;

export const tlo = {
  tlRef(c) {
    const Q = this.tl;
    if (!c) { if (Q) { Q.ro.disconnect(); const x = Q.g && Q.g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } this.tl = null; return; }
    // Bez karty graficznej zostaje nieruchomy obraz ze stylu.
    const q = this.tl = { c, g: c.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }), t: 0, T: 0, rys: '' };
    q.ro = new ResizeObserver(() => { q.w = 0; if (this.tl === q) this.tlDraw(performance.now(), true); });
    q.ro.observe(c);
    if (!q.g) return;
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); q.stop = true; });
    c.addEventListener('webglcontextrestored', () => { q.stop = false; q.rys = ''; this.tlStart(q); this.budz(true); });
    this.tlStart(q);
  },
  tlStart(q) {
    const g = q.g, P = g.createProgram();
    for (const [typ, kod] of [[g.VERTEX_SHADER, WIERZCHOLKI], [g.FRAGMENT_SHADER, PIKSELE]]) { const s = g.createShader(typ); g.shaderSource(s, kod); g.compileShader(s); g.attachShader(P, s); }
    g.linkProgram(P);
    if (!g.getProgramParameter(P, g.LINK_STATUS)) { console.error(g.getProgramInfoLog(P)); q.g = null; return; }
    g.useProgram(P);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.bindAttribLocation(P, 0, 'a'); g.vertexAttribPointer(g.getAttribLocation(P, 'a'), 2, g.FLOAT, false, 0, 0);
    q.u = Object.fromEntries(['w', 'f', 'z', 'p', 'r', 'k'].map((n) => [n, g.getUniformLocation(P, n)]));
  },
  tlFps() { const q = this.tl; return q && q.g && !q.stop && this.tryb === 2 && !this.state.wel && !this.spokoj() ? KLATKI : 0; },
  // Pętla bywa szybsza, niż trzeba tłu. Gdy nic się nie rusza, wystarcza jeden rysunek na motyw i rozmiar okna.
  tlDraw(now, stoi) {
    const q = this.tl, k = this.thk(), M = TLA[k];
    if (!q || !q.g || q.stop || !M) return;
    if (q.rys === k && q.w && (stoi || now - q.T < 800 / KLATKI)) return;
    const g = q.g;
    if (!q.w) {
      q.w = Math.max(1, Math.round(q.c.clientWidth / SKALA)); q.h = Math.max(1, Math.round(q.c.clientHeight / SKALA));
      q.c.width = q.w; q.c.height = q.h; g.viewport(0, 0, q.w, q.h); g.uniform2f(q.u.w, q.w, q.h);
    }
    if (q.rys !== k) { q.rys = k; q.t = 0; g.uniform1i(q.u.r, M.r); g.uniform1f(q.u.z, M.z); g.uniform1f(q.u.p, M.p); g.uniform3fv(q.u.k, M.k.flatMap(rgb)); } else if (!stoi) q.t += Math.min(.1, (now - q.T) / 1000);
    q.T = now;
    g.uniform1f(q.u.f, (q.t % M.s) / M.s * Math.PI * 2);
    g.drawArrays(g.TRIANGLES, 0, 3);
  },
};
