/* ---------- Movimientos detectados en las notificaciones de los bancos (solo APK) ----------
   Android guarda las notificaciones que parecen movimientos de plata; aquí se leen,
   se interpretan y se muestran en una bandeja para confirmarlas con un toque. */

/* ===== Lector de mensajes (sin dependencias, se prueba con node) ===== */
function montoDe(txt){
  const conPeso=txt.match(/\$\s?([\d.,]+\d)/);
  const sinPeso=txt.match(/(?<![\d*\/:])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?)(?![\d\/:])/);
  const conVerbo=txt.match(/(?:envi[oó]|enviaste|recibiste|pagaste|transferiste|pagaron|mand[oó]|lleg[oó])\s+(?:un total de\s+)?\$?\s?(\d[\d.,]*\d|\d)(?![\d\/:])/i);
  const crudo=conPeso?conPeso[1]:sinPeso?sinPeso[1]:conVerbo?conVerbo[1]:null;
  if(!crudo)return null;
  let s=crudo;
  const ip=s.lastIndexOf("."),ic=s.lastIndexOf(",");
  if(ip>=0&&ic>=0){const dec=ip>ic?".":",",mil=dec==="."?",":".";s=s.split(mil).join("").replace(dec,".")}
  else{const sep=ip>=0?".":ic>=0?",":null;
    if(sep){const partes=s.split(sep);const ult=partes[partes.length-1];
      if(partes.length>2||ult.length===3)s=partes.join("");else s=partes.slice(0,-1).join("")+"."+ult}}
  const n=Math.round(parseFloat(s));
  return n>0?n:null;
}
const BANCOS=[
  ["Bancolombia",/bancolombia|com\.todo1/i],
  ["Nequi",/nequi/i],
  ["Nu",/\bnu\s?bank|\bnubank|com\.nu\.|^nu$/i],
  ["Daviplata",/daviplata/i],
  ["Davivienda",/davivienda/i],
  ["Banco de Bogotá",/banco de bogot/i],
  ["BBVA",/bbva/i],
  ["Lulo",/lulo/i],
  ["Movii",/movii/i],
  ["Dale",/\bdale\b/i]
];
function bancoDe(n){
  const txt=(n.titulo+" "+n.texto);
  const pref=txt.match(/^\s*([A-Za-zÁÉÍÓÚáéíóúñÑ ]{3,20}):/);
  const fuentes=[pref?pref[1]:"",n.app||"",n.pkg||"",txt];
  for(const f of fuentes)for(const[nombre,re]of BANCOS)if(re.test(f))return nombre;
  return (n.app||"Otra cuenta").trim();
}
const RE_ENTRA=/te envi[oó]|te transfiri[oó]|recibiste|recibi[oó]|recepci[oó]n|te pagaron|te pag[oó]|le enviaron|pago recibido|ingreso de|te mand[oó]|te mandaron|te lleg[oó]|te enviaron|te consignaron|consignaci[oó]n|abono a tu|recibimos|ingres[oó] a tu|te transfiri/i;
const RE_SALE=/transferiste|enviaste|env[ií]o de plata|pagaste|compraste|compra |pago (exitoso|de|a |por)|retiraste|retiro|d[eé]bito|cargo|giraste|recargaste/i;
function parsearNoti(n){
  const txt=((n.titulo||"")+" · "+(n.texto||"")).replace(/\s+/g," ").trim();
  const monto=montoDe(txt);if(!monto)return null;
  let dir=null;
  if(RE_ENTRA.test(txt))dir="entra";else if(RE_SALE.test(txt))dir="sale";
  if(!dir)return null;
  const cuenta=bancoDe(n);
  const destino=(txt.match(/a la cuenta\s*\*?\s*(\d{3,})/i)||txt.match(/al (?:n[uú]mero|celular)\s*\*?\s*(\d{3,})/i)||[])[1]||null;
  let de=(txt.match(/([A-ZÁÉÍÓÚÑ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ]{2,})+)\s+te\s+(?:envi|pag|mand|transf)/)||[])[1]||(txt.match(/\bde\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ]+(?:\s+[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ]+)+)/)||[])[1]||null;
  const comercio=(txt.match(/\ben\s+([A-Z0-9][A-Z0-9 &.\-*']{2,40}?)(?=\s+(?:el|con|desde|por|a las)\b|[.,·]|$)/)||[])[1]||null;
  let fecha=null;const f=txt.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if(f){const y=f[3].length===2?"20"+f[3]:f[3];fecha=`${y}-${String(f[2]).padStart(2,"0")}-${String(f[1]).padStart(2,"0")}`}
  return {id:n.id,cuando:n.cuando||Date.now(),fecha,monto,dir,cuenta,destino,de,comercio:comercio?comercio.trim():null,texto:txt,app:n.app||""};
}
const normNombre=s=>(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toUpperCase().replace(/[^A-Z ]/g," ").split(/\s+/).filter(Boolean);
function esMio(nombre,yo){
  const a=normNombre(nombre),b=normNombre(yo);if(!a.length||!b.length)return false;
  return b.filter(p=>a.includes(p)).length>=Math.min(2,b.length);
}
/* Junta una salida y una entrada del mismo monto en cuentas distintas (minutos de diferencia) */
function emparejar(lista,cfg){
  const usados=new Set(),out=[];
  const orden=[...lista].sort((a,b)=>a.cuando-b.cuando);
  for(const x of orden){
    if(usados.has(x.id))continue;
    if(x.dir==="sale"){
      const y=orden.find(z=>!usados.has(z.id)&&z.id!==x.id&&z.dir==="entra"&&z.monto===x.monto&&z.cuenta!==x.cuenta&&Math.abs(z.cuando-x.cuando)<20*60*1000);
      if(y){usados.add(x.id);usados.add(y.id);out.push({ids:[x.id,y.id],tipo:"traspaso",monto:x.monto,desde:x.cuenta,hacia:y.cuenta,cuando:x.cuando,fecha:x.fecha,textos:[x.texto,y.texto],nota:""});continue}
      if(x.destino&&cfg.mias&&cfg.mias[x.destino]){usados.add(x.id);out.push({ids:[x.id],tipo:"traspaso",monto:x.monto,desde:x.cuenta,hacia:cfg.mias[x.destino],cuando:x.cuando,fecha:x.fecha,textos:[x.texto],destino:x.destino,nota:""});continue}
      usados.add(x.id);out.push({ids:[x.id],tipo:"gasto",monto:x.monto,desde:x.cuenta,cuando:x.cuando,fecha:x.fecha,textos:[x.texto],comercio:x.comercio,destino:x.destino,cat:x.comercio&&cfg.comercios?cfg.comercios[x.comercio.toUpperCase()]||null:null,nota:x.comercio||""});
    }else{
      const sale=orden.find(z=>!usados.has(z.id)&&z.id!==x.id&&z.dir==="sale"&&z.monto===x.monto&&z.cuenta!==x.cuenta&&Math.abs(z.cuando-x.cuando)<20*60*1000);
      if(sale){usados.add(x.id);usados.add(sale.id);out.push({ids:[sale.id,x.id],tipo:"traspaso",monto:x.monto,desde:sale.cuenta,hacia:x.cuenta,cuando:sale.cuando,fecha:sale.fecha||x.fecha,textos:[sale.texto,x.texto],nota:""});continue}
      const mio=x.de&&esMio(x.de,cfg.nombre);
      usados.add(x.id);out.push({ids:[x.id],tipo:mio?"traspaso":"ingreso",monto:x.monto,desde:mio?null:null,hacia:x.cuenta,cuando:x.cuando,fecha:x.fecha,textos:[x.texto],de:x.de,nota:mio?"":(x.de?"De "+x.de.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()):"")});
    }
  }
  return out.sort((a,b)=>b.cuando-a.cuando);
}
/* Comprobante compartido (texto leído de la imagen): Nequi, Bancolombia, Daviplata... */
const MESES={enero:1,febrero:2,marzo:3,abril:4,mayo:5,junio:6,julio:7,agosto:8,septiembre:9,setiembre:9,octubre:10,noviembre:11,diciembre:12,ene:1,feb:2,mar:3,abr:4,may:5,jun:6,jul:7,ago:8,sep:9,oct:10,nov:11,dic:12};
function parsearComprobante(texto){
  const L=(texto||"").split(/\n+/).map(x=>x.trim()).filter(Boolean);const plano=L.join(" · ");
  if(!L.length)return null;
  const tras=re=>{const i=L.findIndex(x=>re.test(x));if(i<0)return null;const resto=L[i].replace(re,"").replace(/^[\s:?¿]+/,"").trim();return resto||L[i+1]||null};
  // monto: el que sigue a "¿Cuánto?", "Valor", "Monto", "Total"; si no, el primero con $
  let monto=null;
  for(const re of [/^¿?\s*cu[aá]nto\??/i,/^valor( de la (transferencia|compra|transacci[oó]n|pago))?/i,/^monto/i,/^total/i]){const v=tras(re);if(v){const m=montoDe(/\$/.test(v)?v:"$"+v);if(m){monto=m;break}}}
  if(!monto)monto=montoDe(plano);
  if(!monto)return null;
  const entra=/recibiste|te envi[oó]|te lleg[oó]|recibido|dep[oó]sito recibido/i.test(plano)&&!/env[ií]o realizado|enviaste|pagaste/i.test(plano);
  let cuenta="Otra cuenta";for(const[n,re]of BANCOS)if(re.test(plano)){cuenta=n;break}
  const para=tras(/^(para|destinatario|nombre del destinatario|comercio|convenio|a nombre de)\b/i);
  const de=tras(/^(de|remitente|qui[eé]n te (lo )?envi[oó])\b/i);
  let fecha=null;const f1=plano.match(/(\d{1,2})\s+de\s+([a-zé]+)\.?\s+(?:de\s+)?(\d{4})/i),f2=plano.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if(f1&&MESES[f1[2].toLowerCase()])fecha=`${f1[3]}-${String(MESES[f1[2].toLowerCase()]).padStart(2,"0")}-${f1[1].padStart(2,"0")}`;
  else if(f2){const y=f2[3].length===2?"20"+f2[3]:f2[3];fecha=`${y}-${f2[2].padStart(2,"0")}-${f2[1].padStart(2,"0")}`}
  const ref=(tras(/^(referencia|n[uú]mero de (comprobante|aprobaci[oó]n|transacci[oó]n)|comprobante( no\.?)?)\b/i)||"").replace(/\s+/g,"")||null;
  const limpia=n=>n&&!/\d{3}/.test(n)?n.replace(/\b\w/g,c=>c.toUpperCase()):null;
  return {monto,dir:entra?"entra":"sale",cuenta,para:limpia(para),de:limpia(de),fecha,ref};
}
if(typeof module!=="undefined")module.exports={montoDe,bancoDe,parsearNoti,emparejar,esMio,parsearComprobante};

/* ===== Bandeja dentro de la app ===== */
if(typeof window!=="undefined"&&typeof document!=="undefined"&&typeof $==="function"){
(function(){
  const NB=typeof plug==="function"?plug("NotiBanco"):null;
  const LS_D="bolsillo.detectados",LS_C="bolsillo.detectCfg";
  const leerLS=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
  const guardarLS=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
  let crudos=leerLS(LS_D,[]);           // notificaciones interpretadas, sin decidir
  let cfg=Object.assign({nombre:"",mias:{},comercios:{}},leerLS(LS_C,{}));
  let activo=null, abierta=false;

  /* --- interfaz --- */
  const banner=document.createElement("div");banner.className="aviso-copia aviso-det";banner.hidden=true;
  const panel=document.createElement("section");panel.className="panel det";panel.id="detPanel";panel.hidden=true;
  const ref=document.querySelector(".summary");ref.parentNode.insertBefore(banner,ref);ref.parentNode.insertBefore(panel,ref);
  const st=document.createElement("style");st.textContent=`
  .aviso-det{background:var(--accent-soft)}
  .det{gap:12px}
  .det-it{border:1px solid var(--line);border-radius:12px;padding:12px;display:grid;gap:10px}
  .det-top{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start}
  .det-top b{font-family:var(--num);font-size:17px}
  .det-top .q{font-weight:600}
  .det-top small{display:block;color:var(--muted);font-size:12.5px}
  .det-txt{font-size:12.5px;color:var(--muted);background:var(--bg);border-radius:8px;padding:8px 10px;line-height:1.4;overflow-wrap:anywhere}
  .det-f{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .det-f select,.det-f input{border:1px solid var(--line);background:var(--surface);border-radius:8px;padding:8px;width:100%;min-width:0}
  .det-f .full{grid-column:1/-1}
  .det-a{display:flex;gap:8px;flex-wrap:wrap}
  .det-a .btn{flex:1}
  .det-abono{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:13px;background:var(--accent-soft);border-radius:8px;padding:8px 10px}
  .det-dup{font-size:12.5px;color:var(--warn);font-weight:600}
  .det-cfg{display:grid;gap:10px}
  .det-cfg input{border:1px solid var(--line);background:var(--bg);border-radius:9px;padding:9px 10px;width:100%}
  .det-st{display:flex;justify-content:space-between;gap:10px;align-items:center;font-size:14px}
  .det-st b.on{color:var(--in)} .det-st b.off{color:var(--out)}
  .det-rec{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;align-items:center;font-size:14px}
  .det-rec select{grid-column:2;justify-self:start;border:1px solid var(--line);background:var(--surface);color:inherit;border-radius:8px;padding:6px 8px}
  .det-diag{display:flex;justify-content:space-between;gap:10px;align-items:center}
  #detLog{display:grid;gap:8px;max-height:360px;overflow:auto}
  .det-log-it{display:grid;gap:2px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:12px}
  .det-log-it small{color:var(--muted)} .det-log-it span{word-break:break-word}
  .det-log-it em{font-style:normal;color:var(--in)} .det-log-it em.mal{color:var(--warn)}`;
  document.head.append(st);

  /* --- ajustes: activar y tu nombre --- */
  const cfgBox=document.createElement("div");cfgBox.className="det-cfg";
  cfgBox.innerHTML=`<div class="divider"></div><div class="panel-head"><h2>Movimientos de tus bancos</h2></div>
    <p class="mini" style="margin:0">Bolsillo puede leer las notificaciones de Bancolombia, Nequi, Nu, Daviplata y otros, y mostrarte cada movimiento para que lo agregues con un toque. Todo queda en este celular.</p>
    <div class="det-st"><span>Estado: <b id="detEstado">…</b></span><button type="button" class="btn ghost" id="detActivar">Activar</button></div>
    <label class="field"><span class="label">Tu nombre como aparece en los bancos</span><input id="detNombre" maxlength="60" placeholder="Ej: Nicolás Martínez"></label>
    <p class="mini" style="margin:0">Sirve para reconocer cuando te pasas plata a ti mismo entre tus cuentas.</p>
    <label class="det-rec"><input type="checkbox" id="recOn"><span>Recordarme en la noche los movimientos por revisar y a quién le toca pagarme</span><select id="recHora" aria-label="Hora"></select></label>
    <div class="det-diag"><span id="detDiag" class="mini"></span><button type="button" class="linkbtn" id="detVer">Ver lo que leyó</button></div>
    <div id="detLog" hidden></div>`;
  const datos=[...document.querySelectorAll("#ajustes .panel-head h2")].find(h=>h.textContent==="Tus datos");
  const antes=datos?datos.closest(".panel-head").previousElementSibling:null;
  if(antes)antes.parentNode.insertBefore(cfgBox,antes);else $("ajustes").append(cfgBox);
  $("detNombre").value=cfg.nombre||"";
  $("detNombre").onchange=()=>{cfg.nombre=$("detNombre").value.trim();guardarLS(LS_C,cfg);pintar()};
  $("detActivar").onclick=async()=>{try{await NB?.abrirAjustes()}catch{toast("Abre Ajustes → Notificaciones → Acceso a notificaciones y activa Bolsillo")}};
  /* El recordatorio nativo necesita saber cuántos movimientos faltan y a quién hay que cobrarle */
  let _nPend=0,_tEnv=null;
  function enviarPendientes(n){if(n!=null)_nPend=n;clearTimeout(_tEnv);_tEnv=setTimeout(()=>{if(!NB)return;
    let cobros=[];try{cobros=typeof cobrosPendientes==="function"?cobrosPendientes():[]}catch{}
    Promise.resolve().then(()=>NB.pendientesJS({n:_nPend,cobros:JSON.stringify(cobros)})).catch(()=>{})},500)}
  {const _render=render;render=function(){const r=_render.apply(this,arguments);try{enviarPendientes()}catch{}return r}}
  /* --- recordatorio de la noche --- */
  (function(){
    const H=$("recHora");for(let h=17;h<=23;h++){const o=document.createElement("option");o.value=h;o.textContent=(h>12?h-12:h)+":00 p. m.";H.append(o)}
    const cargar=async()=>{try{const r=await NB.estadoRecordatorio();$("recOn").checked=!!r.activo;H.value=String(r.hora||20);H.disabled=!r.activo}catch{cfgBox.querySelector(".det-rec").hidden=true}};
    const guardar=async()=>{const activo=$("recOn").checked;H.disabled=!activo;
      try{const r=await NB.configRecordatorio({activo,hora:+H.value});
        if(activo&&r&&r.permiso===false)toast("Permite las notificaciones de Bolsillo para recibir el recordatorio");
        else toast(activo?`Te recordaré a las ${H.selectedOptions[0].textContent}`:"Recordatorio apagado")}catch{toast("No se pudo guardar")}};
    $("recOn").onchange=guardar;H.onchange=guardar;if(NB)cargar();
  })();
  let ultimoEstado=null;
  $("detVer").onclick=async()=>{const L=$("detLog");if(!L.hidden){L.hidden=true;$("detVer").textContent="Ver lo que leyó";return}
    let r;try{r=await NB.diagnostico()}catch{r={lista:[]}}
    const lista=((r&&r.lista)||[]).slice().reverse();L.innerHTML="";
    if(!lista.length)L.innerHTML=`<p class="mini" style="margin:0">Todavía no ha llegado ninguna notificación con un monto. Si te llegó una del banco y no aparece aquí, el lector no la está recibiendo.</p>`;
    lista.forEach(n=>{const d=document.createElement("div");d.className="det-log-it";
      const p=parsearNoti({titulo:n.titulo,texto:n.texto,app:n.app});
      const est=!n.clave?"No parecía un movimiento":p?(p.dir==="entra"?"Entendido: entrada de ":"Entendido: salida de ")+fmt.format(p.monto):"Tenía monto pero no entendí si entra o sale";
      d.innerHTML=`<b></b><small></small><span></span><em></em>`;
      d.children[0].textContent=n.app||"";d.children[1].textContent=new Date(n.cuando).toLocaleString("es-CO",{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"});
      d.children[2].textContent=[n.titulo,n.texto].filter(Boolean).join(" · ");d.children[3].textContent=est;if(!p||!n.clave)d.children[3].className="mal";
      L.append(d)});
    L.hidden=false;$("detVer").textContent="Ocultar"};
  async function revisarEstado(){
    let disp=true;
    try{const r=await NB?.estado();ultimoEstado=r;activo=!!r?.activo;if(r&&r.disponible===false)disp=false}catch{activo=false}
    if(!disp){cfgBox.querySelectorAll(":scope > :not(.divider):not(.panel-head):not(.det-no)").forEach(e=>e.hidden=true);
      if(!cfgBox.querySelector(".det-no")){const p=document.createElement("p");p.className="mini det-no";p.style.margin="0";
        p.textContent="Esta versión de Bolsillo no lee notificaciones, porque Google bloquea esa función en las apps instaladas fuera de la Play Store. Para usarla, instala la versión \"con lector\".";cfgBox.append(p)}
      return}
    $("detEstado").textContent=activo?"Activado":"Desactivado";$("detEstado").className=activo?"on":"off";
    const hace=t=>{if(!t)return"nunca";const m=Math.round((Date.now()-t)/60000);return m<1?"hace un momento":m<60?`hace ${m} min`:m<1440?`hace ${Math.round(m/60)} h`:`hace ${Math.round(m/1440)} días`};
    const r=ultimoEstado||{};
    $("detDiag").textContent=!activo?"":!r.conectado?"El lector todavía no se ha conectado. Apaga y vuelve a encender el permiso con \"Cambiar en Android\".":
      `Lector conectado ${hace(r.conectado)} · ha visto ${r.vistas||0} notificaciones · la última ${hace(r.ultima)}`;
    cfgBox.querySelector(".det-diag").hidden=!activo;
    $("detActivar").textContent=activo?"Cambiar en Android":"Activar";
  }

  /* --- traer de Android --- */
  async function traer(){
    if(!NB)return;
    await revisarEstado();
    let r;try{r=await NB.pendientes()}catch{return}
    const lista=(r&&r.lista)||[];
    if(lista.length){
      const ya=new Set(crudos.map(c=>c.id));
      lista.forEach(n=>{if(ya.has(n.id))return;let p=parsearNoti(n);
        if(!p){const t=((n.titulo||"")+" · "+(n.texto||"")).replace(/\s+/g," ").trim(),m=montoDe(t),b=bancoDe(n);
          if(m&&BANCOS.some(([x])=>x===b))p={id:n.id,cuando:n.cuando||Date.now(),fecha:null,monto:m,dir:/\bde\s+[A-ZÁÉÍÓÚÑ]{2,}/.test(t)?"entra":"sale",cuenta:b,destino:null,de:null,comercio:null,texto:t,app:n.app||"",dudoso:true}}
        if(p)crudos.push(p)});
      crudos=crudos.slice(-300);guardarLS(LS_D,crudos);
      try{await NB.borrar({ids:lista.map(n=>n.id)})}catch{}
    }
    pintar();
  }

  /* --- decidir --- */
  const asegurarCuenta=n=>{if(!n)return;const L=listaCuentas();if(!L.includes(n)){cuentasL=[...L,n];llenarMedios();guardarCats()}};
  function quitar(ids){crudos=crudos.filter(c=>!ids.includes(c.id));guardarLS(LS_D,crudos);pintar()}
  const yaRegistrado=s=>movs.some(m=>m.monto===s.monto&&(m.medio===s.desde||m.medio===s.hacia||m.hacia===s.hacia)&&m.fecha===(s.fecha||fechaDe(s.cuando)));
  const fechaDe=t=>{const d=new Date(t);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};

  function pintar(){
    const sug=emparejar(crudos,cfg);
    enviarPendientes(sug.length);
    banner.hidden=!sug.length;
    banner.innerHTML=`<span>🔔 <b>${sug.length}</b> movimiento${sug.length>1?"s":""} detectado${sug.length>1?"s":""} en tus bancos</span><button type="button" class="linkbtn">${abierta?"Ocultar":"Revisar"}</button>`;
    banner.querySelector("button").onclick=()=>{abierta=!abierta;pintar();if(abierta)panel.scrollIntoView({behavior:"smooth",block:"start"})};
    panel.hidden=!(abierta&&sug.length);if(panel.hidden)return;
    panel.innerHTML=`<div class="panel-head"><div style="display:grid;gap:2px"><h2>Movimientos detectados</h2><span class="hint">Revisa y agrega con un toque</span></div><button type="button" class="linkbtn" id="detTodo">Ignorar todos</button></div>`;
    panel.querySelector("#detTodo").onclick=()=>{const b=panel.querySelector("#detTodo");if(!b.dataset.c){b.dataset.c=1;b.textContent="¿Seguro? Toca otra vez";return}quitar(crudos.map(c=>c.id))};
    const L=listaCuentas();
    sug.forEach(s=>{
      const w=document.createElement("div");w.className="det-it";
      const f=s.fecha||fechaDe(s.cuando);
      const hora=new Date(s.cuando).toLocaleTimeString("es-CO",{hour:"numeric",minute:"2-digit"});
      w.innerHTML=`<div class="det-top"><div><span class="q"></span><small></small></div><b></b></div><div class="det-txt"></div>
        <div class="det-f"><label class="field full"><span class="label">Es un…</span><select class="tp"><option value="gasto">Gasto</option><option value="ingreso">Ingreso</option><option value="traspaso">Movimiento entre mis cuentas</option><option value="pres_sale">Préstamo que hice</option><option value="pres_entra">Abono de un préstamo</option></select></label>
        <span class="zona" style="display:contents"></span>
        <label class="field"><span class="label">Monto</span><input class="mo" inputmode="decimal"></label>
        <label class="field"><span class="label">Fecha</span><input class="fe" type="date"></label>
        <label class="field full"><span class="label">Nota (opcional)</span><input class="no" maxlength="80"></label></div>
        <div class="det-abono" hidden><span></span><button type="button" class="linkbtn">Sí, es un abono</button></div>
        <div class="det-dup" hidden>Parece que ya lo registraste. Revisa antes de agregarlo.</div>
        <div class="det-a"><button type="button" class="btn ok">Agregar</button><button type="button" class="btn ghost ig">Ignorar</button></div>`;
      const q=w.querySelector(".q");
      q.textContent=s.tipo==="traspaso"?`${s.desde||"¿?"} → ${s.hacia||"¿?"}`:s.tipo==="gasto"?`Salió de ${s.desde}`:`Entró a ${s.hacia}`;
      w.querySelector("small").textContent=`${new Date(f+"T12:00:00").toLocaleDateString("es-CO",{weekday:"short",day:"numeric",month:"short"})} · ${hora}`;
      w.querySelector(".det-top b").textContent=fmt.format(s.monto);
      w.querySelector(".det-txt").textContent=s.textos.join("\n\n");
      w.querySelector(".det-txt").style.whiteSpace="pre-line";
      const tp=w.querySelector(".tp"),zona=w.querySelector(".zona");
      const quien=s.tipo==="gasto"?(s.comercio||""):(s.de||"");const clave=quien.toUpperCase();
      const nomLindo=quien?quien.toLowerCase().replace(/(^|\s)\S/g,c=>c.toUpperCase()):"";
      tp.value=cfg.prestamos?.[clave]&&s.tipo!=="traspaso"?(s.tipo==="gasto"?"pres_sale":"pres_entra"):s.tipo;w.querySelector(".mo").value=s.monto.toLocaleString("es-CO");w.querySelector(".fe").value=f;w.querySelector(".no").value=s.nota||"";
      const opts=(sel,arr,v)=>{arr.forEach(x=>{const o=document.createElement("option");o.textContent=x;sel.append(o)});if(v)sel.value=v};
      const conCuentas=extra=>{const set=[...L];extra.forEach(x=>{if(x&&!set.includes(x))set.push(x)});return set};
      function zonaPintar(){
        zona.innerHTML="";const t=tp.value;
        if(t.startsWith("pres_")){
          const lista=personas();const sug=lista.find(p=>quien&&esMio(quien,p))||nomLindo;
          zona.innerHTML=`<label class="field"><span class="label">${t==="pres_sale"?"¿A quién?":"¿Quién te pagó?"}</span><input class="pe" maxlength="40" list="detPers"><datalist id="detPers"></datalist></label><label class="field"><span class="label">Cuenta</span><select class="cu"></select></label>`;
          lista.forEach(x=>{const o=document.createElement("option");o.value=x;zona.querySelector("datalist").append(o)});
          zona.querySelector(".pe").value=sug;
          opts(zona.querySelector(".cu"),conCuentas([s.desde,s.hacia]),s.desde||s.hacia);
          if(t==="pres_sale"&&w.querySelector(".no").value===nomLindo)w.querySelector(".no").value="";
        }else if(t==="traspaso"){
          zona.innerHTML=`<label class="field"><span class="label">Desde</span><select class="de"></select></label><label class="field"><span class="label">Hacia</span><select class="ha"></select></label>`;
          const cs=conCuentas([s.desde,s.hacia]);
          const de=zona.querySelector(".de"),ha=zona.querySelector(".ha");
          if(!s.desde){const o=document.createElement("option");o.value="";o.textContent="Elige la cuenta";o.disabled=true;de.append(o)}
          opts(de,cs,s.desde||"");opts(ha,cs,s.hacia||s.desde);
          if(!s.desde)de.value="";
        }else{
          const cat=document.createElement("label");cat.className="field";cat.innerHTML=`<span class="label">Categoría</span><select class="ca"></select>`;
          const cu=document.createElement("label");cu.className="field";cu.innerHTML=`<span class="label">Cuenta</span><select class="cu"></select>`;
          opts(cat.querySelector("select"),catsDe(t),t==="gasto"?(s.cat||""):"");
          opts(cu.querySelector("select"),conCuentas([s.desde,s.hacia]),t==="gasto"?(s.desde||s.hacia):(s.hacia||s.desde));
          zona.append(cat,cu);
        }
        w.querySelector(".ok").textContent=t==="pres_sale"?"Agregar préstamo":t==="pres_entra"?"Agregar abono":t==="traspaso"?"Agregar movimiento entre cuentas":t==="gasto"?"Agregar gasto":"Agregar ingreso";
      }
      const ab=w.querySelector(".det-abono");
      const pintarAbono=()=>{
        const debe=s.tipo==="ingreso"&&quien?deudas().find(d=>d.saldo>0&&esMio(quien,d.n)):null;
        ab.hidden=!debe||tp.value!=="ingreso";if(ab.hidden)return;
        ab.querySelector("span").textContent=`${debe.n} te debe ${fmt.format(debe.saldo)}. ¿Esta plata es un abono?`;
        ab.querySelector("button").onclick=()=>{tp.value="pres_entra";zonaPintar();const pe=zona.querySelector(".pe");if(pe)pe.value=debe.n;pintarAbono()}};
      tp.onchange=()=>{zonaPintar();pintarAbono()};zonaPintar();pintarAbono();
      w.querySelector(".det-dup").hidden=!yaRegistrado(s);
      w.querySelector(".ig").onclick=()=>quitar(s.ids);
      w.querySelector(".ok").onclick=async()=>{
        const t=tp.value,monto=parseMonto(w.querySelector(".mo").value),fecha=w.querySelector(".fe").value||f,nota=w.querySelector(".no").value.trim();
        if(!(monto>0)){toast("Revisa el monto");return}
        let m;
        if(t.startsWith("pres_")){
          const per=normPersona(zona.querySelector(".pe").value),cu=zona.querySelector(".cu").value;
          if(!per){toast(t==="pres_sale"?"Escribe a quién le prestaste":"Escribe quién te pagó");zona.querySelector(".pe").focus();return}
          if(t==="pres_entra"){const d=deudas().find(x=>x.n===per),deb=d?.saldo||0,b=w.querySelector(".ok");
            if(deb>0&&monto>deb&&!b.dataset.ok){b.dataset.ok=1;toast(`${per} solo te debe ${fmt.format(deb)}. Toca otra vez si el monto es correcto.`);return}}
          asegurarCuenta(cu);
          m={tipo:"prestamo",cat:"Préstamo",dir:t==="pres_sale"?"sale":"entra",persona:per,origen:"mes",monto,medio:cu,fecha,nota};
          if(clave){cfg.prestamos={...(cfg.prestamos||{}),[clave]:per};guardarLS(LS_C,cfg)}
        }else if(t==="traspaso"){
          const de=zona.querySelector(".de").value,ha=zona.querySelector(".ha").value;
          if(!de){toast("Elige desde qué cuenta salió");return}
          if(de===ha){toast("El origen y el destino son la misma cuenta");return}
          asegurarCuenta(de);asegurarCuenta(ha);
          m={tipo:"traspaso",cat:"Traspaso",monto,medio:de,hacia:ha,fecha,nota};
          if(s.destino&&!cfg.mias[s.destino]){cfg.mias[s.destino]=ha;guardarLS(LS_C,cfg)}
        }else{
          const ca=zona.querySelector(".ca").value,cu=zona.querySelector(".cu").value;
          asegurarCuenta(cu);
          m={tipo:t,cat:ca,monto,medio:cu,fecha,nota};
          if(t==="gasto"&&s.comercio){cfg.comercios[s.comercio.toUpperCase()]=ca;guardarLS(LS_C,cfg)}
          if(clave&&cfg.prestamos?.[clave]){delete cfg.prestamos[clave];guardarLS(LS_C,cfg)}
        }
        m.creado=new Date().toISOString();m.detectado=true;
        const avP=typeof avisoPresupuesto==="function"?avisoPresupuesto(m):null;
        try{await store.save(m,"n"+uid());quitar(s.ids);if(avP)toast(avP,null,true);else toast(m.tipo==="prestamo"?`${m.dir==="sale"?"Préstamo a ":"Abono de "}${m.persona} · ${fmt.format(monto)}`:t==="traspaso"?`${m.medio} → ${m.hacia} · ${fmt.format(monto)}`:`${t==="gasto"?"Gasto":"Ingreso"} agregado · ${fmt.format(monto)}`)}
        catch{toast("No se pudo guardar")}
      };
      panel.append(w);
    });
  }

  /* --- comprobantes compartidos con Bolsillo --- */
  async function traerCompartidos(){
    if(!NB)return;let r;try{r=await NB.compartidos()}catch{return}
    const lista=(r&&r.lista)||[];let n=0;
    lista.forEach(c=>{
      const p=parsearComprobante(c.texto);
      if(!p){toast(c.tipo==="error"?"No pude abrir esa imagen":"No encontré el monto en ese comprobante");return}
      const id=p.ref?"ref-"+p.ref:c.id;if(crudos.some(x=>x.id===id))return;
      const nombre=p.dir==="entra"?p.de:p.para;
      const cta=p.cuenta==='Otra cuenta'?(listaCuentas().find(x=>x!=='Efectivo')||listaCuentas()[0]):p.cuenta;
      crudos.push({id,cuando:c.cuando||Date.now(),fecha:p.fecha,monto:p.monto,dir:p.dir,cuenta:cta,destino:null,
        de:p.dir==="entra"?(p.de||"").toUpperCase()||null:null,comercio:p.dir==="sale"?nombre:null,texto:"Comprobante compartido · "+(nombre||"")+" · "+fmt.format(p.monto),app:"Comprobante"});n++});
    if(n){guardarLS(LS_D,crudos);abierta=true;pintar();setTimeout(()=>panel.scrollIntoView({behavior:"smooth",block:"start"}),100)}
  }
  try{NB?.addListener?.("compartido",()=>traerCompartidos())}catch{}

  /* --- cuándo revisar --- */
  traer();traerCompartidos();
  try{plug("App")?.addListener?.("resume",()=>{traer();traerCompartidos()})}catch{}
  setInterval(()=>{if(!document.hidden)traer()},30000);
  const _abrirAj=$("ajBtn").onclick;$("ajBtn").onclick=e=>{_abrirAj&&_abrirAj(e);revisarEstado()};
  window.__det={traer,pintar};
})();
}
