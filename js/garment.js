// TUFU çizim motoru: peluş kürk + LED + (oyunda) model
(function(){
const T = window.TUFU = window.TUFU || {};

T.LED_COLORS = { pembe:"#ff7ad1", buz:"#7fd6ff", altin:"#ffd36e", lila:"#b79bff", gokkusagi:"url(#rainbow)" };

// Global SVG tanımları (filtreler / gradyanlar) bir kere eklenir
document.addEventListener("DOMContentLoaded", () => {
  document.body.insertAdjacentHTML("afterbegin", `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <filter id="fur" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="7" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.1 .09" numOctaves="2" seed="3" result="h"/>
      <feColorMatrix in="h" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 .72" result="s"/>
      <feComposite in="s" in2="d" operator="in" result="ss"/>
      <feMerge><feMergeNode in="d"/><feMergeNode in="ss"/></feMerge>
    </filter>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter>
    <linearGradient id="rainbow" gradientUnits="userSpaceOnUse" x1="60" y1="40" x2="240" y2="340">
      <stop offset="0" stop-color="#ff7ad1"/><stop offset=".33" stop-color="#7fd6ff"/><stop offset=".66" stop-color="#ffd36e"/><stop offset="1" stop-color="#b79bff"/>
    </linearGradient>
    <radialGradient id="shade" cx=".5" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>
  </defs></svg>`);
});

const HOOD   = "M106 130C94 90 112 36 150 34C188 36 206 90 194 130C180 118 120 118 106 130Z";
const LINING = "M122 118C118 86 130 57 150 56C170 57 182 86 178 118C166 111 134 111 122 118Z";
const HOOD_DN= "M98 138C94 104 120 84 150 84C180 84 206 104 202 138C188 126 112 126 98 138Z";
const LIN_DN = "M118 128C120 106 134 97 150 97C166 97 180 106 182 128C170 121 130 121 118 128Z";
const LONG   = "M150 118C126 118 106 122 92 132C98 156 106 176 108 198L96 332Q150 344 204 332L192 198C194 176 202 156 208 132C194 122 174 118 150 118Z";
const CROP   = "M150 118C126 118 106 122 92 132C98 156 106 176 108 198L104 242Q150 252 196 242L192 198C194 176 202 156 208 132C194 122 174 118 150 118Z";
const COLLAR = "M110 130C112 104 130 92 150 92C170 92 188 104 190 130C174 144 126 144 110 130Z";
const SLEEVES = ["M94 131C80 136 74 152 72 178L64 300Q78 307 93 302L106 200C106 172 100 150 94 131Z",
                 "M206 131C220 136 226 152 228 178L236 300Q222 307 207 302L194 200C194 172 200 150 206 131Z"];
const HOOD_UP_LED = "M122 118C118 86 130 57 150 56C170 57 182 86 178 118";
const HOOD_DN_LED = "M104 130C102 106 124 90 150 90C176 90 198 106 196 130";

const SHAPES = {
  yelek: { hood:true, body:LONG, hem:336, leds:["M145 124V335","M155 124V335","M99 326Q150 338 201 326"] },
  ceket: { hood:true, body:LONG, sleeves:true, hem:336,
    leds:["M145 124V335","M155 124V335","M99 326Q150 338 201 326","M66 294Q79 300 92 297","M234 294Q221 300 208 297"] },
  crop:  { collar:true, body:CROP, hem:246,
    leds:["M116 132C130 142 170 142 184 132","M145 138V245","M155 138V245","M106 238Q150 248 194 238"] },
};

function furPaths(s, color, up){
  if (!s.hood) return "";
  return `<path d="${up?HOOD:HOOD_DN}" fill="${color}" filter="url(#fur)"/><path d="${up?HOOD:HOOD_DN}" fill="url(#shade)"/><path d="${up?LINING:LIN_DN}" fill="${color}" style="filter:brightness(.7)"/>`;
}
function furFront(s, color){
  let o = "";
  if (s.sleeves) SLEEVES.forEach(d => o += `<path d="${d}" fill="${color}" filter="url(#fur)"/><path d="${d}" fill="url(#shade)"/>`);
  o += `<path d="${s.body}" fill="${color}" filter="url(#fur)"/><path d="${s.body}" fill="url(#shade)"/>`;
  if (s.collar) o += `<path d="${COLLAR}" fill="${color}" filter="url(#fur)"/><path d="${COLLAR}" fill="url(#shade)"/>`;
  o += `<path d="M150 ${s.collar?138:122}V${s.hem-6}" stroke="rgba(0,0,0,.22)" stroke-width="2.5" stroke-dasharray="2 4"/>`;
  return o;
}
function ledLayer(s, led, up, noHood){
  const c = T.LED_COLORS[led] || led;
  const all = s.hood && !noHood ? [up ? HOOD_UP_LED : HOOD_DN_LED, ...s.leds] : s.leds;
  const d = all.map(p => `<path d="${p}"/>`).join("");
  return `<g class="halo" stroke="${c}" filter="url(#glow)">${d}</g><g class="dots" stroke="${c}">${d}</g>`;
}

// Model (oyun): moda illüstrasyonu manken
function modelBack(m){ return `
  <path d="M150 28C116 28 104 54 106 80C100 112 92 150 96 192C98 216 108 236 124 244C116 222 118 196 122 176C120 160 124 150 128 140L172 140C176 150 180 160 178 176C182 196 184 222 176 244C192 236 202 216 204 192C208 150 200 112 194 80C196 54 184 28 150 28Z" fill="${m.hair}"/>
  <path d="M106 90C100 130 98 170 106 214M194 90C200 130 202 170 194 214" stroke="rgba(0,0,0,.25)" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M112 120C108 150 104 180 110 210M188 120C192 150 196 180 190 210" stroke="rgba(255,255,255,.12)" stroke-width="3" fill="none" stroke-linecap="round"/>`; }
function modelBody(m){ const k = m.skin; return `
  <!-- bacaklar / pantolon -->
  <path d="M112 294C108 360 112 440 118 520L142 520C143 450 146 380 150 322C154 380 157 450 158 520L182 520C188 440 192 360 188 294Z" fill="#141317"/>
  <path d="M124 330C122 400 126 460 130 515M176 330C178 400 174 460 170 515" stroke="rgba(255,255,255,.07)" stroke-width="4" fill="none"/>
  <!-- botlar -->
  <path d="M117 500L143 500L144 552C144 562 136 566 120 568C110 569 106 564 112 556Z" fill="#0b0a0d"/>
  <path d="M183 500L157 500L156 552C156 562 164 566 180 568C190 569 194 564 188 556Z" fill="#0b0a0d"/>
  <path d="M138 552L141 576L144 576L144 552ZM162 552L159 576L156 576L156 552Z" fill="#0b0a0d"/>
  <path d="M121 506C120 524 122 540 124 552M179 506C180 524 178 540 176 552" stroke="rgba(255,255,255,.14)" stroke-width="2" fill="none"/>
  <!-- kollar -->
  <path d="M101 134C90 152 86 180 84 214C82 250 78 280 76 300L91 302C95 276 99 246 102 214C105 186 110 160 113 146Z" fill="#1d1c22"/>
  <path d="M199 134C210 152 214 180 216 214C218 250 222 280 224 300L209 302C205 276 201 246 198 214C195 186 190 160 187 146Z" fill="#1d1c22"/>
  <path d="M76 299C71 310 72 324 79 332C84 330 88 322 89 314L91 301Z" fill="${k}"/>
  <path d="M224 299C229 310 228 324 221 332C216 330 212 322 211 314L209 301Z" fill="${k}"/>
  <!-- gövde (siyah balıkçı yaka) -->
  <path d="M150 116C126 116 106 122 98 134C100 170 108 200 112 236C110 258 108 278 110 300L190 300C192 278 190 258 188 236C192 200 200 170 202 134C194 122 174 116 150 116Z" fill="#1d1c22"/>
  <!-- boyun -->
  <path d="M141 90C141 102 140 110 137 118L163 118C160 110 159 102 159 90Z" fill="${k}"/>
  <path d="M141 96C146 102 154 102 159 96" stroke="rgba(0,0,0,.18)" stroke-width="5" fill="none"/>
  <path d="M136 108Q150 116 164 108L166 122Q150 128 134 122Z" fill="#1d1c22"/>
  <!-- yüz -->
  <path d="M150 38C167 38 176 52 176 69C176 87 165 100 150 102C135 100 124 87 124 69C124 52 133 38 150 38Z" fill="${k}"/>
  <path d="M150 38C167 38 176 52 176 69C176 87 165 100 150 102C160 96 168 84 168 69C168 54 162 42 150 38Z" fill="rgba(0,0,0,.08)"/>
  <path d="M134 63Q140 59 146 62M154 62Q160 59 166 63" stroke="#3a2620" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M134.5 71.5Q140 67 146 71Q140 74.5 134.5 71.5Z" fill="#fbf7f3"/><path d="M154 71Q160 67 165.5 71.5Q160 74.5 154 71Z" fill="#fbf7f3"/>
  <circle cx="140.4" cy="71" r="2.3" fill="#3b2418"/><circle cx="159.6" cy="71" r="2.3" fill="#3b2418"/>
  <circle cx="141.1" cy="70.3" r=".7" fill="#fff"/><circle cx="160.3" cy="70.3" r=".7" fill="#fff"/>
  <path d="M133.5 71.5Q140 66 146.5 70.6L147.5 69.6M153.5 70.6Q160 66 166.5 71.5L169 69.4" stroke="#140c0a" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M135 70l-1.5-2M137.5 68.6l-.8-2M164 70l1.6-2M161.6 68.6l.8-2" stroke="#140c0a" stroke-width=".9" stroke-linecap="round"/>
  <path d="M134 69Q140 63.5 146.5 68M153.5 68Q160 63.5 166 69" stroke="#b07a8a" stroke-width="2.4" fill="none" opacity=".28"/>
  <path d="M150 74Q148 82 147 84Q149 85.5 152 84.5" stroke="rgba(0,0,0,.22)" stroke-width="1.3" fill="none" stroke-linecap="round"/>
  <path d="M142.5 90.4Q146.5 87.2 150 89Q153.5 87.2 157.5 90.4Q150 92.4 142.5 90.4Z" fill="#a51f3a"/>
  <path d="M142.5 90.4Q150 98 157.5 90.4Q150 92.8 142.5 90.4Z" fill="#c42b48"/>
  <path d="M147 94.2Q150 95.2 153 94.2" stroke="#fff" stroke-width=".8" opacity=".35" fill="none" stroke-linecap="round"/>
  <ellipse cx="135" cy="82" rx="6" ry="3.5" fill="#ff8a9a" opacity=".22"/><ellipse cx="165" cy="82" rx="6" ry="3.5" fill="#ff8a9a" opacity=".22"/>
  <!-- ön saç -->
  <path d="M150 33C130 33 120 46 121 66C126 52 138 44 152 44C164 44 172 50 179 62C179 44 168 33 150 33Z" fill="${m.hair}"/>
  <path d="M121 66C118 84 120 100 124 112C126 96 125 80 128 66ZM179 62C182 80 180 98 176 112C174 96 175 80 172 66Z" fill="${m.hair}"/>`; }

/**
 * T.garment({type,color,led,mode,model,viewBox}) → HTML
 * mode: sabit | yanip | kayan
 */
T.garment = function({type="yelek", color="#efe6d6", led="pembe", mode="kayan", model=null, viewBox}){
  if (type === "powerbank"){
    const c = T.LED_COLORS[led] || led, dark = color === "#1d1b21";
    return `<div class="g-wrap mode-${mode}${led==="gokkusagi"?" rainbow":""}">
      <svg class="g-fur" viewBox="0 0 300 300" aria-hidden="true">
        <rect x="95" y="50" width="110" height="200" rx="26" fill="${color}" style="filter:drop-shadow(0 24px 30px rgba(0,0,0,.5))"/>
        <rect x="95" y="50" width="110" height="200" rx="26" fill="url(#shade)"/>
        <rect x="132" y="42" width="36" height="10" rx="4" fill="${dark?"#3a3740":"#cfc8bd"}"/>
        <text x="150" y="165" text-anchor="middle" font-family="Instrument Serif,Georgia,serif" font-size="28" letter-spacing="3" fill="${dark?"#f1ebe1":"#1d1b21"}">TUFU</text>
        <text x="150" y="188" text-anchor="middle" font-family="Manrope,sans-serif" font-size="11" font-weight="700" letter-spacing="2" fill="${dark?"#9c968f":"#6d665f"}">5000 mAh</text>
      </svg>
      <svg class="g-led" viewBox="0 0 300 300" aria-hidden="true" fill="none">
        <g class="halo" stroke="${c}" filter="url(#glow)"><path d="M126 222H176"/></g><g class="dots" stroke="${c}"><path d="M126 222H176"/></g>
      </svg></div>`;
  }
  const s = SHAPES[type];
  const vb = viewBox || (model ? "62 22 176 556" : "40 70 220 290");
  const base = model
    ? `${furPaths(s,color,false)}${modelBack(model)}${modelBody(model)}${furFront(s,color)}`
    : `${furPaths(s,color,false)}${furFront(s,color)}`;
  return `<div class="g-wrap mode-${mode}${led==="gokkusagi"?" rainbow":""}">
    <svg class="g-fur" viewBox="${vb}" aria-hidden="true">${base}</svg>
    <svg class="g-led" viewBox="${vb}" aria-hidden="true" fill="none">${ledLayer(s,led,false,!!model)}</svg>
  </div>`;
};

// Ekran dışındaki animasyonları durdur (mobil pil/performans)
T.observe = root => {
  if (!("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle("off", !e.isIntersecting)), { rootMargin:"100px" });
  (root || document).querySelectorAll(".g-wrap").forEach(el => io.observe(el));
};
})();
