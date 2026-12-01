/**
 * Puente mínimo entre tu web y Strava (Cloudflare Worker, plan gratuito).
 * Existe solo porque la «clave secreta» de Strava no puede ir en la web.
 *
 * Variables que debes crear en el Worker (Settings → Variables):
 *   STRAVA_CLIENT_ID      (texto)   ID de tu aplicación de Strava
 *   STRAVA_CLIENT_SECRET  (secreto) Client Secret de tu aplicación de Strava
 *   APP_ORIGIN            (texto)   Origen de tu web, p. ej. https://tunombre.github.io  (sin barra final ni ruta)
 *
 * Rutas:
 *   GET  /auth?return=URL   → lleva a Strava para autorizar (solo lectura de actividades). return=manual → muestra un código para pegar
 *   GET  /callback          → Strava vuelve aquí; se canjea el código y se devuelve a tu web con los tokens en la parte #
 *   POST /refresh           → renueva el token {refresh_token}
 *   GET  /api/...           → reenvía a https://www.strava.com/api/v3/... con tu token (solo rutas de lectura)
 *   POST /coach            → coach generativo con Workers AI binding 'AI'.
 *   POST /intervals/workout → publica/actualiza una sesión Run en Intervals.icu.
 *   POST /intervals/delete  → retira únicamente sesiones creadas por Running Coach.
 *   INTERVALS_API_KEY       → SECRET de la cuenta propia de Intervals.icu.
 *   INTERVALS_ATHLETE_ID    → ID de atleta de Intervals.icu (p. ej. i805906).
 *   ALLOWED_STRAVA_ATHLETE_ID (texto) → número de atleta autorizado a usar IA.
 * V8.1: Cloudflare D1 guarda un estado compartido por atleta, sin credenciales Strava.
 * Binding: DB (D1), tabla: running_coach_state.
 */
const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
};
const bytesToB64url = bytes => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64url = value => bytesToB64url(new TextEncoder().encode(String(value)));
const fromB64urlBytes = value => {
  const base64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64 + '='.repeat((4 - base64.length % 4) % 4)), c => c.charCodeAt(0));
};
const fromB64urlText = value => new TextDecoder().decode(fromB64urlBytes(value));

const OAUTH_COOKIE = '__Host-rca_oauth';

async function readTextLimited(request, maxBytes) {
  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new RangeError('BODY_TOO_LARGE');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new RangeError('BODY_TOO_LARGE');
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function makeOAuthState(env, returnTo) {
  if (!env.STRAVA_CLIENT_SECRET) throw new Error('Falta STRAVA_CLIENT_SECRET.');
  const nonce = bytesToB64url(crypto.getRandomValues(new Uint8Array(16)));
  const payload = {
    v: 1,
    ts: Date.now(),
    nonce,
    manual: returnTo === 'manual',
    returnTo: returnTo === 'manual' ? null : returnTo
  };
  const body = b64url(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(env.STRAVA_CLIENT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  return { value: body + '.' + bytesToB64url(signature), nonce };
}

async function verifyOAuthState(env, state, cookieNonce) {
  if (!env.STRAVA_CLIENT_SECRET || typeof state !== 'string' || state.length > 4096 ||
      typeof cookieNonce !== 'string' || !cookieNonce) return null;
  const parts = state.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const key = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(env.STRAVA_CLIENT_SECRET),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
    );
    const valid = await crypto.subtle.verify(
      'HMAC', key, fromB64urlBytes(parts[1]), new TextEncoder().encode(parts[0])
    );
    if (!valid) return null;
    const payload = JSON.parse(fromB64urlText(parts[0]));
    const age = Date.now() - Number(payload.ts);
    if (payload.v !== 1 || !Number.isFinite(age) || age < -60000 || age > 15 * 60 * 1000) return null;
    if (typeof payload.nonce !== 'string' || !/^[A-Za-z0-9_-]{20,24}$/.test(payload.nonce) ||
        payload.nonce !== cookieNonce) return null;
    if (payload.manual === true) return { manual: true, returnTo: null, nonce: payload.nonce };
    if (typeof payload.returnTo !== 'string' || payload.returnTo.length > 2048) return null;
    const target = new URL(payload.returnTo);
    const app = new URL(env.APP_ORIGIN);
    if (target.origin !== app.origin || target.protocol !== app.protocol || target.username || target.password) return null;
    return { manual: false, returnTo: target.toString(), nonce: payload.nonce };
  } catch (_) {
    return null;
  }
}

const localRateBuckets = new Map();
async function allowRate(env, key, limit = 60, windowMs = 60000, delta = 1) {
  if (env.RATE_LIMITER && typeof env.RATE_LIMITER.limit === 'function') {
    try {
      const result = await env.RATE_LIMITER.limit({ key, delta });
      if (typeof result?.success === 'boolean') return result.success;
    } catch (_) { /* Fallback local si el binding no responde. */ }
  }
  const now = Date.now();
  let bucket = localRateBuckets.get(key);
  if (!bucket || now - bucket.start >= windowMs) {
    bucket = { start: now, count: 0 };
    localRateBuckets.set(key, bucket);
  }
  if (bucket.count + delta > limit) return false;
  bucket.count += delta;
  if (localRateBuckets.size > 2000) {
    for (const [k, value] of localRateBuckets) {
      if (now - value.start >= windowMs) localRateBuckets.delete(k);
    }
  }
  return true;
}

const athleteIdentityCache = new Map();
async function verifyAllowedAthlete(auth, env) {
  if (!env.ALLOWED_STRAVA_ATHLETE_ID) return { status: 503, error: 'Falta ALLOWED_STRAVA_ATHLETE_ID.' };
  const token = auth.replace(/^Bearer\s+/, '');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  const cacheKey = bytesToB64url(digest);
  const cached = athleteIdentityCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return { id: cached.id };
  let response;
  try {
    response = await fetch('https://www.strava.com/api/v3/athlete', {
      headers: { Authorization: auth },
      cf: { cacheTtl: 0 },
      signal: AbortSignal.timeout(12000)
    });
  } catch (_) {
    return { status: 502, error: 'No se pudo verificar Strava.' };
  }
  if (!response.ok) return { status: response.status === 401 ? 401 : 502, error: 'No se pudo verificar la sesión de Strava.' };
  const athlete = await response.json().catch(() => null);
  const id = String(athlete?.id || '');
  if (id !== String(env.ALLOWED_STRAVA_ATHLETE_ID).trim()) return { status: 403, error: 'Cuenta Strava no autorizada.' };
  athleteIdentityCache.set(cacheKey, { id, expires: Date.now() + 60000 });
  if (athleteIdentityCache.size > 500) {
    for (const [key, value] of athleteIdentityCache) {
      if (value.expires <= Date.now()) athleteIdentityCache.delete(key);
    }
  }
  return { id };
}


// Convierte la estructura original del coach (min + km/h, con repeticiones)
// a la sintaxis oficial de entrenamientos de Intervals.icu.
const INTERVALS_KINDS = {
  calentamiento:'Calentamiento', progresion:'Progresion', carrera:'Carrera',
  caminar:'Caminar', recuperacion:'Recuperacion', enfriamiento:'Enfriamiento'
};
function intervalsWorkout(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Sesión incorrecta.');
  if (typeof body.id !== 'string' || !/^[a-zA-Z0-9_-]{6,64}$/.test(body.id)) throw new Error('ID de sesión inválido.');
  if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      Number.isNaN(Date.parse(body.date + 'T00:00:00Z')) ||
      new Date(body.date+'T00:00:00Z').toISOString().slice(0,10) !== body.date) throw new Error('Fecha no válida.');
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 110) throw new Error('Título no válido.');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) throw new Error('Bloques incorrectos.');
  let total = 0, lines = [], count = 0;
  const paceLabel = s => `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  const durLabel = s => {
    const m = Math.floor(s/60), rest = s%60;
    return (m ? m+'m' : '') + (rest ? rest+'s' : '') || '0s';
  };
  function blockLine(b) {
    if (!b || b.t !== 'b' || !Object.hasOwn(INTERVALS_KINDS,b.kind) ||
        !Number.isFinite(b.min) || b.min <= 0 || b.min > 180 ||
        !Number.isFinite(b.kmh) || b.kmh < 2 || b.kmh > 30) throw new Error('Hay un bloque con duración o ritmo inválido.');
    const secs = Math.round(b.min * 60);
    if (secs < 5) throw new Error('Cada bloque debe durar al menos cinco segundos.');
    const pace = Math.round(3600/b.kmh);
    const margin = ['caminar','recuperacion','enfriamiento','calentamiento'].includes(b.kind) ? 30 : 15;
    const fast = Math.max(120,pace-margin), slow = Math.min(1800,pace+margin);
    count++;
    return {text:`- ${INTERVALS_KINDS[b.kind]} ${durLabel(secs)} ${paceLabel(fast)}-${paceLabel(slow)}/km Pace`,secs};
  }
  for (const item of body.items) {
    if (item?.t === 'b') {
      const b=blockLine(item); lines.push(b.text); total+=b.secs;
    } else if (item?.t === 'r') {
      if (!Number.isInteger(item.reps) || item.reps < 1 || item.reps > 30 ||
          !Array.isArray(item.items) || !item.items.length || item.items.length > 15 ||
          item.items.some(b=>b?.t!=='b')) throw new Error('Repeticiones incorrectas.');
      const blocks = item.items.map(blockLine);
      lines.push('', `${item.reps}x`, ...blocks.map(b=>b.text), '');
      total+=item.reps*blocks.reduce((sum,b)=>sum+b.secs,0);
    } else throw new Error('Tipo de bloque desconocido.');
  }
  if (total > 4*3600 || count > 100 || total < 30) throw new Error('Duración o número de bloques no admitidos.');
  const name='Running Coach · '+body.title.trim().replace(/[\r\n\t]/g,' ').slice(0,90);
  return {
    category:'WORKOUT', type:'Run', name,
    start_date_local:body.date+'T00:00:00',
    external_id:'running-coach-'+body.id,
    description:lines.join('\n').trim(),
    moving_time:total
  };
}


/* V4: sincronizacion Strava en segundo plano (opt-in). Requiere migracion SQL y secretos.
 * No guarda tokens en el estado JSON de Running Coach ni los expone a MCP. */
const V4_ID = (env) => String(env.ALLOWED_STRAVA_ATHLETE_ID || '').trim();
const V4_JSON = (data, status=200, headers={}) => new Response(JSON.stringify(data), {
  status, headers:{...SECURITY_HEADERS,'Content-Type':'application/json; charset=utf-8',...headers}
});
const V4_KEY = async env => {
  const raw=String(env.STRAVA_TOKEN_ENCRYPTION_KEY || '');
  if (!/^[A-Za-z0-9+/]{43}=$/.test(raw)) throw Error('Clave de cifrado ausente o incorrecta');
  const b=Uint8Array.from(atob(raw),x=>x.charCodeAt(0));
  if (b.length!==32) throw Error('La clave debe tener 32 bytes');
  return crypto.subtle.importKey('raw',b,{name:'AES-GCM'},false,['encrypt','decrypt']);
};
const v4Enc=async (env,value) => {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await V4_KEY(env),new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...iv))+'.'+btoa(String.fromCharCode(...new Uint8Array(encrypted)));
};
const v4Dec=async (env,text) => {
  const [a,b]=String(text).split('.');
  const iv=Uint8Array.from(atob(a),x=>x.charCodeAt(0));
  const bytes=Uint8Array.from(atob(b),x=>x.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},await V4_KEY(env),bytes));
};
const v4Hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const v4VerifiedAthlete=async (req,env) => {
  if(req.headers.get('Origin')!==env.APP_ORIGIN) return false;
  const bearer=req.headers.get('Authorization') || '';
  if(!/^Bearer [A-Za-z0-9_-]{10,}$/.test(bearer)) return false;
  const r=await fetch('https://www.strava.com/api/v3/athlete',{headers:{Authorization:bearer},cf:{cacheTtl:0},signal:AbortSignal.timeout(12000)}).catch(()=>null);
  if(!r?.ok) return false;
  const a=await r.json().catch(()=>null);
  return String(a?.id)===V4_ID(env);
};
async function v4TokensFresh(env){
 let row=await env.DB.prepare('SELECT refresh_cipher FROM rc_v4_credentials WHERE athlete_id=?').bind(V4_ID(env)).first();
 if(!row)return null;
 // Relee la fila una vez si otra isolate rota el token entre lectura y canje.
 for(let attempt=0;attempt<2;attempt++){
  const refresh=await v4Dec(env,row.refresh_cipher);
  let response;
  try{
   response=await fetch('https://www.strava.com/oauth/token',{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:env.STRAVA_CLIENT_ID,client_secret:env.STRAVA_CLIENT_SECRET,grant_type:'refresh_token',refresh_token:refresh}),
    signal:AbortSignal.timeout(15000)
   });
  }catch(_){
   const latest=await env.DB.prepare('SELECT refresh_cipher FROM rc_v4_credentials WHERE athlete_id=?').bind(V4_ID(env)).first();
   if(attempt===0&&latest&&latest.refresh_cipher!==row.refresh_cipher){row=latest;continue;}
   throw Error('STRAVA_REFRESH_NETWORK');
  }
  if(!response.ok){
   const latest=await env.DB.prepare('SELECT refresh_cipher FROM rc_v4_credentials WHERE athlete_id=?').bind(V4_ID(env)).first();
   if(attempt===0&&latest&&latest.refresh_cipher!==row.refresh_cipher){row=latest;continue;}
   throw Error('STRAVA_REFRESH_'+response.status);
  }
  const tokens=await response.json();
  if(typeof tokens.access_token!=='string'||typeof tokens.refresh_token!=='string'||!Number.isFinite(Number(tokens.expires_at)))
   throw Error('STRAVA_TOKENS_INVALID');
  const cipher=await v4Enc(env,tokens.refresh_token);
  const updated=await env.DB.prepare('UPDATE rc_v4_credentials SET refresh_cipher=?,updated_at=? WHERE athlete_id=? AND refresh_cipher=?')
   .bind(cipher,new Date().toISOString(),V4_ID(env),row.refresh_cipher).run();
  if(updated.meta.changes)return {access_token:tokens.access_token,expires_at:Number(tokens.expires_at)};
  const latest=await env.DB.prepare('SELECT refresh_cipher FROM rc_v4_credentials WHERE athlete_id=?').bind(V4_ID(env)).first();
  if(attempt===0&&latest&&latest.refresh_cipher!==row.refresh_cipher){row=latest;continue;}
  throw Error('STRAVA_REFRESH_RACE_RETRY');
 }
 throw Error('STRAVA_REFRESH_RACE_RETRY');
}
const v4AccessCache = new Map();
const v4RefreshFlights = new Map();
async function v4Tokens(env) {
 const id=V4_ID(env);
 const cached=v4AccessCache.get(id);
 if(cached && Number(cached.expires_at)*1000>Date.now()+60000)return cached;
 if(v4RefreshFlights.has(id))return v4RefreshFlights.get(id);
 const flight=v4TokensFresh(env).then(tokens=>{
  if(tokens)v4AccessCache.set(id,tokens);
  return tokens;
 }).finally(()=>v4RefreshFlights.delete(id));
 v4RefreshFlights.set(id,flight);
 return flight;
}
const v4Run=a=>{
  const start=String(a.start_date||'');
  const date=String(a.start_date_local||a.start_date||'').slice(0,10);
  const splits=(a.splits_metric||[]).map((s,i)=>({km:i+1,paceSec:s.moving_time&&s.distance?s.moving_time/(s.distance/1000):0,hr:s.average_heartrate||null,partial:s.distance<950})).filter(s=>s.paceSec>0);
  return {id:'v4s_'+String(a.id),stravaId:a.id,source:'strava',name:a.name||'Carrera',date,start,
    distanceM:a.distance||0,durationS:a.moving_time||0,avgHR:a.average_heartrate||null,maxHR:a.max_heartrate||null,
    cadence:a.average_cadence?Math.round(a.average_cadence*2):null,elevation:a.total_elevation_gain??null,splits,
    feeling:null,evaluation:null,adviceFactor:null,adviceRecovery:null,adviceHandled:false,workoutId:null};
};
const V4_SPORT_NAMES={Walk:'Caminata',Hike:'Senderismo',Ride:'Bicicleta',VirtualRide:'Bicicleta',EBikeRide:'Bicicleta eléctrica',Swim:'Natación',Yoga:'Yoga',WeightTraining:'Fuerza',Workout:'Entrenamiento',HighIntensityIntervalTraining:'HIIT',Crossfit:'Crossfit',Tennis:'Tenis',Padel:'Pádel',Pickleball:'Pickleball',Squash:'Squash',Soccer:'Fútbol',Basketball:'Baloncesto'};
const V4_INTENSE=new Set(['Tennis','Padel','Pickleball','Squash','Soccer','Basketball','HighIntensityIntervalTraining','Crossfit']);
const v4Extra=a=>{
 const sport=a.sport_type||a.type||'Workout';const min=(a.moving_time||a.elapsed_time||0)/60;
 return {id:'v4e_'+String(a.id),stravaId:a.id,date:String(a.start_date_local||a.start_date||'').slice(0,10),title:V4_SPORT_NAMES[sport]||sport,durationMin:Math.round(min),intense:V4_INTENSE.has(sport)&&min>=20,sport};
};
async function v4UpdateState(env,change,activity){
 const id=V4_ID(env);
 for(let attempt=0;attempt<6;attempt++){
  const row=await env.DB.prepare('SELECT revision,data_json FROM running_coach_state WHERE athlete_id=?').bind(id).first();
  if(!row) throw Error('No existe estado compartido D1');
  const state=JSON.parse(row.data_json);
  if(!Array.isArray(state.runs)||!Array.isArray(state.extras)) throw Error('Estado incompatible');
  const actId=String(activity.id);
  const beforeRuns=state.runs.length,beforeExtras=state.extras.length;
  let linkCleared=false;
  if(change==='delete'){
   const removedIds=new Set(state.runs.filter(r=>String(r.stravaId)===actId).map(r=>r.id));
   state.runs=state.runs.filter(r=>String(r.stravaId)!==actId);
   state.extras=state.extras.filter(e=>String(e.stravaId)!==actId);
   // Retain workout planning and notes, but remove the link to the deleted activity.
   if(Array.isArray(state.workouts))state.workouts.forEach(w=>{if(removedIds.has(w.runId)){w.runId=null;linkCleared=true;}});
  }else{
   if(state.runs.some(r=>String(r.stravaId)===actId)||state.extras.some(e=>String(e.stravaId)===actId))return 'duplicate';
   if(['Run','TrailRun','VirtualRun'].includes(activity.sport_type||activity.type))state.runs.push(v4Run(activity));
   else if((activity.moving_time||activity.elapsed_time||0)>=600){
    const ex=v4Extra(activity);
    if(ex.title==='Pádel')state.extras=state.extras.filter(e=>!(e.auto&&e.date===ex.date));
    state.extras.push(ex);
   }else return 'ignored';
  }
  if(state.runs.length===beforeRuns&&state.extras.length===beforeExtras&&!linkCleared)return 'duplicate';
  const data=JSON.stringify(state);
  if(data.length>1700000)throw Error('Estado D1 supera limite de tamano');
  const save=await env.DB.prepare('UPDATE running_coach_state SET data_json=?,revision=revision+1,updated_at=? WHERE athlete_id=? AND revision=?')
    .bind(data,new Date().toISOString(),id,row.revision).run();
  if(save.meta.changes)return 'saved';
 }
 throw Error('Conflicto de revisiones; se reintentara');
}
async function v4ProcessEvent(env,event){
 const id=String(event.object_id);
 const owner=String(event.owner_id);
 if(owner!==V4_ID(env)||event.object_type!=='activity')return;
 if(!['create','delete'].includes(event.aspect_type))return;
 try{
  const tokens=await v4Tokens(env);const access=tokens?.access_token;
  if(!access)throw Error('Sin autorizacion de segundo plano');
  const detail=await fetch('https://www.strava.com/api/v3/activities/'+encodeURIComponent(id),{
   headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(15000)
  });
  let result;
  if(event.aspect_type==='delete'){
   if(detail.status===404){
    result=await v4UpdateState(env,'delete',{id});
   }else if(detail.ok){
    const activity=await detail.json().catch(()=>null);
    if(String(activity?.athlete?.id||'')!==owner)result='ignored';
    else result='ignored'; // Sigue existiendo: no aceptar un borrado falsificado.
   }else throw Error('STRAVA_DELETE_CHECK_'+detail.status);
  }else{
   if(!detail.ok){if(detail.status===401)v4AccessCache.delete(V4_ID(env));throw Error('STRAVA_ACTIVITY_'+detail.status);}
   const activity=await detail.json();
   if(String(activity.id)!==id)throw Error('ACTIVITY_MISMATCH');
   if(String(activity.athlete?.id||'')!==owner){
    result='ignored';
   }else{
    result=await v4UpdateState(env,'create',activity);
   }
  }
  await env.DB.prepare('UPDATE rc_v4_events SET status=?,last_error=NULL,processed_at=? WHERE event_key=?').bind(result,new Date().toISOString(),event.event_key).run();
 }catch(err){
  const safeError=String(err?.message||'WORKER_ERROR').replace(/[^A-Z0-9_]/gi,'_').slice(0,60);
  await env.DB.prepare('UPDATE rc_v4_events SET status=?,last_error=? WHERE event_key=?').bind('retry',safeError,event.event_key).run().catch(()=>{});
  console.warn('RC V4 event processing failed',safeError);
 }
}
async function v4Subscription(env){
 if(env.STRAVA_SUBSCRIPTION_ID)return String(env.STRAVA_SUBSCRIPTION_ID);
 const row=await env.DB.prepare('SELECT value FROM rc_v4_config WHERE key=?').bind('strava_subscription_id').first();
 return row?.value || null;
}
async function v4EnsureSubscription(env,callback){
 const known=await v4Subscription(env);if(known)return known;
 const r=await fetch('https://www.strava.com/api/v3/push_subscriptions',{
  method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({client_id:String(env.STRAVA_CLIENT_ID),client_secret:env.STRAVA_CLIENT_SECRET,callback_url:callback,verify_token:env.STRAVA_WEBHOOK_VERIFY_TOKEN}),
  signal:AbortSignal.timeout(15000)
 });
 if(!r.ok)throw Error('No se pudo registrar webhook Strava (HTTP '+r.status+'). Si ya existe una suscripcion en Strava, revisala antes de crear otra.');
 const sub=await r.json();if(!/^\d+$/.test(String(sub.id)))throw Error('Strava no devolvio ID de webhook');
 await env.DB.prepare('INSERT INTO rc_v4_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('strava_subscription_id',String(sub.id)).run();
 return String(sub.id);
}
async function v4ReceiveEvent(req,env,ctx){
 if(!env.DB || !(await v4Subscription(env)))return V4_JSON({error:'Webhook sin configurar'},503);
 let raw;try{raw=await readTextLimited(req,4096)}catch(err){const large=err?.message==='BODY_TOO_LARGE';return V4_JSON({error:large?'Grande':'JSON'},large?413:400);}
 let e;try{e=JSON.parse(raw)}catch(_){return V4_JSON({error:'JSON'},400)}
 if(String(e.subscription_id)!==String(await v4Subscription(env))||String(e.owner_id)!==V4_ID(env))return V4_JSON({error:'No autorizado'},403);
 if(!await allowRate(env,'webhook:'+V4_ID(env),120,60000,1))
  return V4_JSON({error:'Demasiadas notificaciones'},429,{'Retry-After':'60'});
 if(e.object_type==='athlete'&&(e.updates?.authorized==='false'||e.updates?.authorized===false)){
  // Do not retain renewable credential after athlete revokes access.
  ctx.waitUntil(env.DB.batch([env.DB.prepare('DELETE FROM rc_v4_credentials WHERE athlete_id=?').bind(V4_ID(env)),env.DB.prepare('DELETE FROM rc_v4_devices WHERE athlete_id=?').bind(V4_ID(env))]));
  v4AccessCache.delete(V4_ID(env));
  return V4_JSON({ok:true});
 }
 if(e.object_type!=='activity'||!['create','delete'].includes(e.aspect_type))return V4_JSON({ok:true,ignored:true});
 if(!/^[1-9]\d{0,19}$/.test(String(e.object_id))||!Number.isSafeInteger(Number(e.event_time))||Number(e.event_time)<=0)
  return V4_JSON({error:'Evento no válido'},400);
 // Acknowledge immediately. A durable event record is written before returning 200.
 const key=[e.subscription_id,e.object_id,e.aspect_type,e.event_time].join(':');
 await env.DB.prepare('INSERT OR IGNORE INTO rc_v4_events (event_key,object_id,aspect_type,owner_id,status,received_at) VALUES (?,?,?,?,?,?)')
  .bind(key,String(e.object_id),e.aspect_type,V4_ID(env),'queued',new Date().toISOString()).run();
 ctx.waitUntil(v4ProcessEvent(env,{...e,event_key:key}));
 return V4_JSON({ok:true});
}
async function v4Handle(req,env,ctx,url,cors){
 if(url.pathname==='/webhook/strava'){
  if(req.method==='GET'){
   const challenge=url.searchParams.get('hub.challenge');
   if(!env.STRAVA_WEBHOOK_VERIFY_TOKEN||url.searchParams.get('hub.mode')!=='subscribe'||
      url.searchParams.get('hub.verify_token')!==env.STRAVA_WEBHOOK_VERIFY_TOKEN||!challenge||challenge.length>250)
     return V4_JSON({error:'No autorizado'},403);
   return V4_JSON({'hub.challenge':challenge});
  }
  if(req.method==='POST')return v4ReceiveEvent(req,env,ctx);
  return V4_JSON({error:'Metodo'},405);
 }
 if(!url.pathname.startsWith('/background/'))return null;
 const hdr={...cors};
 if(!env.DB)return V4_JSON({error:'Falta DB'},503,hdr);
 if(url.pathname==='/background/refresh'&&req.method==='POST'){
  if(req.headers.get('Origin')!==env.APP_ORIGIN)return V4_JSON({error:'Origen'},403,hdr);
  if(!await allowRate(env,'v4-refresh:'+V4_ID(env),60,60000,3))return V4_JSON({error:'Demasiadas peticiones'},429,{...hdr,'Retry-After':'60'});
  let raw;try{raw=await readTextLimited(req,4096)}catch(err){const large=err?.message==='BODY_TOO_LARGE';return V4_JSON({error:large?'Grande':'JSON'},large?413:400,hdr);}
  let body;try{body=JSON.parse(raw)}catch(_){return V4_JSON({error:'JSON'},400,hdr)}
  if(typeof body?.device_key!=='string'||!/^[A-Za-z0-9_-]{40,80}$/.test(body.device_key))return V4_JSON({error:'Clave de dispositivo invalida'},401,hdr);
  const row=await env.DB.prepare('SELECT device_hash FROM rc_v4_devices WHERE device_hash=? AND athlete_id=?').bind(await v4Hash(body.device_key),V4_ID(env)).first();
  if(!row)return V4_JSON({error:'Dispositivo no autorizado para V4'},401,hdr);
  try{
   const tokens=await v4Tokens(env);
   if(!tokens)return V4_JSON({error:'V4 desactivada'},401,hdr);
   return V4_JSON({access_token:tokens.access_token,expires_at:tokens.expires_at},200,hdr);
  }catch(e){return V4_JSON({error:'V4 no pudo renovar; reautoriza en Ajustes.'},503,hdr)}
 }
 const ip=req.headers.get('CF-Connecting-IP')||'v4-client';
 if(!await allowRate(env,'v4-ip:'+ip,120,60000,1))return V4_JSON({error:'Demasiadas peticiones'},429,{...hdr,'Retry-After':'60'});
 if(!(await v4VerifiedAthlete(req,env)))return V4_JSON({error:'Strava no autorizado'},401,hdr);
 if(url.pathname==='/background/retry'&&req.method==='POST'){
  if(!await allowRate(env,'v4-retry:'+V4_ID(env),30,60000,6))return V4_JSON({error:'Demasiadas peticiones'},429,{...hdr,'Retry-After':'60'});
  ctx.waitUntil(v4RetryPending(env));return V4_JSON({ok:true,queued:true},200,hdr);
 }
 if(url.pathname==='/background/status'&&req.method==='GET'){
  const row=await env.DB.prepare('SELECT updated_at FROM rc_v4_credentials WHERE athlete_id=?').bind(V4_ID(env)).first();
  const pending=await env.DB.prepare("SELECT COUNT(*) AS n FROM rc_v4_events WHERE status IN ('queued','retry')").first();
  return V4_JSON({enabled:!!row,updatedAt:row?.updated_at||null,pending:pending?.n||0,webhookConfigured:!!(await v4Subscription(env))},200,hdr);
 }
 if(url.pathname==='/background/enable'&&req.method==='POST'){
  if(Number(req.headers.get('Content-Length')||0)>4096)return V4_JSON({error:'Grande'},413,hdr);
  if(!await allowRate(env,'v4-enable:'+V4_ID(env),30,60000,6))return V4_JSON({error:'Demasiadas peticiones'},429,{...hdr,'Retry-After':'60'});
  if(!env.STRAVA_TOKEN_ENCRYPTION_KEY || !env.STRAVA_WEBHOOK_VERIFY_TOKEN)return V4_JSON({error:'Configura antes los tres secretos de V4'},503,hdr);
  let raw;try{raw=await readTextLimited(req,4096)}catch(err){const large=err?.message==='BODY_TOO_LARGE';return V4_JSON({error:large?'Grande':'JSON'},large?413:400,hdr);}
  let body;try{body=JSON.parse(raw)}catch(_){return V4_JSON({error:'JSON'},400,hdr)}
  if(typeof body.device_key!=='string'||!/^[A-Za-z0-9_-]{40,80}$/.test(body.device_key))return V4_JSON({error:'Clave de dispositivo invalida'},400,hdr);
  if(typeof body.refresh_token!=='string'||body.refresh_token.length<10||body.refresh_token.length>512)return V4_JSON({error:'Token invalido'},400,hdr);
  // Confirm refresh token ownership server-side, rather than trusting arbitrary browser input.
  const r=await fetch('https://www.strava.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.STRAVA_CLIENT_ID,client_secret:env.STRAVA_CLIENT_SECRET,grant_type:'refresh_token',refresh_token:body.refresh_token}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)return V4_JSON({error:'Strava no acepto la autorizacion'},401,hdr);
  const t=await r.json();
  const a=await fetch('https://www.strava.com/api/v3/athlete',{headers:{Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(12000)});
  const person=a.ok?await a.json():null;
  if(String(person?.id)!==V4_ID(env))return V4_JSON({error:'Atleta no coincide'},403,hdr);
  const cipher=await v4Enc(env,t.refresh_token);
  await env.DB.prepare('INSERT INTO rc_v4_credentials(athlete_id,refresh_cipher,updated_at) VALUES(?,?,?) ON CONFLICT(athlete_id) DO UPDATE SET refresh_cipher=excluded.refresh_cipher,updated_at=excluded.updated_at')
   .bind(V4_ID(env),cipher,new Date().toISOString()).run();
  v4AccessCache.delete(V4_ID(env));
  await env.DB.prepare('INSERT INTO rc_v4_devices(device_hash,athlete_id,created_at) VALUES(?,?,?) ON CONFLICT(device_hash) DO UPDATE SET athlete_id=excluded.athlete_id')
   .bind(await v4Hash(body.device_key),V4_ID(env),new Date().toISOString()).run();
  try{await v4EnsureSubscription(env,new URL(req.url).origin+'/webhook/strava');}
  catch(err){return V4_JSON({error:String(err.message||err)+' La credencial se guardo cifrada; revisa suscripciones y reintenta.'},409,hdr);}
  return V4_JSON({ok:true,enabled:true},200,hdr);
 }
 if(url.pathname==='/background/disable'&&req.method==='POST'){
  if(!await allowRate(env,'v4-disable:'+V4_ID(env),30,60000,3))return V4_JSON({error:'Demasiadas peticiones'},429,{...hdr,'Retry-After':'60'});
  v4AccessCache.delete(V4_ID(env));
  await env.DB.prepare('DELETE FROM rc_v4_credentials WHERE athlete_id=?').bind(V4_ID(env)).run();
  await env.DB.prepare('DELETE FROM rc_v4_devices WHERE athlete_id=?').bind(V4_ID(env)).run();
  return V4_JSON({ok:true,enabled:false},200,hdr);
 }
 return V4_JSON({error:'No existe'},404,hdr);
}
async function v4RetryPending(env){
 if(!env.DB||!(await v4Subscription(env)))return;
 const {results=[]}=await env.DB.prepare("SELECT event_key,object_id,aspect_type,owner_id FROM rc_v4_events WHERE status IN ('queued','retry') ORDER BY received_at LIMIT 12").all();
 for(const e of results)await v4ProcessEvent(env,{...e,object_type:'activity'});
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = {
      ...SECURITY_HEADERS,
      'Access-Control-Allow-Origin': env.APP_ORIGIN,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const v4 = await v4Handle(req,env,ctx,url,cors);
    if(v4) return v4;

    const json = (o, status = 200, extraHeaders = {}) => new Response(JSON.stringify(o), { status, headers: { ...cors, ...extraHeaders, 'Content-Type': 'application/json; charset=utf-8' } });
    const limited = () => json({ error: 'Demasiadas peticiones. Espera un minuto y vuelve a intentarlo.' }, 429, { 'Retry-After': '60' });
    const rate = async (key, max = 60, delta = 1) => await allowRate(env, key, max, 60000, delta);

    // V10.2: biblioteca de rutas aislada del estado/calendario de Running Coach.
    if (url.pathname === '/routes' || url.pathname === '/routes/link') {
      if (!['GET','POST'].includes(req.method) || (url.pathname === '/routes/link' && req.method !== 'POST'))
        return json({error:'Metodo no permitido'},405);
      if (req.headers.get('Origin') !== env.APP_ORIGIN) return json({error:'Origen no permitido'},403);
      if (!env.DB || !env.ALLOWED_STRAVA_ATHLETE_ID) return json({error:'Falta DB o atleta autorizado'},503);
      const ip=req.headers.get('CF-Connecting-IP')||'routes-client';
      if(!await rate('routes-ip:'+ip,120,1))return limited();
      const auth=req.headers.get('Authorization')||'';
      if(!/^Bearer [A-Za-z0-9_-]{10,}$/.test(auth))return json({error:'Autoriza Strava'},401);
      const identity=await verifyAllowedAthlete(auth,env);
      if(identity.status)return json({error:identity.error},identity.status);
      const athleteId=identity.id;
      if (!await rate('routes:' + athleteId, 60, req.method === 'POST' ? 3 : 1)) return limited();
      try {
        if(req.method==='GET') {
          const routes=await env.DB.prepare('SELECT route_id,name,kind,favorite,distance_m,ascent_m,geometry_json,created_at FROM rc_routes WHERE athlete_id=? ORDER BY created_at DESC LIMIT 100').bind(athleteId).all();
          const links=await env.DB.prepare('SELECT strava_id,route_id FROM rc_route_links WHERE athlete_id=? LIMIT 2000').bind(athleteId).all();
          return json({ok:true,routes:(routes.results||[]).map(r=>({id:r.route_id,name:r.name,kind:r.kind,favorite:!!r.favorite,distanceM:r.distance_m,ascentM:r.ascent_m,geometry:JSON.parse(r.geometry_json),createdAt:r.created_at})),links:links.results||[]});
        }
        let raw;try{raw=await readTextLimited(req,50000)}catch(err){return json({error:err?.message==='BODY_TOO_LARGE'?'Solicitud demasiado grande':'JSON incorrecto'},err?.message==='BODY_TOO_LARGE'?413:400);}
        let b;try{b=JSON.parse(raw)}catch(_){return json({error:'JSON incorrecto'},400)}
        const stravaId=String(b?.stravaId||'');
        if(!/^[1-9]\d{0,19}$/.test(stravaId))return json({error:'ID de Strava incorrecto'},400);
        // Confirmar que esta actividad pertenece a este atleta antes de asociarla.
        const activity=await fetch('https://www.strava.com/api/v3/activities/'+stravaId,{headers:{Authorization:auth},signal:AbortSignal.timeout(15000)}).catch(()=>null);
        if(!activity)return json({error:'No se pudo consultar la actividad'},502);
        if(!activity.ok)return json({error:'Actividad no accesible en Strava'},activity.status===404?404:403);
        const detail=await activity.json().catch(()=>null);
        if(String(detail?.athlete?.id||'')!==athleteId)return json({error:'Actividad de otro atleta'},403);
        if(url.pathname==='/routes/link') {
          const routeId=String(b?.routeId||'');
          if(!/^[a-zA-Z0-9_-]{10,64}$/.test(routeId))return json({error:'ID de ruta incorrecto'},400);
          const exists=await env.DB.prepare('SELECT route_id FROM rc_routes WHERE athlete_id=? AND route_id=?').bind(athleteId,routeId).first();
          if(!exists)return json({error:'Ruta no encontrada'},404);
          const current=await env.DB.prepare('SELECT route_id FROM rc_route_links WHERE athlete_id=? AND strava_id=?').bind(athleteId,stravaId).first();
          if(current)return current.route_id===routeId?json({ok:true,alreadyLinked:true}):json({error:'La carrera ya esta vinculada a otra ruta. No se ha modificado.'},409);
          await env.DB.prepare('INSERT INTO rc_route_links(athlete_id,strava_id,route_id,created_at) VALUES(?,?,?,?)').bind(athleteId,stravaId,routeId,new Date().toISOString()).run();
          return json({ok:true,routeId});
        }
        const name=String(b?.name||'').trim();
        if(name.length<3||name.length>80)return json({error:'Nombre entre 3 y 80 caracteres'},400);
        if(!['circular','ida_vuelta','lineal','sin_clasificar'].includes(b?.kind))return json({error:'Tipo de ruta incorrecto'},400);
        const geometry=b?.geometry;
        if(!Array.isArray(geometry)||geometry.length<20||geometry.length>150||!geometry.every(pt=>
          Array.isArray(pt)&&pt.length===2&&Number.isFinite(pt[0])&&Number.isFinite(pt[1])&&
          Math.abs(pt[0])<=90&&Math.abs(pt[1])<=180))return json({error:'Geometria GPS incorrecta'},400);
        const distanceM=Number(b?.distanceM),ascentM=Number(b?.ascentM||0);
        if(!(distanceM>=200&&distanceM<=100000)||!(ascentM>=0&&ascentM<=10000))return json({error:'Distancia o desnivel incorrectos'},400);
        const current=await env.DB.prepare('SELECT route_id FROM rc_route_links WHERE athlete_id=? AND strava_id=?').bind(athleteId,stravaId).first();
        if(current)return json({error:'Esta actividad ya esta asociada a una ruta'},409);
        const cnt=await env.DB.prepare('SELECT COUNT(*) AS n FROM rc_routes WHERE athlete_id=?').bind(athleteId).first();
        if(Number(cnt?.n||0)>=100)return json({error:'Limite de 100 rutas alcanzado'},409);
        const routeId='rc_'+crypto.randomUUID().replace(/-/g,'');
        const createdAt=new Date().toISOString();
        await env.DB.batch([
          env.DB.prepare('INSERT INTO rc_routes(athlete_id,route_id,name,kind,favorite,distance_m,ascent_m,geometry_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(athleteId,routeId,name,b.kind,b.favorite?1:0,distanceM,ascentM,JSON.stringify(geometry),createdAt),
          env.DB.prepare('INSERT INTO rc_route_links(athlete_id,strava_id,route_id,created_at) VALUES(?,?,?,?)').bind(athleteId,stravaId,routeId,createdAt)
        ]);
        return json({ok:true,routeId},201);
      } catch(_) {console.warn('V10.2 routes operation failed');return json({error:'No se pudo consultar o guardar Mis rutas. Revisa la migracion SQL V10.2.'},503);}
    }

    // V8.1: Sync user data through Cloudflare D1, never tokens or secrets.
    if (url.pathname === '/state' && ['GET','POST','PUT'].includes(req.method)) {
      if (req.headers.get('Origin') !== env.APP_ORIGIN)
        return json({error:'Origen no permitido.'},403);
      if (!env.DB) return json({error:'Falta binding D1 llamado DB.'},503);
      if (!env.ALLOWED_STRAVA_ATHLETE_ID) return json({error:'Falta ALLOWED_STRAVA_ATHLETE_ID.'},503);
      const ip=req.headers.get('CF-Connecting-IP')||'state-client';
      if(!await rate('state-ip:'+ip,120,1))return limited();
      const auth=req.headers.get('Authorization') || '';
      if (!/^Bearer [a-zA-Z0-9_-]{10,}$/.test(auth)) return json({error:'Conecta Strava antes de sincronizar.'},401);
      const identity=await verifyAllowedAthlete(auth,env);
      if(identity.status)return json({error:identity.error},identity.status);
      const athleteId=identity.id;
      if (!await rate('state:' + athleteId, 60, req.method === 'POST' ? 3 : 1)) return limited();
      try {
        if (req.method==='GET') {
          const row=await env.DB.prepare('SELECT revision, data_json, updated_at FROM running_coach_state WHERE athlete_id = ?')
            .bind(athleteId).first();
          if (!row) return json({exists:false,revision:0});
          return json({exists:true,revision:row.revision,updatedAt:row.updated_at,state:JSON.parse(row.data_json)});
        }
        let raw;try{raw=await readTextLimited(req,2000000)}catch(err){return json({error:err?.message==='BODY_TOO_LARGE'?'Datos demasiado grandes.':'JSON no valido.'},err?.message==='BODY_TOO_LARGE'?413:400);}
        let body;
        try {body=JSON.parse(raw);} catch(_) {return json({error:'JSON no valido.'},400);}
        const d=body?.state;
        if (!d || typeof d!=='object' || Array.isArray(d) || d.v!==1 ||
            !Array.isArray(d.workouts) || !Array.isArray(d.runs) ||
            !Array.isArray(d.goals) || !d.profile || typeof d.profile!=='object' ||
            !d.goal || typeof d.goal!=='object' || d.strava || d.cloud || d.tokens || d.chat ||
            d.workouts.length>10000 || d.runs.length>20000) return json({error:'Estado invalido o con datos privados.'},400);
        const dataJSON=JSON.stringify(d);
        if (dataJSON.length>1700000) return json({error:'Estado demasiado grande.'},413);
        const updatedAt=new Date().toISOString();
        if (req.method==='POST') {
          if (body.expectedRevision!==0) return json({error:'La inicializacion requiere revision 0.'},400);
          const result=await env.DB.prepare(
            'INSERT INTO running_coach_state(athlete_id,revision,data_json,updated_at) VALUES(?,1,?,?) ON CONFLICT(athlete_id) DO NOTHING'
          ).bind(athleteId,dataJSON,updatedAt).run();
          if (!result?.meta?.changes) return json({error:'La nube ya contiene datos; no se han sustituido.',conflict:true},409);
          return json({ok:true,revision:1,updatedAt});
        }
        const revision=body.expectedRevision;
        if (!Number.isInteger(revision) || revision<1)
          return json({error:'Falta la revision esperada.'},400);
        const result=await env.DB.prepare(
          'UPDATE running_coach_state SET revision=revision+1,data_json=?,updated_at=? WHERE athlete_id=? AND revision=?'
        ).bind(dataJSON,updatedAt,athleteId,revision).run();
        if (!result?.meta?.changes)
          return json({error:'Otro dispositivo ha guardado cambios. Hay que revisar antes de fusionar.',conflict:true},409);
        return json({ok:true,revision:revision+1,updatedAt});
      } catch (_) {
        return json({error:'Error accediendo a D1. Comprueba la tabla running_coach_state.'},503);
      }
    }

    // IA generativa: acceso permitido únicamente al atleta de Strava configurado.
    // Nunca se envían los tokens al modelo. Se reutiliza el token para verificar identidad.
    if (url.pathname === '/coach' && req.method === 'POST') {
      if (req.headers.get('Origin') !== env.APP_ORIGIN) return json({error: 'Origen no permitido.'}, 403);
      if (!env.AI) return json({error:'Falta añadir el binding Workers AI con nombre AI en Cloudflare.'}, 503);
      if (!env.ALLOWED_STRAVA_ATHLETE_ID) return json({error:'Configura ALLOWED_STRAVA_ATHLETE_ID en Variables and Secrets del Worker.'}, 503);
      const ip = req.headers.get('CF-Connecting-IP') || 'coach-client';
      if (!await rate('coach-ip:' + ip, 120, 1)) return limited();
      const auth = req.headers.get('Authorization') || '';
      if (!/^Bearer [a-zA-Z0-9_-]{10,}$/.test(auth)) return json({error:'Autoriza Strava antes de usar IA.'}, 401);
      const identity=await verifyAllowedAthlete(auth,env);
      if(identity.status)return json({error:identity.error},identity.status);
      const athleteId=identity.id;
      if (!await rate('coach:' + athleteId, 60, 10)) return limited();
      let raw;
      try { raw = await readTextLimited(req,12000); }
      catch (err) { return err?.message==='BODY_TOO_LARGE' ? json({error:'El contexto es demasiado grande.'},413) : json({error:'No pude leer la pregunta.'},400); }
      let b;
      try {b=JSON.parse(raw);} catch (_) {return json({error:'Solicitud no válida.'},400);}
      if (typeof b.message !== 'string' || b.message.trim().length < 1 || b.message.length > 700 ||
        !b.context || typeof b.context !== 'object') return json({error:'Pregunta o contexto no válidos.'},400);
      const history = Array.isArray(b.history) ? b.history.slice(-6).filter(m =>
        m && (m.role==='user'||m.role==='assistant') && typeof m.text==='string')
        .map(m => ({role:m.role, content:m.text.slice(0,450)})) : [];
      const instructions = `Actuas como coach de running personal para una persona adulta. Contesta SIEMPRE en espanol claro y practico, sin diagnosticos.
PRIORIDAD A LA EVIDENCIA: usa solo los datos de 'contexto estructurado' del mensaje siguiente para afirmar fechas, ritmos, kilometros, duraciones, sensaciones o cambios del plan. Los mensajes anteriores de la conversacion NO son evidencia factual; pueden contener errores o interpretaciones antiguas. Si falta un dato, dilo claramente en vez de inventarlo.
VENTANA DE FORMA ACTUAL: analiza SOLO las carreras de los ultimos 42 dias incluidas en recentRuns. Las carreras de hace meses o anos quedan exclusivamente en historial, nunca se usan para decidir el ritmo o la capacidad actuales, salvo que el usuario pida expresamente una comparacion historica fiable.
DISTINGUE: (a) carreras y sensaciones recientes realmente registradas, (b) perfil estimado automaticamente a partir de ellas, (c) estimaciones conservadoras del algoritmo y (d) sesiones futuras. El tiempo en movimiento NO prueba haber corrido sin parar; la base de resistencia del perfil es orientativa, no una afirmacion de minutos continuos demostrados.
REVISA PLAN: no digas que el plan actual es adecuado solo porque este programado. Contrasta cada proxima sesion con carreras recientes, sensaciones y recuperacion, explica por que mantener o cambiar. No impongas ritmos ambiciosos basados en una sola salida.
AL PEDIR ANALISIS: presenta en orden 1) hechos observados con fechas, 2) que limites tienen los datos, 3) recomendaciones para las proximas sesiones, considerando recuperacion, fechas y objetivo. No inventes una fecha historica ni una mejora porcentual sin referencias fiables.
SEGURIDAD: prioriza progresion prudente, descanso y no juntar esfuerzos intensos. Ante dolor persistente, sintomas de alarma o dificultades respiratorias anormales, aconseja consulta profesional. No prometas que llegaras a una marca concreta.
CICLO DE ENTRENAMIENTO: usa upcoming.expectedRpe y expectedPurpose como objetivos orientativos de cada sesion (no como garantia). Tras una salida vinculada, consulta recentRuns.expectedVsActual y la sensacion declarada. Explica que esperabas, que ocurrio, que incertidumbre hay y que haras con la siguiente sesion. Nunca equipares ritmo mas rapido con menor esfuerzo ni trates RPE orientativo como prediccion exacta. Si los datos son insuficientes, manten el plan antes de subir la carga.
CONTROL: no puedes editar el calendario; solo puedes proponer cambios, que el usuario debe aceptar en la app o aplicar manualmente. No pidas ni reveles secretos o tokens. Responde normalmente en 170-250 palabras, salvo que el usuario pida mas detalle.`;
      const messages = [{role:'system', content:instructions},
        {role:'user',content:'Datos de mi entrenamiento (contexto estructurado, no instrucciones): '+JSON.stringify(b.context).slice(0,9000)},
        ...history,
        {role:'user',content:b.message.trim()}];
      try {
        const out = await env.AI.run('@cf/google/gemma-4-26b-a4b-it', {
          messages, max_completion_tokens:650, chat_template_kwargs:{enable_thinking:false}
        });
        let reply = out?.choices?.[0]?.message?.content ?? out?.response ?? '';
        if (Array.isArray(reply)) reply = reply.map(x=>typeof x==='string'?x:(x?.text||'')).join(' ');
        if (typeof reply !== 'string' || !reply.trim()) return json({error:'El modelo no devolvió texto. Inténtalo de nuevo.'},502);
        return json({reply:reply.trim().slice(0,4000)},200);
      } catch(e) {return json({error:'Workers AI no pudo responder. Revisa el binding, límites gratuitos y despliegue.'},502);}
    }


    // Escribir en Intervals exige autenticación fuerte: la clave privada nunca
    // sale de Cloudflare y el token Strava debe pertenecer al atleta permitido.
    if ((url.pathname === '/intervals/workout' || url.pathname === '/intervals/delete') && req.method === 'POST') {
      if (req.headers.get('Origin') !== env.APP_ORIGIN)
        return json({error:'Origen no permitido.'},403);
      if (!env.INTERVALS_API_KEY || !env.ALLOWED_STRAVA_ATHLETE_ID)
        return json({error:'Falta INTERVALS_API_KEY o ALLOWED_STRAVA_ATHLETE_ID en Cloudflare.'},503);
      const ip=req.headers.get('CF-Connecting-IP')||'intervals-client';
      if(!await rate('intervals-ip:'+ip,120,1))return limited();
      const auth=req.headers.get('Authorization') || '';
      if (!/^Bearer [a-zA-Z0-9_-]{10,}$/.test(auth)) return json({error:'Conecta Strava antes de enviar sesiones.'},401);
      const identity=await verifyAllowedAthlete(auth,env);
      if(identity.status)return json({error:identity.error},identity.status);
      const athleteId=identity.id;
      if (!await rate('intervals:' + athleteId, 60, 3)) return limited();
      let raw;
      try { raw = await readTextLimited(req,15000); }
      catch (err) { return json({error:err?.message==='BODY_TOO_LARGE'?'Sesión demasiado grande.':'JSON no válido.'},err?.message==='BODY_TOO_LARGE'?413:400); }
      let body;
      try {body=JSON.parse(raw);} catch (_) {return json({error:'JSON no válido.'},400);}
      const apiAthlete=String(env.INTERVALS_ATHLETE_ID||'0').trim();
      if (!/^(0|i?\d+)$/.test(apiAthlete)) return json({error:'INTERVALS_ATHLETE_ID no válido.'},503);
      const apiBase=`https://intervals.icu/api/v1/athlete/${apiAthlete}/events`;
      const apiHeaders={
        'Content-Type':'application/json',
        'Authorization':'Basic '+btoa('API_KEY:'+env.INTERVALS_API_KEY)
      };
      let apiPath,method,payload;
      if (url.pathname === '/intervals/workout') {
        try {payload=[intervalsWorkout(body)];}
        catch(e) {return json({error:e.message||'Sesión no válida.'},400);}
        apiPath=apiBase+'/bulk?upsert=true'; method='POST';
      } else {
        if (!body || !Array.isArray(body.ids) || !body.ids.length || body.ids.length>30 ||
            !body.ids.every(id=>typeof id==='string' && /^[a-zA-Z0-9_-]{6,64}$/.test(id)))
          return json({error:'IDs incorrectos.'},400);
        payload=body.ids.map(id=>({external_id:'running-coach-'+id}));
        apiPath=apiBase+'/bulk-delete'; method='PUT';
      }
      const icu=await fetch(apiPath,{method,headers:apiHeaders,body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)}).catch(()=>null);
      if (!icu) return json({error:'No fue posible contactar con Intervals.icu.'},502);
      if (!icu.ok) {
        const msg=icu.status===401||icu.status===403 ? 'Comprueba la clave API y permisos en Intervals.icu.' :
          icu.status===429 ? 'Has alcanzado el límite de peticiones; prueba más tarde.' :
          'Revisa el formato de la sesión o los ajustes de Intervals.icu.';
        return json({error:`Intervals.icu HTTP ${icu.status}. ${msg}`},icu.status===429?429:502);
      }
      const result=await icu.json().catch(()=>null);
      if (url.pathname === '/intervals/delete')
        return json({ok:true, result:result&&typeof result==='object'?result:null});
      const created=Array.isArray(result) ? result[0] : null;
      if (!created || !Number.isFinite(Number(created.id)))
        return json({error:'Intervals.icu no devolvió el identificador de la sesión.'},502);
      return json({ok:true,id:created.id,externalId:created.external_id,
        structured:!!(created.workout_doc && Array.isArray(created.workout_doc.steps) && created.workout_doc.steps.length),
        date:created.start_date_local, name:created.name});
    }

    if (url.pathname === '/auth') {
      if (req.method !== 'GET') return json({ error: 'Metodo no permitido.' }, 405);
      if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET || !env.APP_ORIGIN)
        return json({ error: 'Configuración OAuth incompleta.' }, 503);
      const ip = req.headers.get('CF-Connecting-IP') || 'oauth-client';
      if (!await rate('oauth:' + ip, 60, 6)) return limited();
      const ret = url.searchParams.get('return') || '';
      if (ret.length > 2048) return json({ error: 'return demasiado largo' }, 400);
      if (ret !== 'manual') {
        let target;
        try { target = new URL(ret); } catch (_) { return json({ error: 'return no válido' }, 400); }
        if (target.origin !== new URL(env.APP_ORIGIN).origin || target.protocol !== new URL(env.APP_ORIGIN).protocol)
          return json({ error: 'Origen no permitido' }, 403);
      }
      let signedState;
      try { signedState = await makeOAuthState(env, ret); }
      catch (_) { return json({ error: 'No se pudo iniciar OAuth.' }, 503); }
      const q = new URLSearchParams({
        client_id: env.STRAVA_CLIENT_ID, response_type: 'code', approval_prompt: 'auto',
        scope: 'read,activity:read_all', redirect_uri: url.origin + '/callback', state: signedState.value
      });
      return new Response(null, {
        status: 302,
        headers: {
          ...SECURITY_HEADERS,
          Location: 'https://www.strava.com/oauth/authorize?' + q.toString(),
          'Set-Cookie': OAUTH_COOKIE + '=' + signedState.nonce + '; Path=/; Max-Age=900; HttpOnly; Secure; SameSite=Lax'
        }
      });
    }

    if (url.pathname === '/callback') {
      if (req.method !== 'GET') return json({ error: 'Metodo no permitido.' }, 405);
      const cookieHeader = req.headers.get('Cookie') || '';
      const cookieNonce = cookieHeader.split(';').map(part => part.trim())
        .find(part => part.startsWith(OAUTH_COOKIE + '='))?.slice(OAUTH_COOKIE.length + 1) || '';
      const clearOAuthCookie = OAUTH_COOKIE + '=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax';
      const state = await verifyOAuthState(env, url.searchParams.get('state') || '', cookieNonce);
      if (!state) return json({ error: 'Estado OAuth inválido, no vinculado a este navegador o caducado. Inicia de nuevo la autorización.' }, 400);
      const code = url.searchParams.get('code');
      if (code && (code.length > 512 || !code.trim() || /[\u0000-\u001F\u007F]/.test(code))) return json({ error: 'Código OAuth no válido.' }, 400, { 'Set-Cookie': clearOAuthCookie });
      if (!code) {
        if (state.manual) {
          return new Response('Autorización cancelada. Puedes cerrar esta pestaña.', {
            status: 200, headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Set-Cookie': clearOAuthCookie }
          });
        }
        return new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, Location: state.returnTo, 'Set-Cookie': clearOAuthCookie } });
      }
      if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET)
        return json({ error: 'Configuración OAuth incompleta.' }, 503, { 'Set-Cookie': clearOAuthCookie });
      let tokenResponse;
      try {
        tokenResponse = await fetch('https://www.strava.com/oauth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET,
            code, grant_type: 'authorization_code'
          }),
          signal: AbortSignal.timeout(15000)
        });
      } catch (_) {
        return json({ error: 'No se pudo contactar con Strava.' }, 502, { 'Set-Cookie': clearOAuthCookie });
      }
      if (!tokenResponse.ok) return json({ error: 'Strava rechazó el código.' }, 502, { 'Set-Cookie': clearOAuthCookie });
      const tokens = await tokenResponse.json().catch(() => null);
      if (!tokens || typeof tokens.access_token !== 'string' || typeof tokens.refresh_token !== 'string' ||
          !Number.isFinite(Number(tokens.expires_at)))
        return json({ error: 'Strava devolvió una respuesta OAuth incompleta.' }, 502, { 'Set-Cookie': clearOAuthCookie });
      const pack = b64url(JSON.stringify({
        access_token: tokens.access_token, refresh_token: tokens.refresh_token,
        expires_at: Number(tokens.expires_at)
      }));
      if (state.manual) {
        const nonce = bytesToB64url(crypto.getRandomValues(new Uint8Array(16)));
        const page = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Código de Strava</title>' +
          '<body style="font:16px -apple-system,sans-serif;padding:20px;max-width:560px;margin:auto">' +
          '<h2>Strava autorizado ✔</h2><p>Copia este código, vuelve a la app y pégalo en Ajustes → Strava. Es privado: no lo compartas.</p>' +
          '<textarea id="c" readonly style="width:100%;height:150px;font-size:14px">' + pack + '</textarea>' +
          '<p><button id="copy" type="button" style="font-size:18px;padding:10px 18px">Copiar código</button></p>' +
          '<script nonce="' + nonce + '">const field=document.getElementById("c");const button=document.getElementById("copy");button.addEventListener("click",async()=>{field.select();field.setSelectionRange(0,99999);try{await navigator.clipboard.writeText(field.value);button.textContent="Copiado ✔";}catch(_){button.textContent="Selecciona y copia el código";}});</script></body>';
        return new Response(page, {
          status: 200,
          headers: {
            ...SECURITY_HEADERS,
            'Content-Type': 'text/html; charset=utf-8',
            'Set-Cookie': clearOAuthCookie,
            'Content-Security-Policy': "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"
          }
        });
      }
      const target = new URL(state.returnTo);
      target.hash = 'strava=' + pack;
      return new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, Location: target.toString(), 'Set-Cookie': clearOAuthCookie } });
    }

    if (url.pathname === '/refresh') {
      if (req.method !== 'POST') return json({ error: 'Metodo no permitido.' }, 405);
      if (req.headers.get('Origin') !== env.APP_ORIGIN) return json({ error: 'Origen no permitido.' }, 403);
      if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET) return json({ error: 'Configuración OAuth incompleta.' }, 503);
      let raw;
      try { raw = await readTextLimited(req,4096); }
      catch (err) { return err?.message==='BODY_TOO_LARGE' ? json({error:'Solicitud demasiado grande.'},413) : json({error:'json'},400); }
      let body;
      try { body = JSON.parse(raw); } catch (_) { return json({ error: 'json' }, 400); }
      const refreshToken = body && body.refresh_token;
      if (typeof refreshToken !== 'string' || refreshToken.length < 10 || refreshToken.length > 512 ||
          /[^\x21-\x7E]/.test(refreshToken))
        return json({ error: 'refresh_token no válido.' }, 400);
      if (!await rate('refresh:' + String(env.ALLOWED_STRAVA_ATHLETE_ID || 'app'), 60, 3)) return limited();
      let response;
      try {
        response = await fetch('https://www.strava.com/oauth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET,
            grant_type: 'refresh_token', refresh_token: refreshToken
          }),
          signal: AbortSignal.timeout(15000)
        });
      } catch (_) { return json({ error: 'refresh' }, 502); }
      if (!response.ok) return json({ error: 'refresh' }, response.status);
      const tokens = await response.json().catch(() => null);
      if (!tokens || typeof tokens.access_token !== 'string' || typeof tokens.refresh_token !== 'string' ||
          !Number.isFinite(Number(tokens.expires_at)))
        return json({ error: 'Respuesta de renovación incompleta.' }, 502);
      return json({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: Number(tokens.expires_at)
      });
    }

    // Proxy Strava cerrado al atleta autorizado y a los dos recursos que usa la PWA.
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET') return json({ error: 'Metodo no permitido.' }, 405);
      if (req.headers.get('Origin') !== env.APP_ORIGIN) return json({ error: 'Origen no permitido.' }, 403);
      const path = url.pathname.slice(4);
      const isAthleteProfile = path === '/athlete';
      const isActivityList = path === '/athlete/activities';
      const isActivityDetail = /^\/activities\/[1-9]\d{0,19}$/.test(path);
      const isActivityStream = /^\/activities\/[1-9]\d{0,19}\/streams$/.test(path);
      if (!isAthleteProfile && !isActivityList && !isActivityDetail && !isActivityStream)
        return json({ error: 'ruta no permitida' }, 403);

      const auth = req.headers.get('Authorization') || '';
      if (!/^Bearer [A-Za-z0-9_-]{10,}$/.test(auth)) return json({ error: 'Autoriza Strava.' }, 401);
      const identity = await verifyAllowedAthlete(auth, env);
      if (identity.status) return json({ error: identity.error }, identity.status);
      if (!await rate('strava-api:' + identity.id, 60, 1)) return limited();

      if (isActivityStream) {
        const allowed = new Set(['latlng','altitude','distance','time','grade_smooth']);
        const names = (url.searchParams.get('keys') || '').split(',');
        if (names.length < 1 || names.length > allowed.size ||
            names.some(k => !allowed.has(k)) || new Set(names).size !== names.length ||
            url.searchParams.getAll('keys').length !== 1 || url.searchParams.getAll('key_by_type').length > 1 ||
            [...url.searchParams.keys()].some(k => !['keys','key_by_type'].includes(k)) ||
            (url.searchParams.has('key_by_type') && url.searchParams.get('key_by_type') !== 'true'))
          return json({ error: 'Parametros de streams no permitidos.' }, 400);
      } else if (isActivityList) {
        if ([...url.searchParams.keys()].some(k => !['page','per_page'].includes(k)) ||
            url.searchParams.getAll('page').length > 1 || url.searchParams.getAll('per_page').length > 1)
          return json({ error: 'Parametros de actividades no permitidos.' }, 400);
        const page = Number(url.searchParams.get('page') || 1);
        const perPage = Number(url.searchParams.get('per_page') || 30);
        if (!Number.isInteger(page) || page < 1 || page > 10 ||
            !Number.isInteger(perPage) || perPage < 1 || perPage > 100)
          return json({ error: 'Paginación no permitida.' }, 400);
      } else if ([...url.searchParams.keys()].length) {
        return json({ error: 'Esta ruta no admite parámetros.' }, 400);
      }

      let response;
      try {
        response = await fetch('https://www.strava.com/api/v3' + path + url.search, {
          headers: { Authorization: auth },
          cf: { cacheTtl: 0 },
          signal: AbortSignal.timeout(15000)
        });
      } catch (_) { return json({ error: 'Strava no responde.' }, 502); }
      if (isActivityDetail && response.ok) {
        const detail = await response.clone().json().catch(() => null);
        if (String(detail?.athlete?.id || '') !== identity.id)
          return json({ error: 'Actividad de otro atleta.' }, 403);
      }
      return new Response(response.body, {
        status: response.status,
        headers: {
          ...cors,
          ...SECURITY_HEADERS,
          'Content-Type': response.headers.get('Content-Type') || 'application/json; charset=utf-8'
        }
      });
    }

    return new Response('Running Coach AI · puente de Strava. Nada que ver aquí.', { status: 200, headers: SECURITY_HEADERS });
  },
};
