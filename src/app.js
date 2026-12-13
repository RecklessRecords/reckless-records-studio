const $ = id => document.getElementById(id);
const read = k => JSON.parse(localStorage.getItem(k) || "[]");
const write = (k,v) => localStorage.setItem(k, JSON.stringify(v));
let shows = read("rr_shows"), articles = read("rr_articles");
let articleEditingId=null;
const todayISO = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
let selectedDate = todayISO();
let plannerViewMode = "day";
shows = shows.map(s => ({...s, date:s.date || selectedDate, duration:Number(s.duration||10)}));
write("rr_shows",shows);
let templates = read("rr_templates");
let studioMediaAssets=[];
let studioMediaCategory="all";
let studioMediaSearch="";
let articleImageObjectUrl=null;
let articleGalleryItems=[];
let articleGalleryNewFiles=[];
let articleGalleryObjectUrls=[];
let mediaPreviewObjectUrl=null;
function page(p){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===p));document.querySelectorAll(".nav").forEach(x=>x.classList.toggle("active",x.dataset.page===p));render();if(p==="music"){renderMusic();loadCloudTracks();}if(p==="livedesk")renderLiveDesk();if(p==="adplanner"){renderAds();loadCommercialAudioAssets();}if(p!=="teammail")stopTeamMailPolling();if(p==="teamdesk")loadTeamDesk();if(p==="teammail")loadTeamMail();if(p==="radiostats")loadRadioAnalytics();if(p==="station")refreshStation();if(p==="lautadmin")initLautAdmin();if(p==="production")renderProduction();if(p==="promo"){renderPromos();loadStudioMediaAssets({silent:true}).then(renderPromoImageOptions);}if(p==="admin")loadAdminModule(activeAdminModule);if(p==="finance")loadFinance();if(p==="jingles"){renderBriefings();loadPrivateJingles();}if(p==="media")loadStudioMediaAssets();if(p==="articles"){loadStudioMediaAssets({silent:true});syncCloudArticles().then(()=>render());}if(p==="automation"){renderAutomationDesk();loadEmergencyAudioAssets();}}
document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>page(b.dataset.page));
document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>page(b.dataset.go));
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

function studioInputDialog({title="Eingabe",message="",placeholder="",value="",choices=null,confirmLabel="BESTÄTIGEN"}={}){
 return new Promise(resolve=>{
  const dialog=$("studioInputDialog"),form=$("studioInputForm"),textInput=$("studioInputText"),select=$("studioInputSelect");
  const cancel=$("studioInputCancel"),submit=$("studioInputSubmit");
  if(!dialog||typeof dialog.showModal!=="function"){
   console.warn("Studio-Eingabedialog ist in dieser Laufzeit nicht verfügbar.");
   resolve(null);return;
  }
  $("studioInputTitle").textContent=title;
  $("studioInputMessage").textContent=message;
  $("studioInputSubmit").textContent=confirmLabel;
  textInput.value=value;
  const hasChoices=Array.isArray(choices);
  textInput.hidden=hasChoices;
  select.hidden=!hasChoices;
  select.replaceChildren();
  if(hasChoices){
   choices.forEach(choice=>{
    const option=document.createElement("option");
    option.value=String(choice.value);
    option.textContent=String(choice.label);
    select.append(option);
   });
   select.disabled=!choices.length;
   submit.disabled=!choices.length;
  }else{
   select.disabled=false;submit.disabled=false;
  }
  let settled=false;
  const finish=result=>{
   if(settled)return;
   settled=true;
   dialog.oncancel=null;
   dialog.onclose=null;
   dialog.close();
   resolve(result);
  };
  form.onsubmit=event=>{
   event.preventDefault();
   const result=hasChoices?select.value:textInput.value.trim();
   if(!result){(hasChoices?select:textInput).focus();return;}
   finish(result);
  };
  cancel.onclick=()=>finish(null);
  dialog.oncancel=event=>{event.preventDefault();finish(null);};
  dialog.onclose=()=>{if(!settled){settled=true;resolve(null);}};
  dialog.showModal();
  (hasChoices?select:textInput).focus();
 });
}

// ---- Supabase authentication (Base44 login removed) ----
const SUPABASE_URL = "https://ydlckcxfrvvbmaoqpnmn.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable__A5G-8CFem0l-rs-zuzZmw_y1P_U1U_";
let supabaseSession = null;
let currentProfile = null;
const studioRoleLabels={management:"Management",admin:"Admin",technik:"Technik",redaktion:"Redaktion",dj:"DJ",besucher:"Besucher",owner:"Management",editor:"Redaktion",viewer:"Besucher"};
const studioRoleLabel=role=>studioRoleLabels[String(role||"viewer").toLowerCase()]||String(role||"viewer");
// Legacy publishing bridge is intentionally disabled during the Supabase migration.
const base44 = null;
function setLoginStatus(message, bad=false){const el=$("loginStatus");if(el){el.textContent=message;el.classList.toggle("error",bad);}}
function revealWorkspace(user, profile){
  $("loginGate").classList.add("login-hidden");
  startIdleMonitor();
  const role=studioRoleLabel(profile?.role);
  $("signedInUser").textContent=((user.user_metadata?.full_name||user.user_metadata?.name||user.email||"SUPABASE USER")+" · "+role).toUpperCase();
  document.querySelector(".shell").classList.remove("auth-locked");
  document.querySelector("footer").classList.remove("auth-locked");
}
async function supabaseRequest(path, options={}){
  const response=await fetch(SUPABASE_URL+path,{...options,headers:{
    apikey:SUPABASE_PUBLISHABLE_KEY,
    "Content-Type":"application/json",
    ...(options.headers||{})
  }});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.msg||data.message||data.error_description||data.error||"Supabase-Anfrage fehlgeschlagen ("+response.status+")");
  return data;
}


function rrDecodeArticleBody(value){
 const raw=String(value||""),match=raw.match(/\n?\[\[RR_ARTICLE_V1:([^\]]+)\]\]$/);
 if(!match)return {body:raw,meta:{}};
 try{return {body:raw.slice(0,match.index).trimEnd(),meta:JSON.parse(decodeURIComponent(match[1]))};}
 catch{return {body:raw,meta:{}};}
}
function rrEncodeArticleBody(article){
 const base=String(article.body||"");
 const meta={
  imageId:article.imageId||"",imagePath:article.imagePath||"",imageName:article.imageName||"",
  gallery:Array.isArray(article.gallery)?article.gallery:[],
  seoTitle:article.seoTitle||"",seoDescription:article.seoDescription||"",
  status:article.status||"Entwurf",publishAt:article.publishAt||""
 };
 return base+"\n[[RR_ARTICLE_V1:"+encodeURIComponent(JSON.stringify(meta))+"]]";
}
function rrArticleSlug(value,id){
 const base=String(value||"artikel").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,72)||"artikel";
 return base+"-"+String(id).slice(0,8);
}
async function syncCloudArticles(markLocalChanges=false){
 if(!supabaseSession?.access_token)return;
 try{
  const local=JSON.parse(localStorage.getItem("rr_articles")||"[]"),now=new Date().toISOString();
  const deletedIds=JSON.parse(localStorage.getItem("rr_deleted_article_ids")||"[]");
  local.forEach(article=>{
   if(!article.id)article.id=crypto.randomUUID();
   if(markLocalChanges||!article.updatedAt)article.updatedAt=now;
  });
  const remote=await supabaseRequest("/rest/v1/articles?select=id,title,slug,category,author,excerpt,body,status,published_at,created_by,created_at,updated_at",{
   headers:{Authorization:"Bearer "+supabaseSession.access_token}
  });
  const map=new Map(local.map(article=>[String(article.id),article]));
  for(const row of remote){
   if(deletedIds.includes(row.id))continue;
   const old=map.get(String(row.id));
   if(!old||Date.parse(row.updated_at||0)>Date.parse(old.updatedAt||old.saved||0)){
    const decoded=rrDecodeArticleBody(row.body);
    map.set(String(row.id),{
     ...decoded.meta,id:row.id,slug:row.slug||"",title:row.title,category:row.category||"News",
     author:row.author||"",excerpt:row.excerpt||"",body:decoded.body,
     status:decoded.meta.status||({review:"Zur Prüfung",published:"Veröffentlicht",archived:"Archiviert"}[row.status]||"Entwurf"),
     publishAt:decoded.meta.publishAt||row.published_at||"",created_by:row.created_by,
     createdAt:row.created_at,updatedAt:row.updated_at,saved:Date.parse(row.updated_at||now)
    });
   }
  }
  for(const id of deletedIds){
   await supabaseRequest("/rest/v1/articles?id=eq."+encodeURIComponent(id),{
    method:"DELETE",headers:{Authorization:"Bearer "+supabaseSession.access_token}
   });
  }
  if(deletedIds.length)localStorage.setItem("rr_deleted_article_ids",JSON.stringify([]));
  const merged=[...map.values()];
  const payload=merged.map(article=>{
   const cloudStatus=article.status==="Zur Prüfung"?"review":article.status==="Veröffentlicht"?"published":"draft";
   return {
    id:article.id,title:article.title,slug:article.slug||rrArticleSlug(article.title,article.id),
    category:article.category||null,author:article.author||null,excerpt:article.excerpt||null,
    body:rrEncodeArticleBody(article),status:cloudStatus,
    published_at:cloudStatus==="published"?(article.publishAt||now):null,
    created_by:article.created_by||supabaseSession.user?.id,
    created_at:article.createdAt||now,updated_at:article.updatedAt||now
   };
  });
  if(payload.length)await supabaseRequest("/rest/v1/articles?on_conflict=id",{
   method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,Prefer:"resolution=merge-duplicates,return=minimal"},
   body:JSON.stringify(payload)
  });
  articles=merged;write("rr_articles",articles);
 }catch(error){console.warn("Cloud-Artikel nicht synchronisiert:",error.message);}
}
function rrDecodeShowNotes(value){
 const raw=String(value||""),match=raw.match(/\n?\[\[(?:RR_SHOW_V2|RR_TRACK_V1):([^\]]+)\]\]$/);
 if(!match)return {notes:raw};
 try{return {...JSON.parse(decodeURIComponent(match[1])),notes:raw.slice(0,match.index).trimEnd()};}
 catch{return {notes:raw};}
}
function rrEncodeShowNotes(show){
 const base=String(show.notes||"");
 const meta={};
 if(show.trackId){meta.trackId=String(show.trackId);meta.trackTitle=show.trackTitle||"";meta.trackArtist=show.trackArtist||"";meta.trackDurationSeconds=show.trackDurationSeconds||null;}
 if(show.mediaPath){meta.mediaPath=String(show.mediaPath);meta.mediaTitle=show.mediaTitle||"";meta.mediaKind=show.mediaKind||"";}
 if(show.campaignId)meta.campaignId=String(show.campaignId);
 if(!Object.keys(meta).length)return base||null;
 return base+"\n[[RR_SHOW_V2:"+encodeURIComponent(JSON.stringify(meta))+"]]";
}
async function syncCloudShows(markLocalChanges=false){
 if(!supabaseSession?.access_token)return;
 try{
  let local=JSON.parse(localStorage.getItem("rr_shows")||"[]"),now=new Date().toISOString(),deletedIds=JSON.parse(localStorage.getItem("rr_deleted_show_ids")||"[]");
  local.forEach(s=>{if(!s.id)s.id=crypto.randomUUID();if(markLocalChanges||!s.updatedAt)s.updatedAt=now;});
  const remote=await supabaseRequest("/rest/v1/shows?select=id,title,show_date,start_time,duration_minutes,host,show_type,notes,created_by,updated_at,is_deleted",{headers:{Authorization:"Bearer "+supabaseSession.access_token}});
  const map=new Map(local.map(s=>[s.id,s]));
  for(const row of remote){const old=map.get(row.id);if(deletedIds.includes(row.id)){map.set(row.id,{id:row.id,title:row.title,date:row.show_date,time:String(row.start_time).slice(0,5),duration:Number(row.duration_minutes||10),host:row.host||"",type:row.show_type||"Moderation",...rrDecodeShowNotes(row.notes),created_by:row.created_by,updatedAt:now,isDeleted:true});continue;}if(!old||Date.parse(row.updated_at||0)>Date.parse(old.updatedAt||0)){map.set(row.id,{id:row.id,title:row.title,date:row.show_date,time:String(row.start_time).slice(0,5),duration:Number(row.duration_minutes||10),host:row.host||"",type:row.show_type||"Moderation",...rrDecodeShowNotes(row.notes),created_by:row.created_by,updatedAt:row.updated_at,isDeleted:!!row.is_deleted,saved:Date.parse(row.updated_at||now)});}}
  const merged=[...map.values()];
  const payload=merged.map(s=>({id:s.id,title:s.title,show_date:s.date,start_time:s.time,duration_minutes:Number(s.duration||10),host:s.host||null,show_type:s.type||null,notes:rrEncodeShowNotes(s),created_by:s.created_by||supabaseSession.user?.id,updated_at:s.updatedAt||now,is_deleted:!!s.isDeleted}));
  if(payload.length)await supabaseRequest("/rest/v1/shows?on_conflict=id",{method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(payload)});
  shows=merged.filter(s=>!s.isDeleted);write("rr_shows",shows);render();
 }catch(e){console.warn("Cloud-Sendeplan nicht synchronisiert:",e.message);}
}
async function saveShowsCloud(){
 const now=new Date().toISOString();shows.forEach(s=>{if(!s.id)s.id=crypto.randomUUID();s.updatedAt=now;});write("rr_shows",shows);await syncCloudShows();
}
async function loadProfile(user, token){
  const rows=await supabaseRequest("/rest/v1/profiles?id=eq."+encodeURIComponent(user.id)+"&select=email,display_name,role",{headers:{Authorization:"Bearer "+token}});
  currentProfile=rows?.[0]||{role:"viewer",email:user.email};
  return currentProfile;
}

let pendingMfaFactorId=null,pendingMfaChallengeId=null,pendingMfaMode="challenge";
let pendingMfaQrObjectUrl=null;

function sessionAssurance(session){
 try{
  const part=String(session?.access_token||"").split(".")[1];
  if(!part)return "aal1";
  const base64=part.replace(/-/g,"+").replace(/_/g,"/");
  const padded=base64.padEnd(Math.ceil(base64.length/4)*4,"=");
  const payload=JSON.parse(atob(padded));
  return payload.aal||"aal1";
 }catch{return "aal1";}
}
async function mfaRequest(path,options={}){
 if(!supabaseSession?.access_token)throw new Error("Die Authentifizierungssitzung fehlt.");
 return supabaseRequest(path,{...options,headers:{Authorization:"Bearer "+supabaseSession.access_token,...(options.headers||{})}});
}
function mfaQrImageSource(value){
 const raw=String(value||"").trim();
 if(!raw)return "";
 if(/^data:image\//i.test(raw))return raw;
 const svgMatch=raw.match(/^(?:<\?xml[^>]*>\s*)?<svg[\s>][\s\S]*<\/svg>$/i);
 if(svgMatch){
  if(pendingMfaQrObjectUrl)URL.revokeObjectURL(pendingMfaQrObjectUrl);
  pendingMfaQrObjectUrl=URL.createObjectURL(new Blob([raw],{type:"image/svg+xml;charset=utf-8"}));
  return pendingMfaQrObjectUrl;
 }
 if(/^%3Csvg/i.test(raw)){
  try{
   const svg=decodeURIComponent(raw);
   if(pendingMfaQrObjectUrl)URL.revokeObjectURL(pendingMfaQrObjectUrl);
   pendingMfaQrObjectUrl=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml;charset=utf-8"}));
   return pendingMfaQrObjectUrl;
  }catch{}
 }
 return "";
}
function renderMfaPanel(mode,details={}){
 const gate=$("mfaGate");if(!gate)return;
 gate.hidden=false;$("loginForm").hidden=true;
 const updatePanel=document.querySelector(".login-update-panel");if(updatePanel)updatePanel.hidden=true;
 const isEnroll=mode==="enroll";
 const qrSource=isEnroll?mfaQrImageSource(details.qr):"";
 const secret=details.secret||"";
 gate.innerHTML=`
  <div class="mfa-panel">
   <div class="mfa-kicker">RECKLESS RECORDS · ZWEI-FAKTOR-SCHUTZ</div>
   <h2>${isEnroll?"Authenticator einrichten":"Anmeldung bestätigen"}</h2>
   <p>${isEnroll?"Scanne den QR-Code mit Google Authenticator oder einer kompatiblen TOTP-App. Gib anschließend den angezeigten 6-stelligen Code ein.":"Öffne Google Authenticator und gib den aktuellen 6-stelligen Code für Reckless Records Studio ein."}</p>
   ${isEnroll?`<div class="mfa-qr-wrap">${qrSource?`<img class="mfa-qr" src="${esc(qrSource)}" alt="Authenticator QR-Code">`:"<div class='mfa-qr-placeholder'>QR-CODE NICHT VERFÜGBAR · MANUELLEN SCHLÜSSEL VERWENDEN</div>"}</div><div class="mfa-secret"><small>MANUELLER EINRICHTUNGSSCHLÜSSEL</small><code>${esc(secret||"In der Authenticator-App QR-Code scannen")}</code></div>`:""}
   <form id="mfaForm" class="mfa-form">
    <label>6-STELLIGER AUTHENTICATOR-CODE<input id="mfaCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" minlength="6" required placeholder="000000"></label>
    <button class="glowbtn full" id="mfaVerifyButton" type="submit">${isEnroll?"AUTHENTICATOR AKTIVIEREN":"CODE BESTÄTIGEN"} ↗</button>
   </form>
   <div id="mfaStatus" class="login-status">${isEnroll?"MFA-EINRICHTUNG ERFORDERLICH":"ZWEITER FAKTOR ERFORDERLICH"}</div>
   <button type="button" class="ghost full mfa-cancel" id="mfaCancel">ABBRECHEN UND ABMELDEN</button>
  </div>`;
 $("mfaForm").onsubmit=verifyMandatoryMfaCode;
 $("mfaCancel").onclick=cancelMandatoryMfa;
 setTimeout(()=>$("mfaCode")?.focus(),50);
}
async function beginMandatoryMfa(session){
 supabaseSession=session;
 if(sessionAssurance(session)==="aal2"){await completeMandatoryMfa(session);return;}
 const userData=await mfaRequest("/auth/v1/user");
 const factors=Array.isArray(userData?.factors)?userData.factors:[];
 const verified=factors.find(f=>f.factor_type==="totp"&&f.status==="verified");
 if(verified){
  pendingMfaFactorId=verified.id;
  pendingMfaChallengeId=null;
  pendingMfaMode="challenge";
  renderMfaPanel("challenge");
  return;
 }
 for(const factor of factors.filter(f=>f.factor_type==="totp"&&f.status!=="verified")){
  await mfaRequest("/auth/v1/factors/"+encodeURIComponent(factor.id),{method:"DELETE"});
 }
 const enrolled=await mfaRequest("/auth/v1/factors",{
  method:"POST",
  body:JSON.stringify({factor_type:"totp",friendly_name:"Reckless Records Studio"})
 });
 if(!enrolled?.id||!enrolled?.totp?.secret)throw new Error("Supabase hat keinen gültigen Authenticator-Faktor zurückgegeben.");
 pendingMfaFactorId=enrolled.id;
 pendingMfaChallengeId=null;
 pendingMfaMode="enroll";
 renderMfaPanel("enroll",{qr:enrolled.totp.qr_code||"",secret:enrolled.totp.secret||""});
}
async function verifyMandatoryMfaCode(event){
 event.preventDefault();
 const code=$("mfaCode")?.value.trim()||"",button=$("mfaVerifyButton"),status=$("mfaStatus");
 if(!/^[0-9]{6}$/.test(code)){if(status)status.textContent="BITTE EINEN 6-STELLIGEN CODE EINGEBEN.";return;}
 if(!pendingMfaFactorId){if(status)status.textContent="AUTHENTICATOR-FAKTOR FEHLT · BITTE ABMELDEN UND NEU ANMELDEN.";return;}
 button.disabled=true;button.textContent="CODE WIRD GEPRÜFT …";
 if(status)status.textContent="NEUE MFA-CHALLENGE WIRD ERZEUGT …";
 pendingMfaChallengeId=null;
 try{
  // Supabase requires a fresh challenge between enrollment/listing and verify.
  // Create it immediately before verification so an old or missing challenge ID
  // can never be reused after a failed attempt.
  const challenge=await mfaRequest(
   "/auth/v1/factors/"+encodeURIComponent(pendingMfaFactorId)+"/challenge",
   {method:"POST",body:JSON.stringify({})}
  );
  const challengeId=challenge?.id||challenge?.challenge_id;
  if(!challengeId)throw new Error("Supabase hat keine Challenge-ID zurückgegeben. Bitte erneut versuchen.");
  pendingMfaChallengeId=challengeId;
  if(status)status.textContent="AUTHENTICATOR-CODE WIRD VERIFIZIERT …";
  const verified=await mfaRequest(
   "/auth/v1/factors/"+encodeURIComponent(pendingMfaFactorId)+"/verify",
   {method:"POST",body:JSON.stringify({challenge_id:challengeId,code})}
  );
  const session={...supabaseSession,...verified,user:verified.user||supabaseSession.user};
  if(!session.access_token)throw new Error("Supabase hat keine bestätigte Sitzung zurückgegeben.");
  if(sessionAssurance(session)!=="aal2")throw new Error("Der zweite Faktor wurde nicht auf Sicherheitsstufe AAL2 bestätigt. Bitte Code erneut prüfen.");
  await completeMandatoryMfa(session);
 }catch(error){
  pendingMfaChallengeId=null;
  if(status)status.textContent=error.message||"CODE UNGÜLTIG. BITTE ERNEUT VERSUCHEN.";
  button.disabled=false;
  button.textContent=pendingMfaMode==="enroll"?"AUTHENTICATOR AKTIVIEREN ↗":"CODE BESTÄTIGEN ↗";
 }
}
async function completeMandatoryMfa(session){
 supabaseSession=session;localStorage.setItem("rr_supabase_session",JSON.stringify(session));
 const profile=await loadProfile(session.user,session.access_token);
 $("mfaGate").hidden=true;
 revealWorkspace(session.user,profile);
 $("loginPassword").value="";
 pendingMfaFactorId=null;pendingMfaChallengeId=null;
 loadCloudTracks();syncCloudShows();
 setLoginStatus("MIT AUTHENTICATOR GESCHÜTZT · AAL2 · ROLLE: "+studioRoleLabel(profile.role||"besucher").toUpperCase());
}
async function cancelMandatoryMfa(){
 const token=supabaseSession?.access_token;
 const factorId=pendingMfaFactorId;
 const shouldDeleteUnverified=pendingMfaMode==="enroll"&&!!factorId;
 // The setup secret was shown only for this unverified factor. Revoke it on cancel.
 if(shouldDeleteUnverified){
  try{await mfaRequest("/auth/v1/factors/"+encodeURIComponent(factorId),{method:"DELETE"});}
  catch(error){console.warn("Unverified MFA factor could not be revoked during cancel:",error.message);}
 }
 supabaseSession=null;currentProfile=null;pendingMfaFactorId=null;pendingMfaChallengeId=null;pendingMfaMode="challenge";
 if(pendingMfaQrObjectUrl){URL.revokeObjectURL(pendingMfaQrObjectUrl);pendingMfaQrObjectUrl=null;}
 localStorage.removeItem("rr_supabase_session");
 $("mfaGate").hidden=true;$("loginForm").hidden=false;const updatePanel=document.querySelector(".login-update-panel");if(updatePanel)updatePanel.hidden=false;
 try{if(token)await supabaseRequest("/auth/v1/logout",{method:"POST",headers:{Authorization:"Bearer "+token}});}catch(_){}
 setLoginStatus(shouldDeleteUnverified?"NICHT VERIFIZIERTER AUTHENTICATOR ENTFERNT · BITTE NEU ANMELDEN.":"ANMELDUNG ABGEBROCHEN. AUTHENTICATOR IST ERFORDERLICH.");
}
$("loginForm").onsubmit=async e=>{
 e.preventDefault();
 const email=$("loginEmail").value.trim(),password=$("loginPassword").value,btn=$("loginButton");
 btn.disabled=true;btn.textContent="ANMELDUNG LÄUFT …";setLoginStatus("PASSWORT WIRD GEPRÜFT · AUTHENTICATOR WIRD ANGEFORDERT …");
 try{
  const result=await supabaseRequest("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email,password})});
  if(!result.access_token||!result.user)throw new Error("Supabase hat keine gültige Sitzung zurückgegeben.");
  await beginMandatoryMfa(result);
 }catch(err){supabaseSession=null;$("mfaGate").hidden=true;setLoginStatus(err.message||"Anmeldung fehlgeschlagen.",true);}
 finally{btn.disabled=false;btn.textContent="ANMELDEN ↗";}
};
let idleMonitorInterval=null,idleLastActivityAt=0,idleActivityHandler=null,idleLogoutStarted=false;
const IDLE_WARNING_MS=30*60*1000,IDLE_LOGOUT_MS=60*60*1000;
function recordStudioActivity(){
 if(!supabaseSession?.access_token||idleLogoutStarted)return;
 idleLastActivityAt=Date.now();
 const prompt=$("idlePrompt");if(prompt)prompt.hidden=true;
}
function startIdleMonitor(){
 stopIdleMonitor();
 if(!supabaseSession?.access_token)return;
 idleLastActivityAt=Date.now();idleLogoutStarted=false;
 const prompt=$("idlePrompt");if(prompt)prompt.hidden=true;
 idleActivityHandler=()=>recordStudioActivity();
 ["keydown","mousedown","mousemove","click","wheel","touchstart"].forEach(type=>window.addEventListener(type,idleActivityHandler,{passive:true}));
 idleMonitorInterval=setInterval(()=>{
  if(!supabaseSession?.access_token||idleLogoutStarted)return;
  const idleFor=Date.now()-idleLastActivityAt;
  if(idleFor>=IDLE_LOGOUT_MS){
   idleLogoutStarted=true;
   performStudioLogout();
   return;
  }
  if(idleFor>=IDLE_WARNING_MS){
   const dialog=$("idlePrompt");if(dialog)dialog.hidden=false;
  }
 },1000);
}
function stopIdleMonitor(){
 if(idleMonitorInterval){clearInterval(idleMonitorInterval);idleMonitorInterval=null;}
 if(idleActivityHandler){["keydown","mousedown","mousemove","click","wheel","touchstart"].forEach(type=>window.removeEventListener(type,idleActivityHandler));idleActivityHandler=null;}
 const prompt=$("idlePrompt");if(prompt)prompt.hidden=true;
}
async function performStudioLogout(){
 stopIdleMonitor();stopTeamMailPolling();
 const token=supabaseSession?.access_token;
 supabaseSession=null;currentProfile=null;localStorage.removeItem("rr_supabase_session");
 try{if(token)await supabaseRequest("/auth/v1/logout",{method:"POST",headers:{Authorization:"Bearer "+token}});}catch(_){}
 location.reload();
}
$("logoutButton").onclick=performStudioLogout;
$("idleContinue")?.addEventListener("click",recordStudioActivity);
$("idleLogout")?.addEventListener("click",performStudioLogout);
async function restoreSupabaseSession(){
 const raw=localStorage.getItem("rr_supabase_session");if(!raw)return;
 try{
  const saved=JSON.parse(raw);if(!saved?.access_token)throw new Error("Sitzung fehlt");
  const user=await supabaseRequest("/auth/v1/user",{headers:{Authorization:"Bearer "+saved.access_token}});
  saved.user=user;
  await beginMandatoryMfa(saved);
 }catch(error){
  supabaseSession=null;localStorage.removeItem("rr_supabase_session");
  $("mfaGate").hidden=true;setLoginStatus("Sitzung abgelaufen oder Authenticator-Prüfung fehlgeschlagen. Bitte erneut anmelden.",true);
 }
}
restoreSupabaseSession();



// ---- Native Supabase Admin Center (generic records foundation) ----
const adminModules = [
 ["Dashboard","Dashboard","Overview and admin records"],["Statistics","Dashboard","Operational statistics"],["System Logs","Dashboard","System events and audit notes"],
 ["Overview","Newsroom","Editorial overview"],["Reports","Newsroom","Editorial reports"],["Breaking News","Newsroom","Breaking-news entries"],["Articles","Newsroom","Website articles"],["Drafts","Newsroom","Unpublished drafts"],["Approvals","Newsroom","Items awaiting approval"],["Planning","Newsroom","Editorial planning"],["Archive","Newsroom","Archived content"],
 ["Show Planner","Engagement","Shows and programmes"],["Broadcast Schedule","Engagement","Broadcast schedule"],["Music","Engagement","Music library records"],["AI Jingles","Engagement","AI jingle jobs and assets"],["Jingle Library","Engagement","Jingle catalogue"],["Reminders","Engagement","Reminders"],
 ["News","Content","News content"],["Events","Content","Events"],["Gallery","Content","Gallery assets"],["X Posts","Content","Social posts"],["Advertising","Content","Advertising campaigns"],
 ["Donations","Finance","Donations"],["Finance","Finance","Finance entries"],["Finance Dashboard","Finance","Finance overview"],["Giveaways","Finance","Giveaways"],
 ["Badges","Gamification","Community badges"],["Jerry AI Support","Gamification","AI support records"],["Cyberbird","Gamification","Cyberbird records"],
 ["Tickets","Community","Support tickets"],["Wishes","Community","Listener wishes"],["Live Chat","Community","Live chat records"],["Team Chat","Community","Team messages"],["Comments","Community","Comments"],["Song Votes","Community","Song votes"],["Contact","Community","Contact requests"],["FAQ","Community","Frequently asked questions"],
 ["Users","Administration","User accounts"],["Roles & Access","Administration","Roles and permissions"],["Team","Administration","Team members"],["Servers","Administration","Server configuration"],["Station","Administration","Station settings"],["Design","Administration","Website design settings"],["Sound Settings","Administration","Audio settings"],["File Manager","Administration","File metadata"],["Newsletter","Administration","Newsletter campaigns"],["Maintenance Mode","Administration","Maintenance settings"],["Discord","Administration","Discord integration"],["Discord & Badges","Administration","Discord badge assignments"],["Legal","Administration","Legal pages"],["Support Page","Administration","Support page content"],
 ["Google Analytics","Analytics","Analytics snapshots"],["Activity","Analytics","Activity records"],["Newsletter Stats","Analytics","Newsletter statistics"],["Chat Analytics","Analytics","Chat statistics"],["Ticket Analytics","Analytics","Ticket statistics"]
];
let activeAdminModule="Dashboard", editingAdminRecord=null;
const adminKey=name=>name.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
function renderAdminNav(){
 const host=$("adminModuleNav");if(!host)return;
 const groups=[...new Set(adminModules.map(x=>x[1]))];
 host.innerHTML=groups.map(group=>'<div class="admin-nav-group">'+esc(group)+'</div>'+adminModules.filter(x=>x[1]===group).map(x=>'<button class="admin-module-btn '+(x[0]===activeAdminModule?'active':'')+'" data-admin-module="'+esc(x[0])+'">'+esc(x[0])+'</button>').join("")).join("");
 host.querySelectorAll("[data-admin-module]").forEach(b=>b.onclick=()=>{activeAdminModule=b.dataset.adminModule;editingAdminRecord=null;renderAdminNav();loadAdminModule(activeAdminModule);});
}
function adminStatus(message,bad=false){const el=$("adminRecordStatusLine");if(el){el.textContent=message;el.classList.toggle("error",bad);}}
async function loadAdminModule(name){
 if(!supabaseSession?.access_token){$("adminRecords").innerHTML='<div class="empty">Bitte zuerst anmelden.</div>';return;}
 const mod=adminModules.find(x=>x[0]===name)||adminModules[0];
 $("adminCategory").textContent=mod[1].toUpperCase();$("adminModuleTitle").textContent=mod[0];$("adminModuleDescription").textContent=mod[2];
 $("adminRecords").innerHTML='<div class="empty">SUPABASE-DATEN WERDEN GELADEN …</div>';
 try{
  const rows=await supabaseRequest("/rest/v1/admin_records?module_key=eq."+encodeURIComponent(adminKey(name))+"&select=id,title,status,details,created_at,updated_at&order=updated_at.desc",{headers:{Authorization:"Bearer "+supabaseSession.access_token}});
  $("adminRecordCount").textContent=rows.length+" EINTRÄGE";
  $("adminStats").innerHTML='<div><small>DATENSÄTZE</small><b>'+rows.length+'</b></div><div><small>MODUL</small><b>'+esc(mod[0])+'</b></div><div><small>DATENBANK</small><b>SUPABASE</b></div>';
  $("adminRecords").innerHTML=rows.length?rows.map(r=>'<article class="admin-record"><div><b>'+esc(r.title)+'</b><small>'+esc(r.status||"—")+' · '+new Date(r.updated_at).toLocaleString("de-DE")+'</small><pre>'+esc(JSON.stringify(r.details||{},null,2))+'</pre></div><div class="admin-record-actions"><button class="mini" data-edit-record="'+r.id+'">BEARBEITEN</button><button class="danger-mini" data-delete-record="'+r.id+'">LÖSCHEN</button></div></article>').join(""):'<div class="empty">Noch keine Datensätze in diesem Modul.</div>';
  $("adminRecords").querySelectorAll("[data-edit-record]").forEach(b=>b.onclick=()=>{const r=rows.find(x=>x.id===b.dataset.editRecord);if(!r)return;editingAdminRecord=r.id;$("adminRecordTitle").value=r.title;$("adminRecordStatus").value=r.status||"";$("adminRecordDetails").value=JSON.stringify(r.details||{});adminStatus("BEARBEITUNG · "+r.title);});
  $("adminRecords").querySelectorAll("[data-delete-record]").forEach(b=>b.onclick=async()=>{if(!confirm("Diesen Datensatz dauerhaft löschen?"))return;try{await supabaseRequest("/rest/v1/admin_records?id=eq."+encodeURIComponent(b.dataset.deleteRecord),{method:"DELETE",headers:{Authorization:"Bearer "+supabaseSession.access_token}});await loadAdminModule(name);}catch(e){adminStatus(e.message,true);}});
 }catch(e){$("adminRecords").innerHTML='<div class="notice">ADMIN-DATENBANK NICHT VERFÜGBAR · '+esc(e.message)+'<br>Bitte zuerst die Admin-Migration in Supabase ausführen.</div>';}
}
$("adminRecordForm")?.addEventListener("submit",async e=>{
 e.preventDefault();if(!supabaseSession?.access_token){adminStatus("ANMELDUNG ERFORDERLICH",true);return;}
 let details={};try{details=$("adminRecordDetails").value.trim()?JSON.parse($("adminRecordDetails").value):{};}catch(_){adminStatus("DETAILS MÜSSEN GÜLTIGES JSON SEIN",true);return;}
 const body={module_key:adminKey(activeAdminModule),title:$("adminRecordTitle").value.trim(),status:$("adminRecordStatus").value.trim()||"active",details,updated_at:new Date().toISOString()};
 try{
  if(editingAdminRecord)await supabaseRequest("/rest/v1/admin_records?id=eq."+encodeURIComponent(editingAdminRecord),{method:"PATCH",headers:{Authorization:"Bearer "+supabaseSession.access_token,"Prefer":"return=minimal"},body:JSON.stringify(body)});
  else await supabaseRequest("/rest/v1/admin_records",{method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,"Prefer":"return=minimal"},body:JSON.stringify(body)});
  $("adminRecordForm").reset();editingAdminRecord=null;adminStatus("DATENSATZ IN SUPABASE GESPEICHERT");await loadAdminModule(activeAdminModule);
 }catch(err){adminStatus(err.message,true);}
});
$("adminRecordCancel")?.addEventListener("click",()=>{editingAdminRecord=null;$("adminRecordForm").reset();adminStatus("BEARBEITUNG ABGEBROCHEN");});
$("adminRefresh")?.addEventListener("click",()=>loadAdminModule(activeAdminModule));
renderAdminNav();



// ---- Private Finance module (Supabase) ----
let financeEntries=[],financeFilter="all",editingFinanceId=null;
const euro=v=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(Number(v)||0);
function financeStatus(t,bad=false){const el=$("financeStatus");if(el){el.textContent=t;el.classList.toggle("error",bad);}}
function financeFormOpen(entry=null){editingFinanceId=entry?.id||null;$("financeFormPanel").hidden=false;$("financeFormTitle").textContent=entry?"EDIT FINANCE ENTRY":"NEW FINANCE ENTRY";$("financeDate").value=entry?.entry_date||new Date().toISOString().slice(0,10);$("financeType").value=entry?.entry_type||"expense";$("financeInvoice").value=entry?.invoice_no||"";$("financeDescription").value=entry?.description||"";$("financeCategory").value=entry?.category||"";$("financePartner").value=entry?.partner||"";$("financeAmount").value=entry?.amount||"";$("financeFormPanel").scrollIntoView({behavior:"smooth",block:"center"});}
function renderFinance(){
 const income=financeEntries.filter(x=>x.entry_type==="income").reduce((s,x)=>s+Number(x.amount),0);
 const expenses=financeEntries.filter(x=>x.entry_type==="expense").reduce((s,x)=>s+Number(x.amount),0);
 $("financeIncome").textContent=euro(income);$("financeExpenses").textContent=euro(expenses);$("financeBalance").textContent=euro(income-expenses);
 const term=$("financeSearch").value.trim().toLowerCase();
 const rows=financeEntries.filter(x=>(financeFilter==="all"||x.entry_type===financeFilter)&&(!term||[x.description,x.partner,x.category,x.invoice_no].some(v=>String(v||"").toLowerCase().includes(term))));
 $("financeRows").innerHTML=rows.length?rows.map(x=>'<tr><td>'+new Date(x.entry_date+"T12:00:00").toLocaleDateString("de-DE")+'</td><td class="mono">'+esc(x.invoice_no||"—")+'</td><td><span class="finance-type '+x.entry_type+'">'+(x.entry_type==="income"?"↗ INCOME":"↘ EXPENSE")+'</span></td><td>'+esc(x.description)+'</td><td>'+esc(x.category)+'</td><td>'+esc(x.partner||"—")+'</td><td class="finance-amount '+x.entry_type+'">'+(x.entry_type==="income"?"+ ":"− ")+euro(x.amount)+'</td><td><button class="finance-icon-btn" data-fin-edit="'+x.id+'" title="Bearbeiten">✎</button><button class="finance-icon-btn" data-fin-delete="'+x.id+'" title="Löschen">⌫</button></td></tr>').join(""):'<tr><td colspan="8" class="finance-empty">Keine Einträge gefunden.</td></tr>';
 $("financeRows").querySelectorAll("[data-fin-edit]").forEach(b=>b.onclick=()=>financeFormOpen(financeEntries.find(x=>x.id===b.dataset.finEdit)));
 $("financeRows").querySelectorAll("[data-fin-delete]").forEach(b=>b.onclick=async()=>{if(!confirm("Finanzeintrag wirklich löschen?"))return;try{await supabaseRequest("/rest/v1/finance_entries?id=eq."+encodeURIComponent(b.dataset.finDelete),{method:"DELETE",headers:{Authorization:"Bearer "+supabaseSession.access_token}});await loadFinance();}catch(e){alert(e.message);}});
}
async function loadFinance(){
 if(!supabaseSession?.access_token){$("financeRows").innerHTML='<tr><td colspan="8">Bitte anmelden.</td></tr>';return;}
 if(!["management","admin","owner"].includes(currentProfile?.role)){ $("financeRows").innerHTML='<tr><td colspan="8">ZUGRIFF VERWEIGERT · NUR MANAGEMENT / ADMIN</td></tr>';return;}
 $("financeRows").innerHTML='<tr><td colspan="8">PRIVATE FINANZDATEN WERDEN GELADEN …</td></tr>';
 try{financeEntries=await supabaseRequest("/rest/v1/finance_entries?select=*&order=entry_date.desc,created_at.desc",{headers:{Authorization:"Bearer "+supabaseSession.access_token}});renderFinance();renderFinanceTemplates();}
 catch(e){$("financeRows").innerHTML='<tr><td colspan="8">FINANCE-TABELLE FEHLT ODER ZUGRIFF VERWEIGERT · '+esc(e.message)+'</td></tr>';}
}
$("financeNewEntry")?.addEventListener("click",()=>financeFormOpen());
$("financeCancel")?.addEventListener("click",()=>{$("financeFormPanel").hidden=true;editingFinanceId=null;});
$("financeSearch")?.addEventListener("input",renderFinance);
document.querySelectorAll("[data-finance-filter]").forEach(b=>b.onclick=()=>{financeFilter=b.dataset.financeFilter;document.querySelectorAll("[data-finance-filter]").forEach(x=>x.classList.toggle("active",x===b));renderFinance();});
$("financeForm")?.addEventListener("submit",async e=>{e.preventDefault();if(!["management","admin"].includes(currentProfile?.role)){financeStatus("NUR MANAGEMENT / ADMIN DÜRFEN FINANZEN ÄNDERN",true);return;}
 const body={entry_date:$("financeDate").value,entry_type:$("financeType").value,invoice_no:$("financeInvoice").value.trim()||null,description:$("financeDescription").value.trim(),category:$("financeCategory").value.trim(),partner:$("financePartner").value.trim()||null,amount:Number($("financeAmount").value),updated_at:new Date().toISOString()};
 try{if(editingFinanceId)await supabaseRequest("/rest/v1/finance_entries?id=eq."+encodeURIComponent(editingFinanceId),{method:"PATCH",headers:{Authorization:"Bearer "+supabaseSession.access_token,"Prefer":"return=minimal"},body:JSON.stringify(body)});else await supabaseRequest("/rest/v1/finance_entries",{method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,"Prefer":"return=minimal"},body:JSON.stringify(body)});$("financeForm").reset();$("financeFormPanel").hidden=true;editingFinanceId=null;await loadFinance();}catch(err){financeStatus(err.message,true);}
});
async function assignInvoice(){const prefix=$("financeType").value==="income"?"EREC":"AREC";const year=new Date().getFullYear();const seq=String(financeEntries.filter(x=>String(x.invoice_no||"").startsWith(prefix+"-"+year)).length+1).padStart(4,"0");$("financeInvoice").value=prefix+"-"+year+"-"+seq;}
$("financeAssignInvoice")?.addEventListener("click",()=>{financeFormOpen();assignInvoice();});
$("financeTemplate")?.addEventListener("click",()=>{$("financeTemplatePanel").hidden=!$("financeTemplatePanel").hidden;renderFinanceTemplates();});
function readFinanceTemplates(){return JSON.parse(localStorage.getItem("rr_finance_templates")||"[]");}
function renderFinanceTemplates(){const host=$("financeTemplates");if(!host)return;const items=readFinanceTemplates();host.innerHTML=items.map((x,i)=>'<div class="finance-template-item"><b>'+esc(x.name)+'</b><small>'+esc(x.type.toUpperCase())+' · '+esc(x.category)+'</small><button class="mini" data-use-fin-template="'+i+'">VERWENDEN</button></div>').join("")||'<p class="muted tiny">Noch keine Vorlagen.</p>';host.querySelectorAll("[data-use-fin-template]").forEach(b=>b.onclick=()=>{const t=items[Number(b.dataset.useFinTemplate)];financeFormOpen();$("financeType").value=t.type;$("financeCategory").value=t.category;$("financePartner").value=t.partner||"";});}
$("financeTemplateForm")?.addEventListener("submit",e=>{e.preventDefault();const items=readFinanceTemplates();items.push({name:$("financeTemplateName").value,type:$("financeTemplateType").value,category:$("financeTemplateCategory").value,partner:$("financeTemplatePartner").value});localStorage.setItem("rr_finance_templates",JSON.stringify(items));e.target.reset();renderFinanceTemplates();});

// ---- Private Jingle Maker ----
let jingleKind="station",jingleFilter="all",jingleStructure="JINGLE HOOK",jingleVoice="RADIO-ANSAGE",jingleLength="10S";
let privateJingles=[];
function setupJingleOptions(id,setter){const host=$(id);host?.querySelectorAll("button").forEach(btn=>btn.onclick=()=>{host.querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===btn));setter(btn.textContent.trim());});}
document.querySelectorAll("[data-jingle-kind]").forEach(btn=>btn.onclick=()=>{jingleKind=btn.dataset.jingleKind;document.querySelectorAll("[data-jingle-kind]").forEach(x=>x.classList.toggle("active",x===btn));});
setupJingleOptions("jingleStructure",v=>jingleStructure=v);
setupJingleOptions("jingleVoice",v=>jingleVoice=v);
setupJingleOptions("jingleLength",v=>jingleLength=v);
const readBriefings=()=>JSON.parse(localStorage.getItem("rr_jingle_briefings")||"[]");
function renderBriefings(){const host=$("jingleBriefList");if(!host)return;const items=readBriefings();host.innerHTML=items.length?items.map((x,i)=>'<div class="item"><div><b>'+esc(x.title||"Jingle-Briefing")+'</b><small>'+esc(x.kind.toUpperCase())+' · '+esc(x.length)+' · '+esc(x.style)+'</small><p>'+esc(x.text)+'</p></div><button class="mini" data-remove-brief="'+i+'">LÖSCHEN</button></div>').join(""):'<div class="empty">Noch keine Briefings gespeichert.</div>';host.querySelectorAll("[data-remove-brief]").forEach(b=>b.onclick=()=>{const v=readBriefings();v.splice(Number(b.dataset.removeBrief),1);localStorage.setItem("rr_jingle_briefings",JSON.stringify(v));renderBriefings();});}
$("jingleBriefForm")?.addEventListener("submit",e=>{e.preventDefault();const items=readBriefings();items.unshift({title:$("jingleTitle").value.trim(),kind:jingleKind,text:$("jingleText").value.trim(),style:$("jingleStyle").value,structure:jingleStructure,voice:jingleVoice,voiceId:$("jingleVoiceId").value.trim(),length:jingleLength,createdAt:new Date().toISOString()});localStorage.setItem("rr_jingle_briefings",JSON.stringify(items));$("jingleBriefStatus").textContent="BRIEFING LOKAL GESPEICHERT · BEREIT FÜR PRIVATE KI-STIMMENPRODUKTION";renderBriefings();});
async function signedJingleUrl(path){const data=await supabaseRequest("/storage/v1/object/sign/studio-media/"+path,{method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token},body:JSON.stringify({expiresIn:3600})});return data.signedURL?.startsWith("http")?data.signedURL:SUPABASE_URL+"/storage/v1"+data.signedURL;}
async function loadPrivateJingles(){
 const host=$("jingleSavedList");if(!host)return;if(!supabaseSession?.access_token){host.innerHTML='<div class="empty">Bitte anmelden, um private Audios zu laden.</div>';return;}
 host.innerHTML='<div class="empty">PRIVATE BIBLIOTHEK WIRD GELADEN …</div>';
 try{
  const rows=await supabaseRequest("/rest/v1/media_assets?bucket=eq.studio-media&select=id,object_path,file_name,mime_type,size_bytes,alt_text,created_at&object_path=like.jingles%25&order=created_at.desc",{headers:{Authorization:"Bearer "+supabaseSession.access_token}});
  privateJingles=rows;renderPrivateJingles();
 }catch(err){host.innerHTML='<div class="notice">PRIVATE BIBLIOTHEK NICHT VERFÜGBAR · '+esc(err.message)+'</div>';}
}
function renderPrivateJingles(){
 const host=$("jingleSavedList");if(!host)return;
 const rows=privateJingles.filter(x=>jingleFilter==="all"||(x.alt_text||"").toLowerCase().includes(jingleFilter));
 $("jingleCount").textContent=rows.length+" PRIVATE DATEIEN";
 host.innerHTML=rows.length?rows.map((x,i)=>'<article class="jingle-audio-card"><div class="jingle-audio-meta"><b>'+esc(x.file_name)+'</b><small>'+esc(x.alt_text||"Privater Jingle")+' · '+(Number(x.size_bytes||0)/1024/1024).toFixed(2)+' MB</small></div><audio controls preload="none" data-jingle-audio="'+i+'"></audio><button class="mini" data-jingle-download="'+i+'">DOWNLOAD</button></article>').join(""):'<div class="empty">Noch keine privaten Audiodateien gespeichert.</div>';
 rows.forEach(async(x,i)=>{try{const url=await signedJingleUrl(x.object_path);const audio=host.querySelector('[data-jingle-audio="'+i+'"]');if(audio)audio.src=url;const dl=host.querySelector('[data-jingle-download="'+i+'"]');if(dl)dl.onclick=()=>{const a=document.createElement("a");a.href=url;a.download=x.file_name;a.click();};}catch(e){const audio=host.querySelector('[data-jingle-audio="'+i+'"]');if(audio)audio.title=e.message;}});
}
document.querySelectorAll("[data-jingle-filter]").forEach(btn=>btn.onclick=()=>{jingleFilter=btn.dataset.jingleFilter;document.querySelectorAll("[data-jingle-filter]").forEach(x=>x.classList.toggle("active",x===btn));renderPrivateJingles();});
$("jingleReload")?.addEventListener("click",loadPrivateJingles);

function rrEncodeWav(audioBuffer){
 const channels=2,sampleRate=audioBuffer.sampleRate,samples=audioBuffer.length,bytesPerSample=2;
 const dataBytes=samples*channels*bytesPerSample,raw=new ArrayBuffer(44+dataBytes),view=new DataView(raw);
 const text=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};
 text(0,"RIFF");view.setUint32(4,36+dataBytes,true);text(8,"WAVE");text(12,"fmt ");
 view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
 view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*channels*bytesPerSample,true);
 view.setUint16(32,channels*bytesPerSample,true);view.setUint16(34,16,true);text(36,"data");view.setUint32(40,dataBytes,true);
 const left=audioBuffer.getChannelData(0),right=audioBuffer.numberOfChannels>1?audioBuffer.getChannelData(1):left;
 let offset=44;
 for(let i=0;i<samples;i++){
  const l=Math.max(-1,Math.min(1,left[i])),r=Math.max(-1,Math.min(1,right[i]));
  view.setInt16(offset,l<0?l*32768:l*32767,true);offset+=2;
  view.setInt16(offset,r<0?r*32768:r*32767,true);offset+=2;
 }
 return new Blob([raw],{type:"audio/wav"});
}
async function rrDecodeGeneratedSource(path,context){
 const url=await signedJingleUrl(path),response=await fetch(url);
 if(!response.ok)throw new Error("Eine Audioquelle konnte nicht geladen werden ("+response.status+").");
 return context.decodeAudioData(await response.arrayBuffer());
}
async function rrMasterGeneratedJingle(data){
 const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 const AudioCtx=window.AudioContext||window.webkitAudioContext;
 if(!Offline||!AudioCtx)throw new Error("Dein System unterstützt kein automatisches Audio-Mastering.");
 const context=new AudioCtx();
 try{
  const [voice,music]=await Promise.all([
   rrDecodeGeneratedSource(data.voicePath,context),
   rrDecodeGeneratedSource(data.musicPath,context)
  ]);
  const requested=Math.max(3,Math.min(60,Number(jingleLength.slice(0,-1))||10));
  const duration=Math.max(voice.duration+.75,requested);
  if(duration>61)throw new Error("Die Sprachaufnahme ist länger als das erlaubte Jingle-Master.");
  const sampleRate=48000,frames=Math.ceil(duration*sampleRate),offline=new Offline(2,frames,sampleRate);
  const compressor=offline.createDynamicsCompressor();
  compressor.threshold.value=-17;compressor.knee.value=16;compressor.ratio.value=3.2;
  compressor.attack.value=.004;compressor.release.value=.22;compressor.connect(offline.destination);
  const bed=offline.createBufferSource(),bedGain=offline.createGain();
  bed.buffer=music;bed.loop=true;
  const musicVolume=.10;
  bedGain.gain.setValueAtTime(.0001,0);
  bedGain.gain.linearRampToValueAtTime(musicVolume,.4);
  bedGain.gain.setValueAtTime(musicVolume,Math.max(.45,duration-.9));
  bedGain.gain.linearRampToValueAtTime(.0001,duration);
  bed.connect(bedGain);bedGain.connect(compressor);bed.start(0);bed.stop(duration);
  const voiceSource=offline.createBufferSource(),voiceGain=offline.createGain();
  voiceSource.buffer=voice;voiceGain.gain.setValueAtTime(.0001,0);
  voiceGain.gain.linearRampToValueAtTime(1.08,.32);
  voiceGain.gain.setValueAtTime(1.08,Math.max(.33,voice.duration+.2));
  voiceGain.gain.linearRampToValueAtTime(.0001,Math.min(duration,voice.duration+.65));
  voiceSource.connect(voiceGain);voiceGain.connect(compressor);voiceSource.start(.18);
  const mixed=await offline.startRendering();
  return {blob:rrEncodeWav(mixed),duration:mixed.duration};
 }finally{await context.close().catch(()=>{});}
}
async function rrSaveFinishedJingle(data,title){
 const master=await rrMasterGeneratedJingle(data);
 $("jingleBriefStatus").textContent="MASTERING FERTIG · SENDERTIGER WAV-JINGLE WIRD PRIVAT GESPEICHERT …";
 const safe=title.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"_").slice(0,100)||"Reckless-Jingle";
 const fileName=safe+".wav",path="jingles/final/"+supabaseSession.user.id+"/"+Date.now()+"_"+safe+".wav";
 const upload=await fetch(SUPABASE_URL+"/storage/v1/object/studio-media/"+path,{
  method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+supabaseSession.access_token,"Content-Type":"audio/wav","x-upsert":"false"},body:master.blob
 });
 const uploadData=await upload.json().catch(()=>({}));
 if(!upload.ok)throw new Error(uploadData.message||uploadData.error||"Der fertige Jingle konnte nicht gespeichert werden.");
 const rows=await supabaseRequest("/rest/v1/media_assets?select=id,object_path,file_name,mime_type,size_bytes,alt_text,created_at",{
  method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,Prefer:"return=representation"},
  body:JSON.stringify({bucket:"studio-media",object_path:path,file_name:fileName,mime_type:"audio/wav",size_bytes:master.blob.size,alt_text:jingleKind+" · final · "+jingleStructure+" · "+jingleVoice+" · KI-Musikbett + KI-Sprecher · privat",uploaded_by:supabaseSession.user.id})
 });
 const asset=Array.isArray(rows)?rows[0]:rows;if(!asset?.id)throw new Error("Audio wurde gespeichert, aber der Medieneintrag konnte nicht angelegt werden.");
 await supabaseRequest("/rest/v1/audio_generation_jobs?id=eq."+encodeURIComponent(data.jobId),{
  method:"PATCH",headers:{Authorization:"Bearer "+supabaseSession.access_token,Prefer:"return=minimal"},
  body:JSON.stringify({status:"completed",media_asset_id:asset.id,completed_at:new Date().toISOString(),error_message:null})
 });
 return {...asset,duration:master.duration};
}
$("jingleGenerateButton")?.addEventListener("click",async()=>{
 const text=$("jingleText").value.trim(),voiceId=$("jingleVoiceId").value.trim();
 const title=$("jingleTitle").value.trim()||"Reckless Records Jingle";
 if(!text||!voiceId){$("jingleBriefStatus").textContent="JINGLE-TEXT UND ELEVENLABS VOICE-ID ERFORDERLICH";return;}
 if(!supabaseSession?.access_token){$("jingleBriefStatus").textContent="SUPABASE-ANMELDUNG ERFORDERLICH";return;}
 const btn=$("jingleGenerateButton");btn.disabled=true;
 $("jingleBriefStatus").textContent="KI-SPRECHSTIMME UND INSTRUMENTAL-MUSIK WERDEN ERZEUGT …";
 let jobId=null;
 try{
  const response=await fetch(SUPABASE_URL+"/functions/v1/jingle-generate",{
   method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+supabaseSession.access_token,"Content-Type":"application/json"},
   body:JSON.stringify({title,text,voiceId,kind:jingleKind,style:$("jingleStyle").value,structure:jingleStructure,voiceProfile:jingleVoice,durationLabel:jingleLength,musicPrompt:$("jingleMusicPrompt")?.value||""})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Generierung fehlgeschlagen ("+response.status+")");
  jobId=data.jobId;
  const asset=await rrSaveFinishedJingle(data,title);
  $("jingleBriefStatus").textContent="SENDERTIGER JINGLE ERSTELLT · "+asset.file_name+" · "+Math.round(asset.duration)+" SEK. · WAV MASTER";
  await loadPrivateJingles();
 }catch(error){
  if(jobId)await supabaseRequest("/rest/v1/audio_generation_jobs?id=eq."+encodeURIComponent(jobId),{
   method:"PATCH",headers:{Authorization:"Bearer "+supabaseSession.access_token,Prefer:"return=minimal"},
   body:JSON.stringify({status:"failed",error_message:String(error.message||error).slice(0,900)})
  }).catch(()=>{});
  $("jingleBriefStatus").textContent="JINGLE-KOMPOSITION FEHLGESCHLAGEN: "+error.message;
 }finally{btn.disabled=false;}
});
$("jingleUploadButton")?.addEventListener("click",async()=>{
 const files=[...($("jingleUploadFiles").files||[])];if(!files.length){$("jingleUploadStatus").textContent="BITTE ZUERST AUDIODATEIEN AUSWÄHLEN";return;}
 if(!supabaseSession?.access_token){$("jingleUploadStatus").textContent="SUPABASE-ANMELDUNG ERFORDERLICH";return;}
 const btn=$("jingleUploadButton");btn.disabled=true;
 try{
  for(let i=0;i<files.length;i++){
   const file=files[i];$("jingleUploadStatus").textContent="PRIVATER UPLOAD "+(i+1)+"/"+files.length+" · "+file.name;
   const safe=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"_");
   const path="jingles/"+Date.now()+"_"+safe;
   const response=await fetch(SUPABASE_URL+"/storage/v1/object/studio-media/"+path,{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+supabaseSession.access_token,"Content-Type":file.type||"audio/mpeg","x-upsert":"false"},body:file});
   const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||data.error||"Upload fehlgeschlagen: "+file.name);
   await supabaseRequest("/rest/v1/media_assets",{method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,"Prefer":"return=minimal"},body:JSON.stringify({bucket:"studio-media",object_path:path,file_name:file.name,mime_type:file.type||"audio/mpeg",size_bytes:file.size,alt_text:jingleKind+" · privater Jingle"})});
  }
  $("jingleUploadStatus").textContent="UPLOAD ABGESCHLOSSEN · PRIVAT GESPEICHERT · NICHT VERÖFFENTLICHT";$("jingleUploadFiles").value="";await loadPrivateJingles();
 }catch(err){$("jingleUploadStatus").textContent="UPLOAD-FEHLER: "+err.message;}
 finally{btn.disabled=false;}
});
renderBriefings();

// ---- laut.fm public station monitor (read-only API) ----
const STATION="recklessrecords";
const LAUT_API="https://api.laut.fm";
let stationRefreshBusy=false;
async function lautGet(path){
 const response=await fetch(`${LAUT_API}${path}`,{headers:{Accept:"application/json"}});
 if(!response.ok)throw new Error(`laut.fm API ${response.status}`);
 return response.json();
}
function valueOf(obj,keys,fallback="—"){for(const k of keys){if(obj&&obj[k]!==undefined&&obj[k]!==null&&obj[k]!=="")return obj[k];}return fallback;}
function asList(data){if(Array.isArray(data))return data;if(Array.isArray(data?.items))return data.items;if(Array.isArray(data?.songs))return data.songs;if(Array.isArray(data?.schedule))return data.schedule;return data?[data]:[];}
function trackName(t){return valueOf(t,["title","name","track_title"],"Unbekannter Titel");}
function trackArtist(t){const artist=t?.artist;return typeof artist==="string"?artist:valueOf(artist,["name"],valueOf(t,["artist_name","performer"],"Unbekannter Interpret"));}
function renderRecentTracks(data){
 const rows=asList(data).slice(0,8);
 $("recentTracks").innerHTML=rows.length?rows.map((t,i)=>`<div class="track-row"><span class="track-index">${String(i+1).padStart(2,"0")}</span><div><b>${esc(trackName(t))}</b><small>${esc(trackArtist(t))}</small></div><time>${esc(valueOf(t,["started_at","time","played_at"],""))}</time></div>`).join(""):'<div class="empty">Keine Titelinformationen verfügbar.</div>';
}
function renderLautSchedule(data){
 const rows=asList(data);
 $("lautSchedule").innerHTML=rows.length?rows.slice(0,12).map(x=>`<div class="schedule-row"><time>${esc(valueOf(x,["start","starts_at","time","from"],""))}</time><div><b>${esc(valueOf(x,["name","title","playlist","show"],"Programm"))}</b><small>${esc(valueOf(x,["end","ends_at","to","description"],"laut.fm Sendeplan"))}</small></div></div>`).join(""):'<div class="empty">Der öffentliche Sendeplan liefert aktuell keine Einträge.</div>';
}
async function refreshStation(){
 if(stationRefreshBusy)return;stationRefreshBusy=true;
 $("stationApiStatus").textContent="API-ABFRAGE LÄUFT …";
 try{
  const [info,current,listeners,last,schedule]=await Promise.all([
   lautGet(`/station/${STATION}`),lautGet(`/station/${STATION}/current_song`),
   lautGet(`/station/${STATION}/listeners`),lautGet(`/station/${STATION}/last_songs`),
   lautGet(`/station/${STATION}/schedule`)
  ]);
  const cur=Array.isArray(current)?current[0]:current;
  $("currentTrack").textContent=trackName(cur);
  $("currentArtist").textContent=trackArtist(cur);
  const listenerValue=typeof listeners==="number"?listeners:valueOf(listeners,["listeners","count","current_listeners"],"—");
  $("stationListeners").textContent=listenerValue;$("dashboardListeners").textContent=listenerValue;
  const stationName=valueOf(info,["name","display_name"],"RECKLESSRECORDS");
  $("stationPlaylist").textContent=valueOf(cur,["playlist","playlist_name","show"],stationName);
  $("stationLiveState").textContent="API OK";$("dashboardStreamState").textContent="API OK";
  $("stationUpdated").textContent=new Date().toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
  $("stationApiStatus").textContent="VERBUNDEN · ÖFFENTLICHE LAUT.FM API";
  $("dashboardTrack").textContent=trackName(cur)+" — "+trackArtist(cur);
  renderRecentTracks(last);renderLautSchedule(schedule);
 }catch(err){
  $("stationApiStatus").textContent="API NICHT ERREICHBAR · "+err.message;
  $("stationLiveState").textContent="UNBEKANNT";$("dashboardStreamState").textContent="OFFLINE?";
  $("currentTrack").textContent="Live-Daten nicht verfügbar";$("currentArtist").textContent="Bitte Verbindung prüfen";
  $("recentTracks").innerHTML='<div class="empty">laut.fm API derzeit nicht erreichbar. Der Stream kann unabhängig davon verfügbar sein.</div>';
  $("lautSchedule").innerHTML='<div class="empty">Sendeplan konnte nicht geladen werden.</div>';
 }finally{stationRefreshBusy=false;}
}
$("refreshStation")?.addEventListener("click",refreshStation);
const stationAudio=$("stationAudio");
const stationVolume=$("stationVolume");
const stationVolumeValue=$("stationVolumeValue");
const savedStationVolume=Number(localStorage.getItem("rr_lautfm_player_volume"));
const initialStationVolume=Number.isFinite(savedStationVolume)&&localStorage.getItem("rr_lautfm_player_volume")!==null?Math.min(1,Math.max(0,savedStationVolume)):0.8;
if(stationAudio)stationAudio.volume=initialStationVolume;
if(stationVolume){
 stationVolume.value=String(initialStationVolume);
 if(stationVolumeValue)stationVolumeValue.value=Math.round(initialStationVolume*100)+" %";
 stationVolume.addEventListener("input",()=>{
  const volume=Math.min(1,Math.max(0,Number(stationVolume.value)));
  if(stationAudio)stationAudio.volume=volume;
  if(stationVolumeValue)stationVolumeValue.value=Math.round(volume*100)+" %";
  localStorage.setItem("rr_lautfm_player_volume",String(volume));
 });
}
$("streamToggle")?.addEventListener("click",async()=>{
 const audio=$("stationAudio"),btn=$("streamToggle");
 if(audio.paused){try{await audio.play();btn.textContent="Ⅱ STREAM PAUSIEREN";$("audioState").textContent="STREAM WIRD ABGESPIELT";}catch(e){$("audioState").textContent="STREAM KONNTE NICHT GESTARTET WERDEN";}}
 else{audio.pause();btn.textContent="▶ STREAM HÖREN";$("audioState").textContent="PLAYER PAUSIERT";}
});
$("stationAudio")?.addEventListener("error",()=>{$("audioState").textContent="STREAM NICHT ERREICHBAR";});
setInterval(()=>{if(document.visibilityState==="visible")refreshStation();},60000);

// ---- production checklists, tasks and show rundown ----
const defaultChecklist=["Stream und Audioausgabe prüfen","Mikrofon und Kopfhörer testen","Sendungsablauf / Moderationstexte vorbereiten","Playlist / Musikrotation kontrollieren","News und Ankündigungen prüfen","Intro, Jingles und Trenner bereitlegen","Social-Media-Ankündigung vorbereiten","Nach der Sendung Notizen und Follow-ups sichern"];
let checklist=JSON.parse(localStorage.getItem("rr_checklist")||"null")||defaultChecklist.map((label,i)=>({label,done:false,id:i}));
let tasks=read("rr_tasks"),runNotes=JSON.parse(localStorage.getItem("rr_run_notes")||"{}");
function saveChecklist(){write("rr_checklist",checklist);}
function renderProduction(){
 $("productionChecklist").innerHTML=checklist.map((c,i)=>`<label class="check-row"><input type="checkbox" data-check="${i}" ${c.done?"checked":""}><span>${esc(c.label)}</span></label>`).join("");
 document.querySelectorAll("[data-check]").forEach(el=>el.onchange=()=>{checklist[Number(el.dataset.check)].done=el.checked;saveChecklist();});
 $("taskList").innerHTML=tasks.length?tasks.map((t,i)=>`<div class="item task-item"><label><input type="checkbox" data-task="${i}" ${t.done?"checked":""}><span><b>${esc(t.title)}</b><small>${esc(t.due||"Kein Fälligkeitsdatum")} · ${esc(t.priority)}</small></span></label><button class="mini" data-task-delete="${i}">LÖSCHEN</button></div>`).join(""):'<div class="empty">Noch keine Produktionsaufgaben.</div>';
 document.querySelectorAll("[data-task]").forEach(el=>el.onchange=()=>{tasks[Number(el.dataset.task)].done=el.checked;write("rr_tasks",tasks);});
 document.querySelectorAll("[data-task-delete]").forEach(el=>el.onclick=()=>{tasks.splice(Number(el.dataset.taskDelete),1);write("rr_tasks",tasks);renderProduction();});
 const sel=$("runShowSelect"),previous=sel.value;sel.innerHTML=shows.map((s,i)=>`<option value="${i}">${esc(s.date)} · ${esc(s.time)} · ${esc(s.title)}</option>`).join("")||'<option value="">Noch keine Shows</option>';if(previous)sel.value=previous;
 $("runShowNotes").value=runNotes[sel.value]||"";
}
$("taskForm")?.addEventListener("submit",e=>{e.preventDefault();tasks.push({title:$("taskTitle").value,due:$("taskDue").value,priority:$("taskPriority").value,done:false,created:Date.now()});write("rr_tasks",tasks);e.target.reset();renderProduction();});
$("resetChecklist")?.addEventListener("click",()=>{checklist=defaultChecklist.map((label,i)=>({label,done:false,id:i}));saveChecklist();renderProduction();});
$("saveChecklist")?.addEventListener("click",()=>{saveChecklist();$("runStatus").textContent="CHECKLISTE GESPEICHERT";});
$("runShowSelect")?.addEventListener("change",()=>{$("runShowNotes").value=runNotes[$("runShowSelect").value]||"";});
$("saveRunNotes")?.addEventListener("click",()=>{const id=$("runShowSelect").value;if(id==="")return;$("runStatus").textContent="NOTIZEN GESPEICHERT";runNotes[id]=$("runShowNotes").value;localStorage.setItem("rr_run_notes",JSON.stringify(runNotes));});

// ---- promo planner ----
let promos=read("rr_promos");
function renderPromoImageOptions(){
 const select=$("promoImageAsset");if(!select)return;
 const current=select.value;select.innerHTML='<option value="">Kein Kampagnenbild</option>'+studioMediaAssets.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.file_name)+'</option>').join("");
 if(studioMediaAssets.some(x=>x.id===current))select.value=current;
}
function renderPromos(){
 const host=$("promoList");if(!host)return;
 host.innerHTML=promos.length?promos.slice().reverse().map((p,rev)=>{
  const i=promos.length-1-rev;
  return '<div class="item promo-item">'+(p.imagePath?'<img class="promo-thumb" data-promo-thumb="'+i+'" alt="'+esc(p.imageName||p.name)+'">':"")+'<div class="promo-item-copy"><strong>'+esc(p.name)+'</strong><small>'+esc(p.channel)+' · '+esc(p.date||"Termin offen")+' · '+esc(p.status||"Entwurf")+'</small><p>'+esc(p.text)+'</p><div class="item-actions"><button class="mini" data-copy-promo="'+i+'">TEXT KOPIEREN</button><button class="mini" data-promo-status="'+i+'">STATUS ÄNDERN</button><button class="danger-mini" data-delete-promo="'+i+'">LÖSCHEN</button></div></div></div>';
 }).join(""):'<div class="empty">Noch keine Kampagnen geplant.</div>';
 document.querySelectorAll("[data-copy-promo]").forEach(b=>b.onclick=()=>navigator.clipboard?.writeText(promos[Number(b.dataset.copyPromo)].text));
 document.querySelectorAll("[data-delete-promo]").forEach(b=>b.onclick=()=>{promos.splice(Number(b.dataset.deletePromo),1);write("rr_promos",promos);renderPromos();});
 document.querySelectorAll("[data-promo-status]").forEach(b=>b.onclick=()=>{const p=promos[Number(b.dataset.promoStatus)],states=["Entwurf","Freigegeben","Geplant"];p.status=states[(states.indexOf(p.status||"Entwurf")+1)%states.length];write("rr_promos",promos);renderPromos();});
 document.querySelectorAll("[data-promo-thumb]").forEach(async img=>{const p=promos[Number(img.dataset.promoThumb)];if(p?.imagePath){try{const url=await signedJingleUrl(p.imagePath);img.src=url;img.onclick=()=>openMediaPreview(url,p.imageName||p.name);}catch{img.alt="Kampagnenbild nicht verfügbar";}}});
 renderPromoImageOptions();
}
function rrPromoCopySuggestion(){
 const name=$("promoName").value.trim()||"Reckless Records";
 const channel=$("promoChannel").value,brief=$("promoBrief").value.trim(),date=$("promoDate").value;
 const dateText=date?new Date(date).toLocaleString("de-DE"):"Bald live";
 const message=brief||"Schalte ein, entdecke neue Musik und sei bei der nächsten Sendung dabei.";
 let result="";
 if(channel==="Instagram"||channel==="TikTok")result="🔥 "+name+"\n\n"+message+"\n\n"+dateText+"\n\n#RecklessRecords #Radio #Live";
 else if(channel==="Discord")result="📻 **"+name+"**\n\n"+message+"\n\n"+dateText+"\n\nSchaltet ein und seid dabei!";
 else if(channel==="Facebook")result="📻 "+name+"\n\n"+message+"\n\nTermin: "+dateText+"\n\nReckless Records – einschalten und mitmachen!";
 else result=name+"\n\n"+message+"\n\nTermin: "+dateText+"\n\nJetzt bei Reckless Records einschalten.";
 $("promoText").value=result;
 const status=$("promoStatus");if(status)status.textContent="KANAL-SPEZIFISCHER TEXTVORSCHLAG ERSTELLT · BITTE PRÜFEN UND ANPASSEN";
}
$("promoAssist")?.addEventListener("click",rrPromoCopySuggestion);
$("promoClear")?.addEventListener("click",()=>{$("promoForm").reset();$("promoStatus").textContent="FORMULAR ZURÜCKGESETZT";});
$("promoForm")?.addEventListener("submit",e=>{
 e.preventDefault();
 const image=studioMediaAssets.find(x=>x.id===$("promoImageAsset")?.value)||null;
 promos.push({id:crypto.randomUUID(),name:$("promoName").value,channel:$("promoChannel").value,date:$("promoDate").value,text:$("promoText").value,imageId:image?.id||"",imagePath:image?.object_path||"",imageName:image?.file_name||"",status:$("promoDate").value?"Geplant":"Entwurf",created:Date.now()});
 write("rr_promos",promos);e.target.reset();renderPromos();
 const status=$("promoStatus");if(status)status.textContent="KAMPAGNE GESPEICHERT · NICHT AUTOMATISCH VERÖFFENTLICHT";
});

async function openWebsiteAdmin(){
 const status=$("websiteOpenStatus");
 if(status)status.textContent="ÖFFNE RECKLESS RECORDS WEBSITE …";
 try{
  const result=await window.studioInfo?.openWebsite?.();
  if(!result?.ok)throw new Error("Website-Fenster konnte nicht geöffnet werden.");
  if(status)status.textContent="WEBSITE-FENSTER GEÖFFNET · BASE44 LOGIN BEI BEDARF DURCHFÜHREN";
 }catch(err){if(status)status.textContent="FEHLER: "+(err.message||"Website konnte nicht geöffnet werden.");}
}
$("openWebsiteButton")?.addEventListener("click",openWebsiteAdmin);
document.querySelectorAll("[data-open-website]").forEach(b=>b.addEventListener("click",openWebsiteAdmin));

// ---- Authenticated laut.fm Radioadmin control center ----
const laut=window.studioInfo?.laut;
let lautStations=[],lautUsers=[],lautPlaylists=[],selectedLautPlaylist=null,selectedLautDetail=null;
const lautStationId=()=>Number($("lautStationSelect")?.value||0);
const lautStatus=(id,msg)=>{const el=$(id);if(el)el.textContent=msg;};
function lautErr(e){return e?.message||"Unbekannter laut.fm Fehler";}
async function initLautAdmin(){
 if(!laut)return;
 try{
  const state=await laut.tokenStatus();
  $("lautConnectionState").textContent=state.configured?"TOKEN GESPEICHERT":"NICHT VERBUNDEN";
  $("lautConnectionHint").textContent=state.configured?"Token ist lokal verschlüsselt gespeichert.":"Bitte Radioadmin-Token hinterlegen.";
  if(state.configured)await loadLautStations();
 }catch(e){lautStatus("lautApiStatus","FEHLER: "+lautErr(e));}
}
$("lautTokenSetup")?.addEventListener("click",()=>$("lautTokenPanel").classList.toggle("hidden"));
$("lautSaveToken")?.addEventListener("click",async()=>{
 try{await laut.saveToken($("lautTokenInput").value);$("lautTokenInput").value="";lautStatus("lautTokenStatus","TOKEN VERSCHLÜSSELT GESPEICHERT");await initLautAdmin();}
 catch(e){lautStatus("lautTokenStatus","FEHLER: "+lautErr(e));}
});
$("lautForgetToken")?.addEventListener("click",async()=>{
 if(!confirm("Gespeicherten laut.fm Token von diesem PC löschen?"))return;
 await laut.clearToken();lautStations=[];$("lautStationSelect").innerHTML='<option value="">Nicht verbunden</option>';
 lautStatus("lautTokenStatus","TOKEN GELÖSCHT");await initLautAdmin();
});
async function loadLautStations(){
 try{
  lautStatus("lautApiStatus","LADE DEINE LAUT.FM SENDER …");
  const data=await laut.stations();lautStations=Array.isArray(data)?data:(data?.stations||[]);
  $("lautStationSelect").innerHTML=lautStations.map(st=>`<option value="${Number(st.id)}">${esc(st.name||("Station "+st.id))} · ID ${Number(st.id)}</option>`).join("")||'<option value="">Keine Sender gefunden</option>';
  if(lautStations.length){lautStatus("lautApiStatus",`${lautStations.length} SENDER GEFUNDEN`);await loadLautAdminData();}
  else lautStatus("lautApiStatus","KEINE SENDER FÜR DIESEN TOKEN GEFUNDEN");
 }catch(e){lautStatus("lautApiStatus","API FEHLER: "+lautErr(e));}
}
async function loadLautAdminData(){
 const id=lautStationId();if(!id)return;
 await loadLautPlaylists();
 await Promise.all([loadLautUsers(),loadLautSchedule()]);
 lautStatus("lautApiStatus","LAUT.FM DATEN AKTUALISIERT");
}
async function loadLautUsers(){
 try{
  const data=await laut.users(lautStationId());lautUsers=data?.users||[];
  $("lautUsers").innerHTML=lautUsers.length?lautUsers.map(u=>`<div class="item laut-user"><div><b>${esc([u.name,u.surname].filter(Boolean).join(" ")||u.email||("User "+u.id))}</b><small>${esc(u.email||"")} · ID ${Number(u.id)}</small></div><div class="laut-user-actions"><select data-user-role="${Number(u.id)}"><option value="dj" ${u.role==="dj"?"selected":""}>DJ</option><option value="editor" ${u.role==="editor"?"selected":""}>Editor</option><option value="owner" ${u.role==="owner"?"selected":""}>Owner</option></select><button class="mini" data-remove-user="${Number(u.id)}">ENTFERNEN</button></div></div>`).join(""):'<div class="empty">Noch keine Teammitglieder gefunden.</div>';
  document.querySelectorAll("[data-user-role]").forEach(el=>el.onchange=async()=>{const userId=Number(el.dataset.userRole);if(!confirm("Rolle dieses Teammitglieds wirklich ändern?")){await loadLautUsers();return;}try{await laut.updateUserRole({stationId:lautStationId(),userId,role:el.value});lautStatus("lautApiStatus","DJ-ROLLE AKTUALISIERT");await loadLautUsers();}catch(e){alert(lautErr(e));await loadLautUsers();}});
  document.querySelectorAll("[data-remove-user]").forEach(el=>el.onclick=async()=>{if(!confirm("DJ wirklich aus Reckless Records entfernen?"))return;try{await laut.removeUser({stationId:lautStationId(),userId:Number(el.dataset.removeUser)});await loadLautUsers();lautStatus("lautApiStatus","DJ ENTFERNT");}catch(e){alert(lautErr(e));}});
 }catch(e){$("lautUsers").innerHTML=`<div class="empty">DJ-Liste konnte nicht geladen werden: ${esc(lautErr(e))}</div>`;}
}
$("lautInviteForm")?.addEventListener("submit",async e=>{
 e.preventDefault();try{const result=await laut.inviteUser({stationId:lautStationId(),email:$("lautInviteEmail").value,role:$("lautInviteRole").value});lautStatus("lautInviteStatus",result?.message||"EINLADUNG AN LAUT.FM ÜBERMITTELT");$("lautInviteForm").reset();await loadLautUsers();}
 catch(err){lautStatus("lautInviteStatus","FEHLER: "+lautErr(err));}
});
async function loadLautPlaylists(){
 try{
  const data=await laut.playlists(lautStationId());lautPlaylists=data?.playlists||[];
  $("lautPlaylists").innerHTML=lautPlaylists.length?lautPlaylists.map(pl=>`<button class="playlist-pick ${Number(pl.id)===Number(selectedLautPlaylist)?"selected":""}" data-playlist="${Number(pl.id)}"><span><b>${esc(pl.title||("Playlist "+pl.id))}</b><small>${esc(pl.description||"")} · ${Number(pl.size||0)} Tracks</small></span><i style="background:${/^#[0-9a-fA-F]{6}$/.test(pl.color||"")?pl.color:"#ff7a24"}"></i></button>`).join(""):'<div class="empty">Keine Playlists gefunden.</div>';
  document.querySelectorAll("[data-playlist]").forEach(el=>el.onclick=()=>{selectedLautPlaylist=Number(el.dataset.playlist);loadLautPlaylistDetail();loadLautPlaylists();});
 }catch(e){$("lautPlaylists").innerHTML=`<div class="empty">Playlists konnten nicht geladen werden: ${esc(lautErr(e))}</div>`;}
}
async function loadLautPlaylistDetail(){
 if(!selectedLautPlaylist)return;
 try{
  const data=await laut.playlist({stationId:lautStationId(),playlistId:selectedLautPlaylist});selectedLautDetail=data;
  const entries=data.entries||[];
  $("lautPlaylistDetail").innerHTML=`<div class="playlist-edit-head"><h3>${esc(data.title||"Playlist")}</h3><span>${entries.length} Einträge</span></div>
  <div class="playlist-properties"><label>TITEL<input id="lautEditPlaylistTitle" value="${esc(data.title||"")}"></label><label>BESCHREIBUNG<input id="lautEditPlaylistDescription" value="${esc(data.description||"")}"></label><label>FARBE<input id="lautEditPlaylistColor" type="color" value="${/^#[0-9a-fA-F]{6}$/.test(data.color||"")?data.color:"#ff7a24"}"></label><label class="inline-check"><input id="lautEditPlaylistShuffle" type="checkbox" ${data.shuffled?"checked":""}> Zufällige Wiedergabe</label><button class="glowbtn full" id="lautSavePlaylist">PLAYLIST SPEICHERN</button><button class="ghost full" id="lautDeletePlaylist">PLAYLIST LÖSCHEN</button></div>
  <div class="panel-title">TRACKS IN DIESER PLAYLIST · SORTIEREN & VERSCHIEBEN</div><div class="itemlist" id="lautTrackEntries">${entries.map((en,i)=>{const track=en.track||en.song||en;const title=track.title||track.name||en.title||"Titel wird gesucht …";const artist=track.artist?.name||track.artist_name||en.artist||"";return `<div class="item track-entry" draggable="true" data-track-row="${i}" data-track-id="${Number(en.track_id)}"><span class="drag-handle">☰</span><span class="laut-track-label"><b>${esc(title)}</b><small>${esc(artist||"laut.fm Track")} · ID ${Number(en.track_id)}</small></span><div class="item-actions"><button class="mini" data-track-up="${i}" ${i===0?"disabled":""}>↑</button><button class="mini" data-track-down="${i}" ${i===entries.length-1?"disabled":""}>↓</button><button class="mini" data-track-move="${Number(en.track_id)}">VERSCHIEBEN</button><button class="danger-mini" data-remove-track="${Number(en.track_id)}">ENTFERNEN</button></div></div>`;}).join("")||'<div class="empty">Noch keine Tracks vorhanden.</div>'}</div><button class="glowbtn full" id="lautSaveTrackOrder">REIHENFOLGE AUF LAUT.FM SPEICHERN</button><p class="muted tiny">Die Reihenfolge wird durch erneutes Einfügen der Tracks übertragen. Bei einem API-Fehler bitte die Playlist neu laden und prüfen.</p>
  <div class="panel-title">TRACK IN LAUT.FM SUCHEN</div><form id="lautTrackSearchForm" class="laut-create"><label>ARTIST ODER TITEL<input id="lautTrackSearch" placeholder="Suchbegriff" required></label><button class="ghost full">SUCHEN</button></form><div id="lautTrackSearchResults" class="itemlist"></div>`;
  $("lautSavePlaylist").onclick=async()=>{try{await laut.updatePlaylist({stationId:lautStationId(),playlistId:selectedLautPlaylist,title:$("lautEditPlaylistTitle").value,description:$("lautEditPlaylistDescription").value,color:$("lautEditPlaylistColor").value,shuffled:$("lautEditPlaylistShuffle").checked});lautStatus("lautApiStatus","PLAYLIST GESPEICHERT");await loadLautPlaylists();await loadLautPlaylistDetail();}catch(e){alert(lautErr(e));}};
  $("lautDeletePlaylist").onclick=async()=>{if(!confirm("Playlist endgültig bei laut.fm löschen?"))return;try{await laut.deletePlaylist({stationId:lautStationId(),playlistId:selectedLautPlaylist});selectedLautPlaylist=null;$("lautPlaylistDetail").textContent="Playlist gelöscht.";await loadLautPlaylists();}catch(e){alert(lautErr(e));}};
  document.querySelectorAll("[data-remove-track]").forEach(btn=>btn.onclick=async()=>{if(!confirm("Track aus Playlist entfernen?"))return;try{await laut.removeTrack({stationId:lautStationId(),playlistId:selectedLautPlaylist,trackId:Number(btn.dataset.removeTrack)});await loadLautPlaylistDetail();await loadLautPlaylists();}catch(e){alert(lautErr(e));}});
  const unresolved=entries.filter(en=>!(en.track?.title||en.song?.title||en.title||en.track?.name||en.song?.name));
  if(unresolved.length&&window.studioInfo?.laut?.tracksByIds){
   try{
    const response=await laut.tracksByIds({stationId:lautStationId(),trackIds:unresolved.map(en=>Number(en.track_id)).filter(Number.isInteger)});
    const tracks=Array.isArray(response)?response:(response?.tracks||[]);
    for(const track of tracks){
     const row=$("lautTrackEntries").querySelector('[data-track-id="'+Number(track.id)+'"] .laut-track-label');
     if(row)row.innerHTML="<b>"+esc(track.title||"Unbekannter Titel")+"</b><small>"+esc(track.artist?.name||track.artist_name||"Unbekannter Interpret")+" · ID "+Number(track.id)+"</small>";
    }
   }catch(error){console.warn("laut.fm Track-Metadaten nicht verfügbar:",error);}
  }
  let order=entries.map(en=>Number(en.track_id));
  const redrawOrder=()=>{const box=$("lautTrackEntries");box.querySelectorAll("[data-track-row]").forEach((row,i)=>{row.dataset.trackRow=i;row.querySelector("span:nth-child(2)").innerHTML="Track-ID <b>"+order[i]+"</b>";row.querySelector("[data-track-up]").disabled=i===0;row.querySelector("[data-track-down]").disabled=i===order.length-1;row.querySelector("[data-track-up]").dataset.trackUp=i;row.querySelector("[data-track-down]").dataset.trackDown=i;});};
  $("lautTrackEntries").querySelectorAll("[data-track-up],[data-track-down]").forEach(btn=>btn.onclick=()=>{const i=Number(btn.dataset.trackUp??btn.dataset.trackDown),j=i+(btn.dataset.trackUp!==undefined?-1:1);[order[i],order[j]]=[order[j],order[i]];redrawOrder();});
  $("lautTrackEntries").querySelectorAll("[data-track-row]").forEach(row=>{row.addEventListener("dragstart",e=>e.dataTransfer.setData("text/plain",row.dataset.trackRow));row.addEventListener("dragover",e=>e.preventDefault());row.addEventListener("drop",e=>{e.preventDefault();const from=Number(e.dataTransfer.getData("text/plain")),to=Number(row.dataset.trackRow);if(from===to)return;const [v]=order.splice(from,1);order.splice(to,0,v);redrawOrder();});});
  $("lautSaveTrackOrder").onclick=async()=>{if(!confirm("Die komplette Reihenfolge dieser Playlist bei laut.fm neu speichern?"))return;try{await laut.reorderTracks({stationId:lautStationId(),playlistId:selectedLautPlaylist,trackIds:order});lautStatus("lautApiStatus","TRACK-REIHENFOLGE GESPEICHERT");await loadLautPlaylistDetail();}catch(e){alert(lautErr(e));}};
  document.querySelectorAll("[data-track-move]").forEach(btn=>btn.onclick=async()=>{const choices=lautPlaylists.filter(p=>Number(p.id)!==Number(selectedLautPlaylist));if(!choices.length){lautStatus("lautApiStatus","KEINE ANDERE PLAYLIST VERFÜGBAR");return;}const target=await studioInputDialog({title:"Track verschieben",message:"Wähle die Ziel-Playlist aus.",choices:choices.map(p=>({value:p.id,label:p.id+" · "+p.title})),confirmLabel:"TRACK VERSCHIEBEN"});if(!target)return;try{await laut.moveTrack({stationId:lautStationId(),fromPlaylistId:selectedLautPlaylist,toPlaylistId:Number(target),trackId:Number(btn.dataset.trackMove)});await loadLautPlaylistDetail();await loadLautPlaylists();lautStatus("lautApiStatus","TRACK VERSCHOBEN");}catch(e){alert(lautErr(e));}});
  $("lautTrackSearchForm").onsubmit=async e=>{e.preventDefault();try{const result=await laut.searchTracks({stationId:lautStationId(),query:$("lautTrackSearch").value});const rows=Array.isArray(result)?result:(result?.tracks||[]);$("lautTrackSearchResults").innerHTML=rows.slice(0,30).map(t=>'<div class="item"><span><b>'+esc(t.artist||"Unbekannt")+' — '+esc(t.title||"Ohne Titel")+'</b><small>ID '+Number(t.id)+'</small></span><button class="mini" data-add-found="'+Number(t.id)+'">HINZUFÜGEN</button></div>').join("")||'<div class="empty">Keine Treffer.</div>';document.querySelectorAll("[data-add-found]").forEach(b=>b.onclick=async()=>{try{await laut.addTrack({stationId:lautStationId(),playlistId:selectedLautPlaylist,trackId:Number(b.dataset.addFound)});await loadLautPlaylistDetail();await loadLautPlaylists();}catch(err){alert(lautErr(err));}});}catch(err){$("lautTrackSearchResults").textContent=lautErr(err);}};

 }catch(e){$("lautPlaylistDetail").textContent="Fehler: "+lautErr(e);}
}
$("lautCreatePlaylistForm")?.addEventListener("submit",async e=>{
 e.preventDefault();try{const data=await laut.createPlaylist({stationId:lautStationId(),title:$("lautNewPlaylistTitle").value,description:$("lautNewPlaylistDesc").value,color:$("lautNewPlaylistColor").value,shuffled:false});selectedLautPlaylist=data?.id||null;e.target.reset();await loadLautPlaylists();if(selectedLautPlaylist)await loadLautPlaylistDetail();lautStatus("lautApiStatus","PLAYLIST ERSTELLT");}catch(err){alert(lautErr(err));}
});
$("lautAddTrackForm")?.addEventListener("submit",async e=>{
 e.preventDefault();if(!selectedLautPlaylist){alert("Bitte zuerst eine Playlist auswählen.");return;}try{await laut.addTrack({stationId:lautStationId(),playlistId:selectedLautPlaylist,trackId:Number($("lautTrackId").value)});$("lautTrackId").value="";await loadLautPlaylistDetail();await loadLautPlaylists();lautStatus("lautApiStatus","TRACK ZUR PLAYLIST HINZUGEFÜGT");}catch(err){alert(lautErr(err));}
});
$("lautUploadTrackForm")?.addEventListener("submit",async e=>{
 e.preventDefault();const file=$("lautUploadFile").files[0];
 if(!file||!selectedLautPlaylist){alert("Bitte MP3-Datei und Ziel-Playlist auswählen.");return;}
 if(file.size>100*1024*1024){alert("Datei ist größer als 100 MB.");return;}
 if(!$("lautUploadRights").checked){alert("Bitte die Uploadbedingungen bestätigen.");return;}
 $("lautUploadStatus").textContent="UPLOAD LÄUFT · "+file.name;
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());
  const result=await laut.uploadTrack({stationId:lautStationId(),bytes,fileName:file.name,mimeType:file.type||"audio/mpeg",title:$("lautUploadTitle").value.trim(),artist:$("lautUploadArtist").value.trim()});
  const trackId=Number(result?.id||result?.track_id);
  if(trackId){await laut.addTrack({stationId:lautStationId(),playlistId:selectedLautPlaylist,trackId});}
  $("lautUploadStatus").textContent="UPLOAD ÜBERMITTELT"+(trackId?" · TRACK #"+trackId+" ZUR PLAYLIST HINZUGEFÜGT":" · bitte Verarbeitungsstatus prüfen");
  e.target.reset();await loadLautPlaylistDetail();await loadLautPlaylists();
 }catch(err){$("lautUploadStatus").textContent="UPLOAD FEHLGESCHLAGEN: "+lautErr(err);}
});
let lautScheduleDraft=null;
function renderLautScheduleEditor(){
 const data=lautScheduleDraft;if(!data)return;
 const entries=Array.isArray(data.entries)?data.entries:[];
 $("lautScheduleMeta").textContent="PLAN #"+(data.id??"—")+" · STATION "+(data.station_id??lautStationId())+" · "+entries.length+" SLOTS · BASIS-PLAYLIST "+(data.base_playlist_id??"—");
 $("lautScheduleEntries").innerHTML=entries.length?entries.map((entry,i)=>{
  const pl=lautPlaylists.find(item=>Number(item.id)===Number(entry.playlist_id));
  const playlistName=entry.playlist?.title||entry.playlist_name||entry.title||pl?.title||("Playlist "+(entry.playlist_id??"unbekannt"));
  return '<div class="laut-slot" draggable="true" data-slot-index="'+i+'"><div class="laut-slot-number">'+String(i+1).padStart(2,"0")+'</div><div class="laut-slot-fields"><div class="laut-slot-name"><small>SENDUNG / PLAYLIST</small><strong>'+esc(playlistName)+'</strong></div><label>PLAYLIST-ID<input type="number" min="1" data-slot-field="playlist_id" data-index="'+i+'" value="'+esc(entry.playlist_id??"")+'"></label><label>DAUER (MIN.)<input type="number" min="1" max="1440" data-slot-field="duration" data-index="'+i+'" value="'+esc(entry.duration??"")+'"></label><label>SLOT<input type="number" min="0" data-slot-field="slot" data-index="'+i+'" value="'+esc(entry.slot??i)+'"></label><div class="laut-slot-added"><small>HINZUGEFÜGT</small><span>'+esc(entry.added_at?new Date(entry.added_at).toLocaleString("de-DE"):"—")+'</span><small>VON: '+esc(entry.added_by??"—")+'</small></div></div><div class="laut-slot-tools"><button class="mini" type="button" data-slot-up="'+i+'" '+(i===0?"disabled":"")+'>↑</button><button class="mini" type="button" data-slot-down="'+i+'" '+(i===entries.length-1?"disabled":"")+'>↓</button><button class="danger-mini" type="button" data-slot-remove="'+i+'">ENTFERNEN</button></div></div>';
 }).join(""):'<div class="empty">Keine Slots im Sendeplan. Über „+ Slot“ kannst du einen Eintrag vorbereiten.</div>';
 $("lautScheduleEntries").querySelectorAll("[data-slot-field]").forEach(input=>input.addEventListener("change",()=>{const idx=Number(input.dataset.index),key=input.dataset.slotField,value=Number(input.value);if(!Number.isFinite(value)||value<0||(key!=="slot"&&value<1)){input.value=lautScheduleDraft.entries[idx][key]??"";return;}lautScheduleDraft.entries[idx][key]=value;syncLautScheduleJson();renderLautScheduleEditor();}));
 $("lautScheduleEntries").querySelectorAll("[data-slot-remove]").forEach(b=>b.onclick=()=>{lautScheduleDraft.entries.splice(Number(b.dataset.slotRemove),1);lautScheduleDraft.entries.forEach((e,i)=>e.slot=i);syncLautScheduleJson();renderLautScheduleEditor();});
 $("lautScheduleEntries").querySelectorAll("[data-slot-up],[data-slot-down]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.slotUp??b.dataset.slotDown),j=i+(b.dataset.slotUp!==undefined?-1:1);if(j<0||j>=entries.length)return;[entries[i],entries[j]]=[entries[j],entries[i]];entries.forEach((e,n)=>e.slot=n);syncLautScheduleJson();renderLautScheduleEditor();});
 $("lautScheduleEntries").querySelectorAll(".laut-slot").forEach(card=>{card.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",card.dataset.slotIndex);e.dataTransfer.effectAllowed="move";});card.addEventListener("dragover",e=>{e.preventDefault();card.classList.add("drop-target");});card.addEventListener("dragleave",()=>card.classList.remove("drop-target"));card.addEventListener("drop",e=>{e.preventDefault();card.classList.remove("drop-target");const from=Number(e.dataTransfer.getData("text/plain")),to=Number(card.dataset.slotIndex);if(from===to||!Number.isInteger(from))return;const [moved]=entries.splice(from,1);entries.splice(to,0,moved);entries.forEach((x,n)=>x.slot=n);syncLautScheduleJson();renderLautScheduleEditor();});});
}
function syncLautScheduleJson(){if(lautScheduleDraft)$("lautScheduleJson").value=JSON.stringify(lautScheduleDraft,null,2);}
async function loadLautSchedule(){
 try{
  const data=await laut.schedule(lautStationId());lautScheduleDraft=Array.isArray(data)?(data[0]||{entries:[]}):data||{entries:[]};
  if(!Array.isArray(lautScheduleDraft.entries))lautScheduleDraft.entries=[];
  $("lautScheduleJson").value=JSON.stringify(lautScheduleDraft,null,2);renderLautScheduleEditor();
  lautStatus("lautScheduleStatus","SENDEPLAN VOM LAUT.FM SERVER GELADEN · "+lautScheduleDraft.entries.length+" SLOTS");
 }catch(e){lautStatus("lautScheduleStatus","FEHLER: "+lautErr(e));$("lautScheduleMeta").textContent="SENDEPLAN NICHT VERFÜGBAR";}
}
$("lautReloadSchedule")?.addEventListener("click",()=>{if(confirm("Lokale, noch nicht gespeicherte Änderungen verwerfen und den Serverplan neu laden?"))loadLautSchedule();});
$("lautAddSlot")?.addEventListener("click",()=>{if(!lautScheduleDraft)return;lautScheduleDraft.entries.push({added_at:new Date().toISOString(),added_by:null,duration:30,playlist_id:null,slot:lautScheduleDraft.entries.length});syncLautScheduleJson();renderLautScheduleEditor();});
$("lautScheduleJson")?.addEventListener("change",()=>{try{const parsed=JSON.parse($("lautScheduleJson").value);if(!parsed||typeof parsed!=="object"||!Array.isArray(parsed.entries))throw new Error("Es wird ein Objekt mit entries-Array erwartet.");lautScheduleDraft=parsed;renderLautScheduleEditor();lautStatus("lautScheduleStatus","JSON ÜBERNOMMEN · VISUELLE ANSICHT AKTUALISIERT");}catch(e){lautStatus("lautScheduleStatus","JSON FEHLER: "+e.message);}});
$("lautSaveSchedule")?.addEventListener("click",async()=>{
 let schedule;try{schedule=JSON.parse($("lautScheduleJson").value);}catch{lautStatus("lautScheduleStatus","UNGÜLTIGES JSON – NICHT GESPEICHERT");return;}
 if(!schedule||typeof schedule!=="object"||!Array.isArray(schedule.entries)){lautStatus("lautScheduleStatus","UNGÜLTIGER PLAN: entries-ARRAY FEHLT");return;}
 const ids=new Set();for(const [i,e] of schedule.entries.entries()){if(!Number.isInteger(Number(e.playlist_id))||Number(e.playlist_id)<1){lautStatus("lautScheduleStatus","SLOT "+(i+1)+": GÜLTIGE PLAYLIST-ID FEHLT");return;}if(!Number.isInteger(Number(e.duration))||Number(e.duration)<1||Number(e.duration)>1440){lautStatus("lautScheduleStatus","SLOT "+(i+1)+": DAUER MUSS 1–1440 MINUTEN SEIN");return;}if(!Number.isInteger(Number(e.slot))||Number(e.slot)<0||ids.has(Number(e.slot))){lautStatus("lautScheduleStatus","SLOT-POSITIONEN MÜSSEN EINDEUTIG UND AB 0 SEIN");return;}ids.add(Number(e.slot));}
 if(!confirm("Den vollständigen Sendeplan mit "+schedule.entries.length+" Slots wirklich an laut.fm übertragen?"))return;
 try{await laut.updateSchedule({stationId:lautStationId(),schedule});lautStatus("lautScheduleStatus","SENDEPLAN ERFOLGREICH ÜBERTRAGEN · SERVER WIRD NEU EINGELESEN");await loadLautSchedule();}
 catch(e){lautStatus("lautScheduleStatus","FEHLER: "+lautErr(e));}
});
$("lautStationSelect")?.addEventListener("change",()=>{selectedLautPlaylist=null;loadLautAdminData();});
$("lautLoadAll")?.addEventListener("click",loadLautAdminData);
document.querySelectorAll("[data-laut-tab]").forEach(btn=>btn.addEventListener("click",()=>{
 document.querySelectorAll("[data-laut-tab]").forEach(b=>b.classList.toggle("active",b===btn));
 document.querySelectorAll(".laut-panel").forEach(p=>p.classList.toggle("active",p.id==="laut-"+btn.dataset.lautTab));
}));

function render(){
 $("showCount").textContent=shows.length;$("articleCount").textContent=articles.length;
 $("showList").innerHTML=shows.length?shows.slice().reverse().map((s,i)=>`<div class="item"><strong>${esc(s.title)}</strong><small>${esc(s.date)} · ${esc(s.time)} · ${esc(s.host||"Kein Moderator")} · ${esc(s.type)}</small><div class="item-actions"><button class="mini" onclick="deleteShow(${shows.length-1-i})">LÖSCHEN</button></div></div>`).join(""):'<div class="empty">Noch keine Shows geplant.</div>';
 $("articleList").innerHTML=articles.length?articles.slice().reverse().map((a,i)=>`<div class="item article-list-item">${a.imagePath?`<img class="article-list-thumb" data-article-thumb="${articles.length-1-i}" alt="${esc(a.imageName||a.title)}">`:""}<div class="article-list-copy"><strong>${esc(a.title)}</strong><small>${esc(a.category)} · ${esc(a.author||"Redaktion")} · ${esc(a.status||"Entwurf")}${a.publishAt?" · Geplant: "+esc(a.publishAt):""} · ${Number(a.gallery?.length||0)} Galeriebilder</small></div><div class="item-actions"><button class="mini" onclick="editArticle(${articles.length-1-i})">BEARBEITEN</button><button class="mini" onclick="deleteArticle(${articles.length-1-i})">LÖSCHEN</button></div></div>`).join(""):'<div class="empty">Noch keine Artikel gespeichert.</div>';
 renderArticleImageThumbs();
 $("publishItem").innerHTML=( $("publishType").value==="article"?articles.map((a,i)=>`<option value="${i}">${esc(a.title)}</option>`):shows.map((s,i)=>`<option value="${i}">${esc(s.title)}</option>`)).join("")||'<option value="">Keine Inhalte vorhanden</option>';
 $("activity").innerHTML=[...articles.map(a=>({name:"Artikel: "+a.title,date:a.saved})),...shows.map(s=>({name:"Show: "+s.title,date:s.saved}))].sort((a,b)=>b.date-a.date).slice(0,8).map(x=>`<div class="item"><strong>${esc(x.name)}</strong><small>${new Date(x.date).toLocaleString("de-DE")}</small></div>`).join("")||'<div class="empty">Noch keine Aktivitäten. Lege deine erste Show oder deinen ersten Artikel an.</div>';
 drawTimeline();
}
window.deleteShow=i=>{const item=shows[i];if(item?.id){const ids=JSON.parse(localStorage.getItem("rr_deleted_show_ids")||"[]");ids.push(item.id);localStorage.setItem("rr_deleted_show_ids",JSON.stringify([...new Set(ids)]));}shows.splice(i,1);write("rr_shows",shows);syncCloudShows(true);render()};
window.deleteArticle=i=>{const article=articles[i];if(article?.id){const ids=JSON.parse(localStorage.getItem("rr_deleted_article_ids")||"[]");ids.push(article.id);localStorage.setItem("rr_deleted_article_ids",JSON.stringify([...new Set(ids)]));}articles.splice(i,1);write("rr_articles",articles);syncCloudArticles(true);render()};
window.editArticle=i=>{const a=articles[i];if(!a)return;articleEditingId=a.id||null;$("articleTitle").value=a.title;$("articleCategory").value=a.category;$("articleAuthor").value=a.author;$("articleExcerpt").value=a.excerpt;$("articleBody").value=a.body;$("articleImageAsset").value=a.imageId||"";$("articleImageFile").value="";$("articleSeoTitle").value=a.seoTitle||"";$("articleSeoDescription").value=a.seoDescription||"";$("articleStatus").value=a.status||"Entwurf";$("articlePublishAt").value=a.publishAt||"";articleGalleryItems=Array.isArray(a.gallery)?a.gallery.slice():[];articleGalleryNewFiles=[];articleGalleryObjectUrls.forEach(url=>URL.revokeObjectURL(url));articleGalleryObjectUrls=[];if(a.imagePath)setArticleImagePreview({object_path:a.imagePath,file_name:a.imageName||a.title});else setArticleImagePreview(null);renderArticleGalleryOptions();renderArticleGalleryPreview();articles.splice(i,1);write("rr_articles",articles);renderArticleLivePreview();render();window.scrollTo(0,0)};
$("showForm").onsubmit=e=>{e.preventDefault();const block={title:$("showTitle").value,time:$("showTime").value,date:selectedDate,duration:Number($("showDuration").value),host:$("showHost").value,type:$("showType").value,saved:Date.now()};
 if(findOverlap(block,-1)){showWarning("ZEITKONFLIKT: Dieser Block überschneidet sich mit einem vorhandenen Block am "+selectedDate+". Bitte ändere Startzeit oder Dauer.");return;}
 shows.push(block);write("rr_shows",shows);syncCloudShows(true);e.target.reset();$("showTime").value="18:00";render();};
function blocksForDay(){return shows.map((s,i)=>({...s,_index:i})).filter(s=>s.date===selectedDate).sort((a,b)=>a.time.localeCompare(b.time));}
function rrPlannerTrackKey(track){return String(track?.cloudId||track?.localBlobKey||"");}
function rrPlannerTrackById(id){return rrTracks.find(t=>rrPlannerTrackKey(t)===String(id))||null;}
async function rrPlannerTrackDuration(track){
 const known=Number(track?.duration_seconds||track?.durationSeconds||track?.duration);
 if(Number.isFinite(known)&&known>0)return known;
 const url=await rrTrackUrl(track),audio=new Audio();
 audio.preload="metadata";audio.src=url;
 try{
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error("Zeitüberschreitung beim Lesen der Songlänge.")),12000);
   audio.onloadedmetadata=()=>{clearTimeout(timer);resolve();};
   audio.onerror=()=>{clearTimeout(timer);reject(new Error("Song-Metadaten konnten nicht gelesen werden."));};
   audio.load();
  });
  return Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:null;
 }finally{audio.removeAttribute("src");audio.load();}
}
function rrPlannerSongBlock(track,time){
 const seconds=Number(track.duration_seconds||track.durationSeconds||0);
 return {title:(track.title||track.file_name||"Unbekannter Titel")+" — "+(track.artist||"Unbekannter Interpret"),type:"Song",time,date:selectedDate,duration:Math.max(1,Math.ceil((seconds||300)/60)),trackId:rrPlannerTrackKey(track),trackTitle:track.title||track.file_name||"Unbekannter Titel",trackArtist:track.artist||"",trackDurationSeconds:seconds||null,host:"",saved:Date.now()};
}

function minutesOf(s){const [h,m]=(s.time||"18:00").split(":").map(Number);return h*60+m;}
function findOverlap(candidate,ignoreIndex){
 const a=minutesOf(candidate),b=a+Number(candidate.duration||10);
 return shows.find((s,i)=>i!==ignoreIndex&&s.date===(candidate.date||selectedDate)&&a<minutesOf(s)+Number(s.duration||10)&&b>minutesOf(s));
}
function showWarning(msg){const w=$("scheduleWarning");w.hidden=false;w.textContent=msg;}
function clearWarning(){const w=$("scheduleWarning");w.hidden=true;w.textContent="";}

function plannerWeekDates(anchor=selectedDate){
 const monday=new Date(anchor+"T12:00:00");
 monday.setDate(monday.getDate()-((monday.getDay()+6)%7));
 return Array.from({length:7},(_,offset)=>{
  const date=new Date(monday);date.setDate(monday.getDate()+offset);
  const iso=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
  return {date,iso};
 });
}
function renderPlannerWeek(){
 const grid=$("plannerWeekGrid"),caption=$("plannerWeekCaption");
 if(!grid||!caption)return;
 const week=plannerWeekDates(),first=week[0].date,last=week[6].date;
 const fmt=date=>date.toLocaleDateString("de-DE",{day:"2-digit",month:"2-digit"});
 const count=shows.filter(show=>week.some(day=>day.iso===show.date)).length;
 caption.textContent=fmt(first)+" – "+fmt(last)+" · "+count+" PROGRAMMBLÖCKE";
 const weekday=["MO","DI","MI","DO","FR","SA","SO"];
 const typeClass={Song:"song",Moderation:"moderation",Werbung:"werbung",News:"news",Traffic:"traffic",Interview:"interview",Intro:"intro",Jingle:"jingle",Custom:"custom",Artikel:"artikel"};
 grid.innerHTML=week.map((day,dayIndex)=>{
  const items=shows.map((show,index)=>({...show,_index:index})).filter(show=>show.date===day.iso).sort((a,b)=>a.time.localeCompare(b.time));
  const events=items.map(item=>'<button type="button" class="planner-week-event '+(typeClass[item.type]||"song")+'" data-week-block="'+item._index+'" data-week-date="'+item.date+'" title="Öffnen und im Tagesplan bearbeiten"><span class="planner-week-event-time">'+esc(item.time||"")+' · '+Number(item.duration||10)+' MIN</span><b>'+esc(item.title||"Unbenannter Block")+'</b><small>'+esc(item.type||"Block")+(item.host?" · "+esc(item.host):"")+'</small></button>').join("");
  return '<section class="planner-week-day"><button type="button" class="planner-week-day-head" data-week-day="'+day.iso+'"><b>'+weekday[dayIndex]+'</b><span>'+fmt(day.date)+'</span><em>'+items.length+' '+(items.length===1?"BLOCK":"BLÖCKE")+'</em></button><div class="planner-week-events">'+(events||'<div class="planner-week-empty">Keine Blöcke</div>')+'</div></section>';
 }).join("");
 grid.querySelectorAll("[data-week-day]").forEach(button=>button.addEventListener("click",()=>{
  selectedDate=button.dataset.weekDay;plannerViewMode="day";clearWarning();render();
 }));
 grid.querySelectorAll("[data-week-block]").forEach(button=>button.addEventListener("click",()=>{
  const index=Number(button.dataset.weekBlock);
  selectedDate=button.dataset.weekDate;plannerViewMode="day";clearWarning();render();
  document.querySelector('[data-block="'+index+'"]')?.click();
 }));
}

function drawTimeline(){
 const hours=$("timelineHours");if(!hours)return;
 const isWeek=plannerViewMode==="week";
 document.querySelector(".timeline-panel")?.classList.toggle("week-mode",isWeek);
 document.querySelector(".broadcast-layout")?.classList.toggle("week-mode",isWeek);
 $("plannerWeekScroll").hidden=!isWeek;
 $("plannerDayView")?.classList.toggle("active",!isWeek);
 $("plannerWeekView")?.classList.toggle("active",isWeek);
 $("plannerDayView")?.setAttribute("aria-pressed",String(!isWeek));
 $("plannerWeekView")?.setAttribute("aria-pressed",String(isWeek));
 $("clearDayBlocks")?.toggleAttribute("hidden",isWeek);
 renderPlannerWeek();
 const hourTabs=$("plannerHourTabs");
 if(hourTabs){
  hourTabs.innerHTML=Array.from({length:16},(_,i)=>{const hour=i+8;return '<button type="button" class="hour-tab" data-hour="'+hour+'">'+String(hour).padStart(2,"0")+':00</button>';}).join("");
  hourTabs.querySelectorAll("[data-hour]").forEach(tab=>tab.addEventListener("click",()=>{
   const hour=Number(tab.dataset.hour),scroll=$("timelineScroll"),timeline=$("timeline");
   const target=(hour-8)/16*timeline.scrollWidth;
   scroll.scrollTo({left:Math.max(0,Math.min(scroll.scrollWidth-scroll.clientWidth,target)),behavior:"smooth"});
   hourTabs.querySelectorAll(".hour-tab").forEach(x=>x.classList.toggle("active",x===tab));
  }));
 }

 document.querySelectorAll(".block-tool").forEach(tool=>{
  tool.setAttribute("draggable","true");
  tool.ondragstart=e=>{e.dataTransfer.effectAllowed="copy";const payload="new:"+tool.dataset.type;e.dataTransfer.setData("application/x-reckless-block",payload);e.dataTransfer.setData("text/plain",payload);};
 });
 $("planDate").value=selectedDate;
 hours.innerHTML=Array.from({length:17},(_,i)=>`<span>${String(i+8).padStart(2,"0")}:00</span>`).join("");
 const blocks=$("timelineBlocks"),day=blocksForDay();
 const colors={Song:"song",Moderation:"moderation",Werbung:"werbung",News:"news",Traffic:"traffic",Interview:"interview",Intro:"intro",Jingle:"jingle",Custom:"custom",Artikel:"artikel"};
 blocks.innerHTML=day.map((s,row)=>{const mins=minutesOf(s)-480,left=Math.max(0,Math.min(100,mins/960*100)),width=Math.max(.25,Number(s.duration||10)/960*100),top=8+row*54;const linked=s.trackId?" · ♪ "+(s.trackArtist||""):"";return `<button type="button" draggable="false" class="time-block ${colors[s.type]||"song"}" data-block="${s._index}" style="left:${left}%;width:${width}%;top:${top}px" title="Ziehen zum Verschieben · Anklicken zum Bearbeiten"><span><b>${esc(s.title)}</b> · ${esc(s.time)} · ${Number(s.duration||10)} min${linked?esc(linked):s.host?" · "+esc(s.host):""}</span><i class="resize-handle" title="Dauer ziehen"></i></button>`}).join("");
  if(!day.length)blocks.innerHTML='<div class="timeline-empty-hint"><b>NOCH KEINE PROGRAMMBLÖCKE</b><span>Links einen Block anlegen, einen Typ hierher ziehen oder direkt in die Zeitachse klicken.</span></div>';
 const blocksHeight=Math.max(860,day.length*54+90);blocks.style.height=blocksHeight+"px";$("timeline").style.height=(blocksHeight+36)+"px";
 $("timelineSummary").textContent=day.length+" PROGRAMMBLÖCKE · "+new Date(selectedDate+"T12:00:00").toLocaleDateString("de-DE");
 $("blockStats").innerHTML=["Song","Moderation","Werbung","Jingle","News","Traffic","Interview","Intro","Custom","Artikel"].map(t=>`<div class="statline"><span>${t}</span><b>${day.filter(x=>x.type===t).length}</b></div>`).join("");
 const detail=(index)=>{
  const s=shows[index];if(!s)return;
  blocks.querySelectorAll(".time-block").forEach(x=>x.classList.toggle("selected",Number(x.dataset.block)===index));
  $("blockDetails").innerHTML=`<div class="detail-label">BLOCK BEARBEITEN</div>
  <label>TITEL<input id="editShowTitle" value="${esc(s.title)}"></label>
  <label>TYP<select id="editShowType">${["Moderation","Song","Werbung","Jingle","News","Traffic","Interview","Intro","Custom","Artikel"].map(t=>`<option ${s.type===t?"selected":""}>${t}</option>`).join("")}</select></label>
  <div class="two"><label>DATUM<input id="editShowDate" type="date" value="${esc(s.date)}"></label><label>START<input id="editShowTime" type="time" value="${esc(s.time)}"></label></div>
  <label>DAUER<select id="editShowDuration">${[...new Set([5,10,15,20,30,45,60,90,120,180,240,Number(s.duration||10)])].sort((a,b)=>a-b).map(n=>`<option value="${n}" ${Number(s.duration||10)===n?"selected":""}>${n} Minuten</option>`).join("")}</select></label>
  ${s.type==="Song"?`<div class="detail-label">MUSIKBIBLIOTHEK</div><label>VERKNÜPFTER SONG<select id="editShowTrack"><option value="">Song-Verknüpfung entfernen</option>${rrTracks.map(t=>{const key=rrPlannerTrackKey(t);return key?`<option value="${esc(key)}" ${key===String(s.trackId||"")?"selected":""}>${esc(t.title||t.file_name||"Unbekannter Titel")} — ${esc(t.artist||"Unbekannter Interpret")}</option>`:"";}).join("")}</select></label>`: ""}
  <label>MODERATOR / NOTIZ<input id="editShowHost" value="${esc(s.host||"")}"></label>
  <label id="editShowMediaWrap" style="${["Jingle","Werbung"].includes(s.type)?"":"display:none"}">PRIVATE AUDIO-DATEI<select id="editShowMedia"><option value="">Keine Datei zugeordnet</option>${privateJingles.map(asset=>`<option value="${esc(asset.object_path)}" ${String(s.mediaPath||"")===String(asset.object_path)?"selected":""}>${esc(asset.file_name||"Privates Audio")} · ${esc(asset.alt_text||"")}</option>`).join("")}</select></label>
  <div class="row"><button class="glowbtn" id="saveShowEdit" type="button">ÄNDERUNGEN SPEICHERN</button><button class="mini" id="duplicateShow" type="button">DUPLIZIEREN</button><button class="mini" id="repeatShowWeekly" type="button">4 WOCHEN WIEDERHOLEN</button></div>
  <button class="danger-mini" id="removeShow" type="button">BLOCK LÖSCHEN</button>`;
  $("editShowType").onchange=()=>{const mediaWrap=$("editShowMediaWrap");if(mediaWrap)mediaWrap.style.display=["Jingle","Werbung"].includes($("editShowType").value)?"":"none";};
  $("saveShowEdit").onclick=async()=>{const proposed={...s,title:$("editShowTitle").value.trim(),type:$("editShowType").value,date:$("editShowDate").value,time:$("editShowTime").value,duration:Number($("editShowDuration").value),host:$("editShowHost").value};if(["Jingle","Werbung"].includes(proposed.type)){const media=privateJingles.find(asset=>asset.object_path===$("editShowMedia")?.value);if(media){proposed.mediaPath=media.object_path;proposed.mediaTitle=media.file_name||proposed.title;proposed.mediaKind=proposed.type==="Werbung"?"advertising":"station";}else{delete proposed.mediaPath;delete proposed.mediaTitle;delete proposed.mediaKind;}}else{delete proposed.mediaPath;delete proposed.mediaTitle;delete proposed.mediaKind;}if(proposed.type==="Song"&&$("editShowTrack")){const selectedTrack=rrPlannerTrackById($("editShowTrack").value);if(selectedTrack){proposed.trackId=rrPlannerTrackKey(selectedTrack);proposed.trackTitle=selectedTrack.title||selectedTrack.file_name||"Unbekannter Titel";proposed.trackArtist=selectedTrack.artist||"";proposed.title=proposed.trackTitle+" — "+(proposed.trackArtist||"Unbekannter Interpret");try{const seconds=await rrPlannerTrackDuration(selectedTrack);if(seconds){proposed.trackDurationSeconds=seconds;proposed.duration=Math.max(1,Math.ceil(seconds/60));}}catch(error){showWarning("Song verknüpft; Laufzeit konnte nicht automatisch gelesen werden: "+error.message);}}else{delete proposed.trackId;delete proposed.trackTitle;delete proposed.trackArtist;delete proposed.trackDurationSeconds;}}if(proposed.type!=="Song"){delete proposed.trackId;delete proposed.trackTitle;delete proposed.trackArtist;delete proposed.trackDurationSeconds;}if(!proposed.title||!proposed.date||!proposed.time){showWarning("Bitte Titel, Datum und Startzeit ausfüllen.");return;}const conflict=findOverlap(proposed,index);if(conflict){showWarning("ZEITKONFLIKT mit „"+conflict.title+"“. Änderung nicht gespeichert.");return;}Object.assign(s,proposed);selectedDate=s.date;write("rr_shows",shows);syncCloudShows(true);clearWarning();render();detail(index);};
  $("duplicateShow").onclick=()=>{const copy={...s,title:s.title+" (Kopie)",saved:Date.now()};const start=minutesOf(copy)+Number(copy.duration||10);copy.time=String(Math.floor(start/60)%24).padStart(2,"0")+":"+String(start%60).padStart(2,"0");if(start>=1440||findOverlap(copy,-1)){showWarning("Kopie passt nicht direkt hinter diesen Block. Bitte erstelle sie über das Formular.");return;}shows.push(copy);write("rr_shows",shows);syncCloudShows(true);render();detail(shows.length-1);};
  $("repeatShowWeekly").onclick=()=>{
   const source=shows[index];if(!source)return;
   let added=0,skipped=0;
   for(let week=1;week<=4;week++){
    const date=new Date(source.date+"T12:00:00");date.setDate(date.getDate()+week*7);
    const dateISO=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
    const {id,created_by,updatedAt,...fields}=source;
    const copy={...fields,date:dateISO,saved:Date.now()};
    const conflict=findOverlap(copy,-1);
    if(conflict){skipped++;continue;}
    shows.push(copy);added++;
   }
   if(!added){showWarning("Keine Wiederholung angelegt: Alle vier Folgetermine kollidieren mit bestehenden Blöcken.");return;}
   write("rr_shows",shows);syncCloudShows(true);clearWarning();render();
   $("plannerActionStatus").textContent=added+" WOCHEN-TERMINE ANGELEGT"+(skipped?" · "+skipped+" WEGEN ZEITKONFLIKTEN ÜBERSPRUNGEN":"")+" · CLOUD-SYNC GESTARTET";
  };
  $("removeShow").onclick=()=>{if(confirm("Diesen Programmblock wirklich löschen?")){const item=shows[index];if(item){if(!item.id)item.id=crypto.randomUUID();const ids=JSON.parse(localStorage.getItem("rr_deleted_show_ids")||"[]");ids.push(item.id);localStorage.setItem("rr_deleted_show_ids",JSON.stringify([...new Set(ids)]));}shows.splice(index,1);write("rr_shows",shows);syncCloudShows(true);render();}};
 };
 blocks.querySelectorAll("[data-block]").forEach(b=>{
  b.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain","existing:"+b.dataset.block);e.dataTransfer.effectAllowed="move";});
  b.addEventListener("click",()=>{if(!b.dataset.justDragged)detail(Number(b.dataset.block));});
  const handle=b.querySelector(".resize-handle");
  const beginPointerEdit=(e,mode)=>{
   e.preventDefault();e.stopPropagation();
   const index=Number(b.dataset.block),item=shows[index];if(!item)return;
   const startX=e.clientX,startLeft=parseFloat(b.style.left)||0,startWidth=parseFloat(b.style.width)||2;
   const rect=blocks.getBoundingClientRect(),pxPerMinute=rect.width/960;
   b.setPointerCapture?.(e.pointerId);
   let changed=false;
   const move=ev=>{
    const delta=Math.round(((ev.clientX-startX)/pxPerMinute)/5)*5;
    if(mode==="move"){
     const next=Math.max(0,Math.min(960-Number(item.duration||10),Math.round((startLeft*960/100+delta)/5)*5));
     b.style.left=(next/960*100)+"%";changed ||= delta!==0;
    }else{
     const next=Math.max(5,Math.min(360,Number(item.duration||10)+delta));
     b.style.width=(next/960*100)+"%";changed ||= delta!==0;
    }
   };
   const finish=ev=>{
    b.removeEventListener("pointermove",move);b.removeEventListener("pointerup",finish);b.removeEventListener("pointercancel",cancel);
    if(!changed)return;
    const delta=Math.round(((ev.clientX-startX)/pxPerMinute)/5)*5;
    const proposed={...item};
    if(mode==="move"){
     const mins=Math.max(0,Math.min(960-Number(item.duration||10),Math.round((startLeft*960/100+delta)/5)*5))+480;
     proposed.time=String(Math.floor(mins/60)).padStart(2,"0")+":"+String(mins%60).padStart(2,"0");
    }else proposed.duration=Math.max(5,Math.min(360,Number(item.duration||10)+delta));
    const conflict=findOverlap(proposed,index);
    if(conflict){showWarning((mode==="move"?"VERSCHIEBEN":"DAUERÄNDERUNG")+" NICHT MÖGLICH: Überschneidung mit „"+conflict.title+"“.");render();detail(index);return;}
    Object.assign(item,proposed);write("rr_shows",shows);syncCloudShows(true);clearWarning();b.dataset.justDragged="1";render();detail(index);
    setTimeout(()=>{const current=document.querySelector('[data-block="'+index+'"]');if(current)delete current.dataset.justDragged;},0);
   };
   const cancel=()=>{b.removeEventListener("pointermove",move);b.removeEventListener("pointerup",finish);b.removeEventListener("pointercancel",cancel);render();};
   b.addEventListener("pointermove",move);b.addEventListener("pointerup",finish);b.addEventListener("pointercancel",cancel);
  };
  b.addEventListener("pointerdown",e=>{if(e.target.closest(".resize-handle"))return;beginPointerEdit(e,"move");});
  handle?.addEventListener("pointerdown",e=>beginPointerEdit(e,"resize"));
 });
 blocks.onclick=e=>{if(e.target.closest(".time-block"))return;};
 blocks.ondragenter=e=>{e.preventDefault();blocks.classList.add("drop-ready");};
 blocks.ondragleave=e=>{if(!blocks.contains(e.relatedTarget))blocks.classList.remove("drop-ready");};
 blocks.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect=e.dataTransfer.effectAllowed==="move"?"move":"copy";};
 blocks.ondrop=async e=>{e.preventDefault();blocks.classList.remove("drop-ready");const payload=e.dataTransfer.getData("application/x-reckless-block")||e.dataTransfer.getData("text/plain");if(!payload)return;const rect=blocks.getBoundingClientRect(),scroll=$("timelineScroll")?.scrollLeft||0,pct=Math.max(0,Math.min(.999,(e.clientX-rect.left+scroll)/rect.width)),total=480+Math.round(pct*960/5)*5,time=String(Math.floor(total/60)).padStart(2,"0")+":"+String(total%60).padStart(2,"0");
  if(payload.startsWith("music:")){const track=rrPlannerTrackById(payload.slice(6));if(!track){showWarning("Song nicht mehr in der Musikbibliothek gefunden. Bitte Bibliothek aktualisieren.");return;}let seconds=null;try{seconds=await rrPlannerTrackDuration(track);}catch(error){showWarning("Song konnte nicht vollständig gelesen werden: "+error.message+" · Es wird eine vorläufige Dauer von 5 Minuten verwendet.");}const block=rrPlannerSongBlock({...track,duration_seconds:seconds||0},time);if(findOverlap(block,-1)){showWarning("SONG NICHT EINGEFÜGT: Zeitüberschneidung mit einem vorhandenen Block.");return;}shows.push(block);write("rr_shows",shows);syncCloudShows(true);clearWarning();render();detail(shows.length-1);return;}
  if(payload.startsWith("new:")){const type=payload.slice(4),block={title:type+" "+(blocksForDay().filter(x=>x.type===type).length+1),type,time,date:selectedDate,duration:10,host:"",saved:Date.now()};const conflict=findOverlap(block,-1);if(conflict){showWarning("BLOCK NICHT EINGEFÜGT: Überschneidung mit „"+conflict.title+"“.");return;}shows.push(block);write("rr_shows",shows);syncCloudShows(true);clearWarning();render();detail(shows.length-1);return;}
  if(payload.startsWith("existing:")){const index=Number(payload.slice(9));if(!Number.isInteger(index)||!shows[index])return;const proposed={...shows[index],date:selectedDate,time};const conflict=findOverlap(proposed,index);if(conflict){showWarning("VERSCHIEBEN NICHT MÖGLICH: Überschneidung mit „"+conflict.title+"“.");return;}Object.assign(shows[index],proposed);write("rr_shows",shows);syncCloudShows(true);clearWarning();render();detail(index);}
 };
}


function rrPlannerTimeLabel(totalMinutes){
 const value=Math.max(0,Math.min(1439,totalMinutes));
 return String(Math.floor(value/60)).padStart(2,"0")+":"+String(value%60).padStart(2,"0");
}
async function rrGenerateAiDayPlan(){
 const startValue=$("aiPlanStart")?.value||"08:00",endValue=$("aiPlanEnd")?.value||"23:59";
 const toMinutes=value=>{const [h,m]=String(value).split(":").map(Number);return h*60+m;};
 const start=Math.max(480,toMinutes(startValue)),end=endValue==="23:59"?1440:Math.min(1440,toMinutes(endValue));
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start){$("aiPlanStatus").textContent="ZEITFENSTER UNGÜLTIG · Bitte Start und Ende prüfen.";return;}
 const existing=shows.filter(item=>item.date===selectedDate);
 if(existing.length&&!confirm("Der Tagesplan ersetzt "+existing.length+" vorhandene Blöcke am "+selectedDate+". Andere Tage bleiben unverändert. Fortfahren?"))return;
 const button=$("generateAiDayPlan");if(button)button.disabled=true;
 $("aiPlanStatus").textContent="PRÜFE MUSIKBIBLIOTHEK UND PRIVATE JINGLE-/WERBE-AUDIOS …";
 try{
  if(supabaseSession?.access_token)await loadPrivateJingles();
  const assets=Array.isArray(privateJingles)?privateJingles:[];
  const stationAssets=assets.filter(asset=>/station/i.test(String(asset.alt_text||"")));
  const fallbackJingles=assets.filter(asset=>!/advertising|werbung/i.test(String(asset.alt_text||"")));
  const advertAssets=assets.filter(asset=>/advertising|werbung/i.test(String(asset.alt_text||"")));
  const jingles=stationAssets.length?stationAssets:fallbackJingles;
  const generated=[],showTitle=$("aiPlanTitle")?.value.trim()||"Reckless Records Tagesprogramm";
  const add=(title,type,minute,duration,extra={})=>generated.push({title,type,time:rrPlannerTimeLabel(minute),date:selectedDate,duration,host:showTitle,saved:Date.now(),...extra});
  let jingleIndex=0,advertIndex=0,musicIndex=0;
  const fillMusic=(from,to)=>{
   let cursor=from;
   while(cursor<to){const duration=Math.min(20,to-cursor);add("Auto-DJ Musikrotation "+(++musicIndex),"Song",cursor,duration,{host:"Auto-DJ · "+showTitle});cursor+=duration;}
  };
  const makeBreak=minute=>{
   const jingle=jingles.length?jingles[jingleIndex++%jingles.length]:null;
   const advert=advertAssets.length?advertAssets[advertIndex++%advertAssets.length]:null;
   add(jingle?.file_name||"Station-Jingle · Audio zuordnen","Jingle",minute,1,{mediaPath:jingle?.object_path||"",mediaTitle:jingle?.file_name||"",mediaKind:"station"});
   add(advert?.file_name||"Werbespot · Audio zuordnen","Werbung",minute+1,1,{mediaPath:advert?.object_path||"",mediaTitle:advert?.file_name||"",mediaKind:"advertising"});
  };
  const topHour=!!$("aiPlanTopHour")?.checked,commercial=!!$("aiPlanCommercialBreaks")?.checked;
  for(let hour=Math.floor(start/60);hour<Math.ceil(end/60);hour++){
   const base=hour*60;let cursor=Math.max(start,base);
   if(topHour&&base>=start&&base+5<=end){add("News · Top of the Hour","News",base,3,{host:"News zur vollen Stunde"});add("Server-Traffic · Top of the Hour","Traffic",base+3,2,{host:"Serverstatus / Traffic"});cursor=base+5;}
   for(const breakAt of (commercial?[base+25,base+55]:[])){
    if(breakAt<cursor||breakAt+2>end)continue;
    fillMusic(cursor,breakAt);makeBreak(breakAt);cursor=breakAt+2;
   }
   fillMusic(cursor,Math.min(end,base+60));
  }
  generated.sort((a,b)=>minutesOf(a)-minutesOf(b));
  const preserved=shows.filter(item=>item.date!==selectedDate);
  shows.splice(0,shows.length,...preserved,...generated);
  shows.sort((a,b)=>String(a.date).localeCompare(String(b.date))||minutesOf(a)-minutesOf(b));
  write("rr_shows",shows);syncCloudShows(true);
  rrAutoDjScheduleGuard=true;rrWrite("rr_auto_dj_schedule_guard",true);
  if($("autoDjScheduleGuard"))$("autoDjScheduleGuard").checked=true;
  render();renderAutomationDesk();
  const missingMedia=generated.filter(item=>["Jingle","Werbung"].includes(item.type)&&!item.mediaPath).length;
  $("aiPlanStatus").textContent="TAGESPLAN ERSTELLT · "+generated.length+" BLÖCKE · "+generated.filter(item=>item.type==="News").length+" NEWS-SLOTS · AUTO-DJ-PLAN-KOPPLUNG AKTIV"+(missingMedia?" · "+missingMedia+" AUDIO-ZUORDNUNGEN FEHLEN":" · JINGLES / WERBUNG VERKNÜPFT");
  $("plannerActionStatus").textContent="Tagesplan erstellt und gespeichert. Alle Blöcke bleiben verschiebbar und bearbeitbar.";
 }catch(error){$("aiPlanStatus").textContent="TAGESPLAN KONNTE NICHT ERSTELLT WERDEN · "+error.message;}
 finally{if(button)button.disabled=false;}
}
$("generateAiDayPlan")?.addEventListener("click",rrGenerateAiDayPlan);

async function runRadioProducer(){
 const button=$("runRadioProducer"),status=$("producerStatus");
 const date=$("producerDate")?.value||selectedDate;
 const parse=value=>{const [h,m]=String(value||"").split(":").map(Number);return h*60+m;};
 const start=parse($("producerStart")?.value||"18:00"),end=parse($("producerEnd")?.value||"22:00");
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>1440||end<=start){if(status)status.textContent="UNGÜLTIGES ZEITFENSTER · Start und Ende prüfen.";return;}
 const brief=$("producerBrief")?.value.trim()||"";
 if(brief.length<8){if(status)status.textContent="BITTE EIN KURZES SENDUNGS-BRIEFING EINGEBEN.";return;}
 const title=$("producerTitle")?.value.trim()||"Reckless Records Live";
 const currentDay=shows.filter(x=>x.date===date);
 if(currentDay.length&&!confirm("Der AI Producer ersetzt "+currentDay.length+" vorhandene Blöcke am "+date+". Andere Tage bleiben erhalten. Fortfahren?"))return;
 if(button)button.disabled=true;
 if(status)status.textContent="AI RADIO PRODUCER ANALYSIERT BRIEFING UND INVENTAR …";
 try{
  if(!supabaseSession?.access_token)throw new Error("Bitte zuerst im Studio anmelden.");
  await loadPrivateJingles();
  const assets=Array.isArray(privateJingles)?privateJingles:[];
  const stationJingles=assets.filter(x=>(/station/i.test(String(x.alt_text||""))||/final/i.test(String(x.alt_text||"")))&&!/advertising|werbung/i.test(String(x.alt_text||"")));
  const advertising=assets.filter(x=>/advertising|werbung/i.test(String(x.alt_text||"")));
  const activeCampaigns=rrAds.filter(x=>["Aktiv","Freigegeben"].includes(x.status)&&x.mediaPath&&date>=x.start&&date<=x.end);
  const tracks=rrTracks.map(track=>{
   const id=rrPlannerTrackKey(track);
   const seconds=Number(track.duration_seconds||track.durationSeconds||track.duration);
   return {
    id,title:track.title||track.file_name||"Unbekannter Titel",artist:track.artist||"",
    genre:track.genre||"",playlist:track.playlist||"",rotation:track.rotation||"B",
    duration_min:Number.isFinite(seconds)&&seconds>0?Math.max(1,Math.ceil(seconds/60)):4
   };
  }).filter(track=>track.id);
  if(!tracks.length)throw new Error("Keine Cloud-/IndexedDB-Tracks mit einer gültigen Track-ID gefunden. Bitte die Musikbibliothek aktualisieren.");
  const response=await fetch(SUPABASE_URL+"/functions/v1/radio-producer",{
   method:"POST",
   headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+supabaseSession.access_token,"Content-Type":"application/json"},
   body:JSON.stringify({
    brief,title,date,start_minute:start,end_minute:end,
    top_hour:$("producerNews")?.checked===true,
    commercial_breaks:$("producerBreaks")?.checked===true,
    moderation:$("producerModeration")?.checked===true,
    tracks,
    jingles:stationJingles.map(asset=>({id:asset.id,title:asset.file_name,kind:"station"})),
    advertisements:advertising.map(asset=>({id:asset.id,title:asset.file_name,kind:"advertising"})),
    campaigns:activeCampaigns.map(campaign=>({id:campaign.id,title:campaign.name,client:campaign.client,media_asset_id:campaign.mediaId||""}))
   })
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"AI Radio Producer fehlgeschlagen ("+response.status+").");
  if(!Array.isArray(result.blocks)||!result.blocks.length)throw new Error("Der AI Producer hat keinen Sendeplan zurückgegeben.");
  const kinds={song:"Song",moderation:"Moderation",news:"News",traffic:"Traffic",jingle:"Jingle",advertisement:"Werbung",intro:"Intro",interview:"Interview"};
  const toTime=minute=>String(Math.floor(minute/60)%24).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
  const assetById=new Map(assets.map(asset=>[String(asset.id),asset]));
  const campaignById=new Map(rrAds.map(campaign=>[String(campaign.id),campaign]));
  const generated=result.blocks.map(item=>{
   const type=kinds[item.kind];if(!type)throw new Error("Unbekannter Blocktyp aus dem AI Producer: "+item.kind);
   const minute=Number(item.start_minute),duration=Number(item.duration_minute);
   if(!Number.isInteger(minute)||!Number.isInteger(duration)||minute<start||minute+duration>end||duration<1)throw new Error("Der AI Producer hat einen Block außerhalb des Zeitfensters erzeugt.");
   const time=toTime(minute),base={title:String(item.title||type),type,time,date,duration,host:String(item.host||""),notes:String(item.note||""),saved:Date.now()};
   if(item.kind==="song"){
    const track=rrPlannerTrackById(item.track_id);if(!track)throw new Error("Der AI Producer hat einen Song ohne gültige Musikbibliothek-Verknüpfung ausgewählt.");
    const song=rrPlannerSongBlock(track,time);return {...song,...base,title:song.title,trackId:rrPlannerTrackKey(track),date,duration,host:base.host||"AI Radio Producer"};
   }
   if(item.kind==="jingle"){
    const asset=assetById.get(String(item.media_asset_id||""));
    return {...base,mediaPath:asset?.object_path||"",mediaTitle:asset?.file_name||base.title,mediaKind:"station"};
   }
   if(item.kind==="advertisement"){
    const campaign=campaignById.get(String(item.campaign_id||""));
    const asset=assetById.get(String(item.media_asset_id||""));
    return {...base,mediaPath:campaign?.mediaPath||asset?.object_path||"",mediaTitle:campaign?.mediaTitle||asset?.file_name||base.title,mediaKind:"advertising",campaignId:campaign?.id||""};
   }
   return base;
  });
  generated.sort((a,b)=>minutesOf(a)-minutesOf(b));
  for(let i=1;i<generated.length;i++){
   const previous=generated[i-1],current=generated[i];
   if(minutesOf(current)<minutesOf(previous)+Number(previous.duration||1))throw new Error("Der AI Producer hat eine Zeitüberschneidung erzeugt. Bitte erneut planen.");
  }
  const preserved=shows.filter(x=>x.date!==date);
  shows.splice(0,shows.length,...preserved,...generated);
  shows.sort((a,b)=>String(a.date).localeCompare(String(b.date))||minutesOf(a)-minutesOf(b));
  selectedDate=date;write("rr_shows",shows);syncCloudShows(true);
  rrAutoDjScheduleGuard=true;rrWrite("rr_auto_dj_schedule_guard",true);rrAutoDjLastBlockKey="";
  if($("autoDjScheduleGuard"))$("autoDjScheduleGuard").checked=true;
  render();renderAutomationDesk();
  const missing=generated.filter(x=>["Jingle","Werbung"].includes(x.type)&&!x.mediaPath).length;
  if(status)status.textContent="OPENAI AI-PRODUCER · "+generated.length+" BLÖCKE · "+(result.model||"GPT-6.2 Sol")+" · "+(result.summary||"Sendeplan erstellt.")+(missing?" · "+missing+" AUDIO-ZUORDNUNGEN OFFEN":"");
  $("plannerActionStatus").textContent="KI-Sendeplan gespeichert · "+generated.length+" Blöcke · jeden Block frei bearbeiten.";
 }catch(error){
  if(status)status.textContent="AI PRODUCER NICHT VERFÜGBAR · "+error.message;
 }finally{if(button)button.disabled=false;}
}
$("producerDate")?.addEventListener("focus",()=>{if(!$("producerDate").value)$("producerDate").value=selectedDate;});
$("producerDate")?.addEventListener("change",()=>{});
$("runRadioProducer")?.addEventListener("click",runRadioProducer);

$("todayPlan")?.addEventListener("click",()=>{selectedDate=todayISO();clearWarning();render();$("blockDetails").textContent="HEUTE · "+new Date(selectedDate+"T12:00:00").toLocaleDateString("de-DE")+" · Tagesplan geöffnet.";});
$("testPlan")?.addEventListener("click",()=>{const day=blocksForDay();const errors=[];for(const b of day){if(!b.title?.trim())errors.push("Block ohne Titel");if(minutesOf(b)<480||minutesOf(b)+Number(b.duration||10)>1440)errors.push(b.title+" liegt außerhalb 08:00–24:00");}for(let i=1;i<day.length;i++){if(minutesOf(day[i])<minutesOf(day[i-1])+Number(day[i-1].duration||10))errors.push("Überschneidung: "+day[i-1].title+" / "+day[i].title);}$("blockDetails").innerHTML=errors.length?'<div class="notice">PLAN-PRÜFUNG · '+errors.length+' HINWEISE</div>'+errors.map(x=>'<p class="tiny">'+esc(x)+'</p>').join(""):'<div class="statusline">PLAN-PRÜFUNG ERFOLGREICH · '+day.length+' BLÖCKE · KEINE ÜBERSCHNEIDUNGEN</div><p class="muted tiny">Dies prüft nur den lokalen Ablaufplan und schaltet nichts live.</p>';});
$("livePlan")?.addEventListener("click",()=>{ $("blockDetails").innerHTML='<div class="notice">LIVE-AUSSTRAHLUNG NICHT VERBUNDEN</div><p class="muted tiny">Der Show Planner verwaltet aktuell deinen lokalen Ablaufplan. Er startet keine automatische laut.fm-Ausstrahlung.</p>';});


function changePlanDay(delta){const d=new Date(selectedDate+"T12:00:00");d.setDate(d.getDate()+delta*(plannerViewMode==="week"?7:1));selectedDate=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;clearWarning();render();}
$("planDate")?.addEventListener("change",e=>{if(e.target.value){selectedDate=e.target.value;clearWarning();render();}});
$("prevDay")?.addEventListener("click",()=>changePlanDay(-1));
$("nextDay")?.addEventListener("click",()=>changePlanDay(1));
$("plannerDayView")?.addEventListener("click",()=>{plannerViewMode="day";clearWarning();render();});
$("plannerWeekView")?.addEventListener("click",()=>{plannerViewMode="week";clearWarning();render();});
$("clearDayBlocks")?.addEventListener("click",()=>{
 const day=blocksForDay();
 if(!day.length){$("plannerActionStatus").textContent="DER ZEITRASTER IST BEREITS LEER · "+selectedDate;return;}
 const dateLabel=new Date(selectedDate+"T12:00:00").toLocaleDateString("de-DE");
 if(!confirm("Wirklich alle "+day.length+" Programmblöcke am "+dateLabel+" aus dem Zeitraster löschen? Andere Tage und gespeicherte Vorlagen bleiben erhalten."))return;
 const removed=shows.filter(item=>item.date===selectedDate);
 const ids=JSON.parse(localStorage.getItem("rr_deleted_show_ids")||"[]");
 removed.forEach(item=>{if(item.id)ids.push(item.id);});
 localStorage.setItem("rr_deleted_show_ids",JSON.stringify([...new Set(ids)]));
 shows=shows.filter(item=>item.date!==selectedDate);
 write("rr_shows",shows);
 clearWarning();
 render();
 $("blockDetails").innerHTML='<div class="empty">Alle Blöcke dieses Tages wurden gelöscht. Wähle einen neuen Block in der Zeitachse aus.</div>';
 $("plannerActionStatus").textContent=removed.length+" BLÖCKE AM "+dateLabel+" GELÖSCHT · ANDERE TAGE BLEIBEN UNVERÄNDERT";
 syncCloudShows(true);
});
$("autoArrange")?.addEventListener("click",()=>{
 const day=blocksForDay();
 if(!day.length){showWarning("AUTO-PLAN NICHT MÖGLICH: Für diesen Tag sind noch keine Programmblöcke angelegt. Lege links Blöcke an oder lade zuerst eine Sendungs-Vorlage.");return;}
 const total=day.reduce((sum,s)=>sum+Math.max(5,Number(s.duration||10)),0);
 if(total>960){showWarning("AUTO-PLAN NICHT MÖGLICH: Die Blöcke benötigen "+total+" Minuten. Zwischen 08:00 und 24:00 sind maximal 960 Minuten verfügbar.");return;}
 let cursor=8*60;
 day.forEach(s=>{
  const time=String(Math.floor(cursor/60)).padStart(2,"0")+":"+String(cursor%60).padStart(2,"0");
  shows[s._index].time=time;cursor+=Math.max(5,Number(s.duration||10));
 });
 write("rr_shows",shows);syncCloudShows(true);clearWarning();render();
 $("blockDetails").textContent="AUTO-PLAN FERTIG · "+day.length+" Blöcke wurden ab 08:00 ohne Lücken neu angeordnet. Bitte Plan anschließend prüfen.";
});
function refreshTemplates(){const sel=$("templateSelect");if(!sel)return;sel.innerHTML='<option value="">SENDUNGS-VORLAGE WÄHLEN</option>'+templates.map((t,i)=>`<option value="${i}">${esc(t.name)}</option>`).join("");}
$("saveTemplate")?.addEventListener("click",async()=>{const day=blocksForDay();if(!day.length){showWarning("Dieser Tag enthält noch keine Blöcke zum Speichern.");return;}const name=await studioInputDialog({title:"Sendungsvorlage speichern",message:"Gib der Vorlage einen eindeutigen Namen.",placeholder:"z. B. Rock-Abend",confirmLabel:"VORLAGE SPEICHERN"});if(!name)return;templates.push({name,blocks:day.map(({title,time,duration,host,type})=>({title,time,duration,host,type}))});write("rr_templates",templates);refreshTemplates();$("templateSelect").value=String(templates.length-1);clearWarning();});
$("loadTemplate")?.addEventListener("click",()=>{const idx=Number($("templateSelect").value);if(!Number.isInteger(idx)||!templates[idx]){showWarning("Bitte zuerst eine Vorlage auswählen.");return;}const tpl=templates[idx];const existing=shows.filter(s=>s.date===selectedDate);if(existing.length&&!confirm("Die vorhandenen Blöcke dieses Tages durch die Vorlage ersetzen?"))return;shows=shows.filter(s=>s.date!==selectedDate);const proposed=tpl.blocks.map(b=>({...b,date:selectedDate,saved:Date.now()}));for(let i=0;i<proposed.length;i++){const conflict=proposed.slice(0,i).find(x=>minutesOf(proposed[i])<minutesOf(x)+Number(x.duration||10)&&minutesOf(proposed[i])+Number(proposed[i].duration||10)>minutesOf(x));if(conflict){showWarning("Die Vorlage enthält Zeitüberschneidungen und wurde nicht geladen.");return;}}shows.push(...proposed);write("rr_shows",shows);syncCloudShows(true);clearWarning();render();});
$("calculateTransitions")?.addEventListener("click",()=>{
 const day=blocksForDay(),gaps=[];
 for(let i=1;i<day.length;i++){
  const gap=minutesOf(day[i])-(minutesOf(day[i-1])+Number(day[i-1].duration||10));
  gaps.push({from:day[i-1].title,to:day[i].title,gap});
 }
 const overlaps=gaps.filter(x=>x.gap<0),open=gaps.filter(x=>x.gap>0);
 const summary=overlaps.length?overlaps.length+" Überschneidung(en), "+open.length+" Sendepause(n) gefunden.":open.length?open.length+" Übergangslücke(n) gefunden; kürzeste "+Math.min(...open.map(x=>x.gap))+" Min.":"Alle aufeinanderfolgenden Blöcke schließen direkt aneinander an.";
 $("plannerActionStatus").textContent=summary;
 if(overlaps.length)showWarning("ÜBERGANGSPRÜFUNG: "+summary);
 else clearWarning();
});
$("smoothPlanTimes")?.addEventListener("click",()=>{
 const day=blocksForDay();
 if(day.length<2){$("plannerActionStatus").textContent="Mindestens zwei Blöcke werden zum Glätten benötigt.";return;}
 const start=minutesOf(day[0]);
 const total=day.reduce((sum,b)=>sum+Math.max(5,Number(b.duration||10)),0);
 if(start+total>1440){showWarning("ZEITEN KÖNNEN NICHT GESCHLOSSEN WERDEN: Der Plan würde über Mitternacht hinauslaufen.");return;}
 if(!confirm("Alle Blöcke dieses Tages ab "+day[0].time+" ohne Lücken hintereinander anordnen?"))return;
 let cursor=start;
 day.forEach(b=>{
  const time=String(Math.floor(cursor/60)).padStart(2,"0")+":"+String(cursor%60).padStart(2,"0");
  shows[b._index].time=time;cursor+=Math.max(5,Number(b.duration||10));
 });
 write("rr_shows",shows);syncCloudShows(true);clearWarning();render();
 $("plannerActionStatus").textContent=day.length+" Blöcke wurden lückenlos angeordnet.";
});
refreshTemplates();

async function uploadStudioImage(file,category="other"){
 if(!file||!String(file.type||"").startsWith("image/"))throw new Error("Bitte eine gültige Bilddatei auswählen.");
 if(!supabaseSession?.access_token||!supabaseSession.user?.id)throw new Error("Bitte zuerst im Studio anmelden.");
 if(file.size>25*1024*1024)throw new Error("Das Bild darf höchstens 25 MB groß sein.");
 const safe=file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"_").slice(-120)||"bild";
 const path="images/"+supabaseSession.user.id+"/"+crypto.randomUUID()+"-"+safe;
 const upload=await fetch(SUPABASE_URL+"/storage/v1/object/studio-media/"+path,{
  method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+supabaseSession.access_token,"Content-Type":file.type,"x-upsert":"false"},body:file
 });
 const uploadData=await upload.json().catch(()=>({}));
 if(!upload.ok)throw new Error(uploadData.message||uploadData.error||"Bild-Upload fehlgeschlagen.");
 try{
  const rows=await supabaseRequest("/rest/v1/media_assets?select=id,object_path,file_name,mime_type,size_bytes,alt_text,created_at",{
   method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,Prefer:"return=representation"},
   body:JSON.stringify({bucket:"studio-media",object_path:path,file_name:file.name,mime_type:file.type,size_bytes:file.size,alt_text:"image · "+String(category||"other").toLowerCase(),uploaded_by:supabaseSession.user.id})
  });
  const asset=Array.isArray(rows)?rows[0]:rows;
  if(!asset?.id)throw new Error("Medieneintrag konnte nicht angelegt werden.");
  studioMediaAssets=[asset,...studioMediaAssets.filter(x=>x.id!==asset.id)];
  renderStudioMediaAssets();renderArticleImageOptions();
  return asset;
 }catch(error){
  await fetch(SUPABASE_URL+"/storage/v1/object/studio-media/"+path,{method:"DELETE",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+supabaseSession.access_token}}).catch(()=>{});
  throw error;
 }
}
async function loadStudioMediaAssets(options={}){
 const host=$("mediaList");
 if(host&&!options.silent)host.innerHTML='<div class="empty">BILDERBIBLIOTHEK WIRD GELADEN …</div>';
 if(!supabaseSession?.access_token){
  if(host)host.innerHTML='<div class="empty">Bitte anmelden, um die private Bilderbibliothek zu laden.</div>';
  renderArticleImageOptions();return;
 }
 try{
  studioMediaAssets=await supabaseRequest("/rest/v1/media_assets?bucket=eq.studio-media&select=id,object_path,file_name,mime_type,size_bytes,alt_text,created_at&object_path=like.images%25&order=created_at.desc",{headers:{Authorization:"Bearer "+supabaseSession.access_token}});
  renderStudioMediaAssets();renderArticleImageOptions();
  renderArticleImageThumbs();
 }catch(error){
  if(host)host.innerHTML='<div class="notice">BILDERBIBLIOTHEK NICHT VERFÜGBAR · '+esc(error.message)+'</div>';
 }
}
async function cropStudioImage(asset,aspectRatio,label){
 const status=$("mediaUploadStatus");
 try{
  if(status)status.textContent="COVER-ZUSCHNITT WIRD ERSTELLT · "+asset.file_name;
  const url=await signedJingleUrl(asset.object_path),response=await fetch(url);
  if(!response.ok)throw new Error("Originalbild konnte nicht geladen werden.");
  const bitmap=await createImageBitmap(await response.blob());
  const sourceRatio=bitmap.width/bitmap.height;
  let sx=0,sy=0,sw=bitmap.width,sh=bitmap.height;
  if(sourceRatio>aspectRatio){sw=Math.round(bitmap.height*aspectRatio);sx=Math.floor((bitmap.width-sw)/2);}
  else{sh=Math.round(bitmap.width/aspectRatio);sy=Math.floor((bitmap.height-sh)/2);}
  const canvas=document.createElement("canvas");
  canvas.width=sw;canvas.height=sh;
  const context=canvas.getContext("2d");if(!context)throw new Error("Canvas konnte nicht initialisiert werden.");
  context.drawImage(bitmap,sx,sy,sw,sh,0,0,sw,sh);bitmap.close();
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Bildzuschnitt konnte nicht codiert werden.")),"image/jpeg",.92));
  const safe=asset.file_name.replace(/\.[^.]+$/,"").slice(0,90)||"bild";
  const file=new File([blob],safe+"-"+label+".jpg",{type:"image/jpeg"});
  const category=String(asset.alt_text||"").split("·").pop().trim().toLowerCase()||"other";
  await uploadStudioImage(file,category);
  if(status)status.textContent="ZUSCHNITT GESPEICHERT · "+file.name;
 }catch(error){if(status)status.textContent="ZUSCHNITT FEHLGESCHLAGEN · "+error.message;}
}
function renderArticleImageOptions(){
 const select=$("articleImageAsset");if(select){
  const selected=select.value;
  select.innerHTML='<option value="">Kein Artikelbild</option>'+studioMediaAssets.map(asset=>'<option value="'+esc(asset.id)+'">'+esc(asset.file_name)+'</option>').join("");
  if(studioMediaAssets.some(asset=>asset.id===selected))select.value=selected;
 }
 renderArticleInlineImageOptions();
 renderArticleGalleryOptions();
}
function renderArticleInlineImageOptions(){
 const select=$("articleInlineImageAsset");if(!select)return;
 const selected=select.value;
 select.innerHTML='<option value="">Bild auswählen …</option>'+studioMediaAssets.map(asset=>'<option value="'+esc(asset.id)+'">'+esc(asset.file_name)+'</option>').join("");
 if(studioMediaAssets.some(asset=>asset.id===selected))select.value=selected;
}
function renderArticleGalleryOptions(){
 const select=$("articleGalleryAssets");if(!select)return;
 const selected=new Set(articleGalleryItems.map(item=>String(item.id||"")));
 select.innerHTML=studioMediaAssets.map(asset=>'<option value="'+esc(asset.id)+'" '+(selected.has(String(asset.id))?"selected":"")+'>'+esc(asset.file_name)+'</option>').join("");
}
function renderArticleGalleryPreview(){
 const host=$("articleGalleryPreview");if(!host)return;
 const saved=articleGalleryItems.map((item,i)=>'<div class="article-gallery-thumb"><img data-article-gallery-saved="'+i+'" alt="'+esc(item.file_name||"Artikelbild")+'"><small>'+esc(item.file_name||"Bild")+'</small></div>');
 const fresh=articleGalleryObjectUrls.map((url,i)=>'<div class="article-gallery-thumb"><img src="'+url+'" alt="'+esc(articleGalleryNewFiles[i]?.name||"Neues Bild")+'"><small>'+esc(articleGalleryNewFiles[i]?.name||"Neues Bild")+'</small></div>');
 host.innerHTML=[...saved,...fresh].join("")||'<div class="empty">Noch keine Galeriebilder ausgewählt.</div>';
 articleGalleryItems.forEach(async(item,i)=>{
  if(!item.object_path)return;
  try{const url=await signedJingleUrl(item.object_path);const img=host.querySelector('[data-article-gallery-saved="'+i+'"]');if(img){img.src=url;img.onclick=()=>openMediaPreview(url,item.file_name||"Artikelbild");}}catch{}
 });
 renderArticleLivePreview();
}
function renderArticleLivePreview(){
 const host=$("articleLivePreview");if(!host)return;
 const title=$("articleTitle")?.value.trim()||"Deine Artikelüberschrift";
 const excerpt=$("articleExcerpt")?.value.trim()||"Hier erscheint die Kurzbeschreibung.";
 const body=$("articleBody")?.value||"Hier erscheint dein Artikeltext.";
 const seo=$("articleSeoTitle")?.value.trim()||title;
 const desc=$("articleSeoDescription")?.value.trim()||excerpt;
 const imageWrap=$("articleImagePreviewWrap"),image=$("articleImagePreview");
 const cover=imageWrap&&!imageWrap.hidden&&image?.src?'<img class="article-live-cover" src="'+image.src+'" alt="'+esc(image.alt||title)+'">':"";
 const savedGallery=articleGalleryItems.map((item,i)=>'<img data-article-live-saved="'+i+'" alt="'+esc(item.file_name||"Galeriebild")+'">').join("");
 const freshGallery=articleGalleryObjectUrls.map((url,i)=>'<img src="'+url+'" alt="'+esc(articleGalleryNewFiles[i]?.name||"Galeriebild")+'">').join("");
 const bodyMarkup=esc(body).replace(/\[\[rr-image:([a-z0-9-]+)\]\]/gi,'<img class="article-inline-preview-image" data-article-inline-id="$1" alt="Artikelbild">').replace(/\n/g,"<br>");
 host.innerHTML='<div class="detail-label">LIVE-VORSCHAU · '+esc($("articleStatus")?.value||"Entwurf").toUpperCase()+'</div><div class="article-live-seo"><b>SEO TITLE</b> '+esc(seo)+'<small>'+esc(desc)+'</small></div><article>'+cover+'<h3>'+esc(title)+'</h3><p class="article-live-excerpt">'+esc(excerpt)+'</p><div class="article-live-body">'+bodyMarkup+'</div><div class="article-live-gallery">'+savedGallery+freshGallery+'</div></article>';
 articleGalleryItems.forEach(async(item,i)=>{
  if(!item.object_path)return;
  try{const url=await signedJingleUrl(item.object_path);const img=host.querySelector('[data-article-live-saved="'+i+'"]');if(img){img.src=url;img.onclick=()=>openMediaPreview(url,item.file_name||"Galeriebild");}}catch{}
 });
 const inlineIds=[...body.matchAll(/\[\[rr-image:([a-z0-9-]+)\]\]/gi)].map(match=>match[1]);
 inlineIds.forEach(async id=>{
  const asset=studioMediaAssets.find(item=>String(item.id)===String(id))||articleGalleryItems.find(item=>String(item.id)===String(id));
  if(!asset?.object_path)return;
  try{const url=await signedJingleUrl(asset.object_path);const img=host.querySelector('[data-article-inline-id="'+id+'"]');if(img){img.src=url;img.onclick=()=>openMediaPreview(url,asset.file_name||"Artikelbild");}}catch{}
 });
}
async function setArticleImagePreview(asset){
 const wrap=$("articleImagePreviewWrap"),img=$("articleImagePreview");
 if(!wrap||!img)return;
 if(articleImageObjectUrl){URL.revokeObjectURL(articleImageObjectUrl);articleImageObjectUrl=null;}
 if(!asset){wrap.hidden=true;img.removeAttribute("src");renderArticleLivePreview();return;}
 try{
  const url=await signedJingleUrl(asset.object_path);
  img.src=url;img.alt=asset.file_name||"Artikelbild";wrap.hidden=false;
  img.onclick=()=>openMediaPreview(url,asset.file_name||"Artikelbild");
 }catch(error){wrap.hidden=true;console.warn("Artikelbild-Vorschau:",error.message);}
}
function openMediaPreview(url,name){
 const modal=$("mediaPreviewModal"),img=$("mediaPreviewImage"),caption=$("mediaPreviewName");
 if(!modal||!img)return;
 if(mediaPreviewObjectUrl){URL.revokeObjectURL(mediaPreviewObjectUrl);mediaPreviewObjectUrl=null;}
 if(String(url).startsWith("blob:"))mediaPreviewObjectUrl=url;
 img.src=url;img.alt=name||"Bildvorschau";if(caption)caption.textContent=name||"";
 modal.hidden=false;document.body.classList.add("media-preview-open");
}
function closeMediaPreview(){
 const modal=$("mediaPreviewModal");if(modal)modal.hidden=true;
 const img=$("mediaPreviewImage");if(img)img.removeAttribute("src");
 if(mediaPreviewObjectUrl){URL.revokeObjectURL(mediaPreviewObjectUrl);mediaPreviewObjectUrl=null;}
 document.body.classList.remove("media-preview-open");
}
async function downloadStudioImage(url,name){
 try{
  const response=await fetch(url);if(!response.ok)throw new Error("Download fehlgeschlagen ("+response.status+").");
  const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=objectUrl;link.download=name||"reckless-records-bild";document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(objectUrl),1500);
 }catch(error){alert("Bild konnte nicht heruntergeladen werden: "+error.message);}
}
function renderStudioMediaAssets(){
 const host=$("mediaList");if(!host)return;
 const q=studioMediaSearch.trim().toLowerCase();
 const rows=studioMediaAssets.filter(asset=>{
  const category=String(asset.alt_text||"").split("·").pop().trim().toLowerCase();
  const matchesCategory=studioMediaCategory==="all"||category===studioMediaCategory;
  const matchesSearch=!q||(String(asset.file_name||"").toLowerCase().includes(q)||String(asset.alt_text||"").toLowerCase().includes(q));
  return matchesCategory&&matchesSearch;
 });
 host.innerHTML=rows.length?rows.map((asset,i)=>'<article class="media-tile"><button type="button" class="media-thumb-button" data-media-preview="'+i+'" title="Bild groß öffnen"><img data-media-thumb="'+i+'" alt="'+esc(asset.file_name)+'" loading="lazy"></button><b>'+esc(asset.file_name)+'</b><small>'+esc(String(asset.alt_text||"Bild").split("·").pop().trim())+' · '+((Number(asset.size_bytes||0)/1024/1024).toFixed(2))+' MB</small><div class="media-tile-actions"><button type="button" class="mini" data-media-open="'+i+'">GROSS ANSEHEN</button><button type="button" class="mini" data-media-download="'+i+'">DOWNLOAD</button><button type="button" class="mini" data-media-crop16="'+i+'">COVER 16:9</button><button type="button" class="mini" data-media-crop1="'+i+'">SQUARE 1:1</button></div></article>').join(""):'<div class="empty">'+(studioMediaAssets.length?"Keine Bilder passen zu Suche oder Filter.":"Noch keine Bilder gespeichert. Lade oben Bilder hoch.")+'</div>';
 rows.forEach(async(asset,i)=>{
  try{
   const url=await signedJingleUrl(asset.object_path);
   const img=host.querySelector('[data-media-thumb="'+i+'"]');if(img)img.src=url;
   const preview=()=>openMediaPreview(url,asset.file_name);
   host.querySelector('[data-media-preview="'+i+'"]')?.addEventListener("click",preview);
   host.querySelector('[data-media-open="'+i+'"]')?.addEventListener("click",preview);
   host.querySelector('[data-media-download="'+i+'"]')?.addEventListener("click",()=>downloadStudioImage(url,asset.file_name));
   host.querySelector('[data-media-crop16="'+i+'"]')?.addEventListener("click",()=>cropStudioImage(asset,16/9,"16x9"));
   host.querySelector('[data-media-crop1="'+i+'"]')?.addEventListener("click",()=>cropStudioImage(asset,1,"1x1"));
  }catch(error){const img=host.querySelector('[data-media-thumb="'+i+'"]');if(img)img.alt="Vorschau nicht verfügbar";}
 });
 const count=$("mediaAssetCount");if(count)count.textContent=rows.length+" / "+studioMediaAssets.length+" BILDER";
}
$("mediaSearch")?.addEventListener("input",event=>{studioMediaSearch=event.target.value||"";renderStudioMediaAssets();});
$("mediaCategoryFilter")?.addEventListener("change",event=>{studioMediaCategory=event.target.value||"all";renderStudioMediaAssets();});
async function renderArticleImageThumbs(){
 document.querySelectorAll("[data-article-thumb]").forEach(async img=>{
  const article=articles[Number(img.dataset.articleThumb)];if(!article?.imagePath)return;
  try{
   const url=await signedJingleUrl(article.imagePath);
   img.src=url;img.onclick=()=>openMediaPreview(url,article.imageName||article.title);
  }catch(error){img.alt="Artikelbild nicht verfügbar";}
 });
}
$("mediaFiles")?.addEventListener("change",async event=>{
 const files=[...event.target.files||[]];if(!files.length)return;
 const status=$("mediaUploadStatus"),button=$("mediaUploadButton");if(button)button.disabled=true;
 let uploaded=0,failed=[];
 try{
  for(const file of files){
   if(status)status.textContent="LADEN · "+file.name;
   try{await uploadStudioImage(file,$("mediaUploadCategory")?.value||"other");uploaded++;}catch(error){failed.push(file.name+": "+error.message);}
  }
  if(status)status.textContent=uploaded+" BILD(ER) DAUERHAFT GESPEICHERT"+(failed.length?" · FEHLER: "+failed.join(" | "):"");
  event.target.value="";
 }finally{if(button)button.disabled=false;}
});
$("mediaUploadButton")?.addEventListener("click",()=>$("mediaFiles")?.click());
$("mediaReload")?.addEventListener("click",()=>loadStudioMediaAssets());
$("insertArticleInlineImage")?.addEventListener("click",()=>{
 const id=$("articleInlineImageAsset")?.value;
 const asset=studioMediaAssets.find(item=>String(item.id)===String(id));
 if(!asset){$("articleSaveStatus").textContent="BITTE ZUERST EIN BILD FÜR DEN ARTIKELTEXT AUSWÄHLEN.";return;}
 const textarea=$("articleBody"),marker="[[rr-image:"+asset.id+"]]";
 if(!textarea)return;
 const start=Number.isInteger(textarea.selectionStart)?textarea.selectionStart:textarea.value.length;
 const end=Number.isInteger(textarea.selectionEnd)?textarea.selectionEnd:start;
 textarea.setRangeText(marker,start,end,"end");textarea.dispatchEvent(new Event("input",{bubbles:true}));
 $("articleSaveStatus").textContent="INLINE-BILDMARKE EINGEFÜGT · WIRD BEIM SPEICHERN MIT DEM ARTIKEL VERKNÜPFT";
});
$("articleGalleryAssets")?.addEventListener("change",()=>{
 const ids=new Set(Array.from($("articleGalleryAssets").selectedOptions).map(option=>option.value));
 articleGalleryItems=studioMediaAssets.filter(asset=>ids.has(String(asset.id)));
 renderArticleGalleryPreview();renderArticleGalleryOptions();
});
$("articleGalleryFiles")?.addEventListener("change",event=>{
 articleGalleryObjectUrls.forEach(url=>URL.revokeObjectURL(url));
 articleGalleryNewFiles=[...event.target.files||[]];
 articleGalleryObjectUrls=articleGalleryNewFiles.map(file=>URL.createObjectURL(file));
 renderArticleGalleryPreview();
});
["articleTitle","articleExcerpt","articleBody","articleSeoTitle","articleSeoDescription","articleStatus","articlePublishAt"].forEach(id=>{
 $(id)?.addEventListener("input",renderArticleLivePreview);
 $(id)?.addEventListener("change",renderArticleLivePreview);
});
$("articleImageAsset")?.addEventListener("change",()=>{
 const asset=studioMediaAssets.find(item=>item.id===$("articleImageAsset").value);
 $("articleImageFile").value="";setArticleImagePreview(asset||null);
});
$("articleImageFile")?.addEventListener("change",event=>{
 const file=event.target.files?.[0];if(!file)return;
 if(articleImageObjectUrl)URL.revokeObjectURL(articleImageObjectUrl);
 articleImageObjectUrl=URL.createObjectURL(file);
 const img=$("articleImagePreview"),wrap=$("articleImagePreviewWrap");
 if(img){img.src=articleImageObjectUrl;img.alt=file.name;img.onclick=()=>openMediaPreview(articleImageObjectUrl,file.name);}
 if(wrap)wrap.hidden=false;
 if($("articleImageAsset"))$("articleImageAsset").value="";renderArticleLivePreview();
});
$("clearArticleImage")?.addEventListener("click",()=>{
 if($("articleImageAsset"))$("articleImageAsset").value="";
 if($("articleImageFile"))$("articleImageFile").value="";
 if(articleImageObjectUrl){URL.revokeObjectURL(articleImageObjectUrl);articleImageObjectUrl=null;}
 setArticleImagePreview(null);
});
$("mediaPreviewClose")?.addEventListener("click",closeMediaPreview);
$("mediaPreviewModal")?.addEventListener("click",event=>{if(event.target===$("mediaPreviewModal"))closeMediaPreview();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!$("mediaPreviewModal")?.hidden)closeMediaPreview();});

$("articleForm").onsubmit=async e=>{
 e.preventDefault();
 const status=$("articleImageStatus"),save=e.target.querySelector('button[type="submit"],button:not([type])');
 if($("articleStatus").value==="Geplant"&&!$("articlePublishAt").value){$("articleSaveStatus").textContent="GEPLANTE VERÖFFENTLICHUNG BENÖTIGT EIN DATUM.";return;}
 if(save)save.disabled=true;
 try{
  let asset=studioMediaAssets.find(item=>item.id===$("articleImageAsset")?.value)||null;
  const file=$("articleImageFile")?.files?.[0];
  const category=String($("articleCategory").value||"News").toLowerCase();
  if(file){if(status)status.textContent="ARTIKEL-COVER WIRD HOCHGELADEN …";asset=await uploadStudioImage(file,category);}
  const gallery=articleGalleryItems.slice();
  const inlineImageIds=[...$("articleBody").value.matchAll(/\[\[rr-image:([a-z0-9-]+)\]\]/gi)].map(match=>match[1]);
  inlineImageIds.forEach(id=>{const inlineAsset=studioMediaAssets.find(item=>String(item.id)===String(id));if(inlineAsset&&!gallery.some(item=>String(item.id)===String(id)))gallery.push({id:inlineAsset.id,object_path:inlineAsset.object_path,file_name:inlineAsset.file_name});});
  for(let i=0;i<articleGalleryNewFiles.length;i++){
   if(status)status.textContent="GALERIEBILD "+(i+1)+"/"+articleGalleryNewFiles.length+" WIRD HOCHGELADEN …";
   const saved=await uploadStudioImage(articleGalleryNewFiles[i],category);
   if(!gallery.some(item=>item.id===saved.id))gallery.push({id:saved.id,object_path:saved.object_path,file_name:saved.file_name});
  }
  articles.push({
   id:articleEditingId||crypto.randomUUID(),updatedAt:new Date().toISOString(),
   title:$("articleTitle").value.trim(),category:$("articleCategory").value,author:$("articleAuthor").value,
   excerpt:$("articleExcerpt").value,body:$("articleBody").value,
   imageId:asset?.id||"",imagePath:asset?.object_path||"",imageName:asset?.file_name||"",
   gallery,seoTitle:$("articleSeoTitle").value.trim(),seoDescription:$("articleSeoDescription").value.trim(),
   status:$("articleStatus").value,publishAt:$("articlePublishAt").value||"",saved:Date.now()
  });
  write("rr_articles",articles);
  articleEditingId=null;syncCloudArticles(true);
  e.target.reset();
  if(articleImageObjectUrl){URL.revokeObjectURL(articleImageObjectUrl);articleImageObjectUrl=null;}
  articleGalleryObjectUrls.forEach(url=>URL.revokeObjectURL(url));
  articleGalleryObjectUrls=[];articleGalleryNewFiles=[];articleGalleryItems=[];
  $("articleImageAsset").value="";setArticleImagePreview(null);renderArticleGalleryOptions();renderArticleGalleryPreview();
  if(status)status.textContent=asset?"ARTIKEL MIT COVER GESPEICHERT":"ARTIKEL GESPEICHERT";
  $("articleSaveStatus").textContent="ENTWURF GESPEICHERT · "+articles[articles.length-1].status+" · LOKAL IM STUDIO";
  render();renderArticleImageOptions();renderArticleLivePreview();
 }catch(error){
  if(status)status.textContent="ARTIKEL NICHT GESPEICHERT · "+error.message;
  $("articleSaveStatus").textContent="FEHLER · "+error.message;
 }finally{if(save)save.disabled=false;}
};
$("clearArticle").onclick=()=>{
 $("articleForm").reset();articleEditingId=null;
 if($("articleImageAsset"))$("articleImageAsset").value="";
 if($("articleImageFile"))$("articleImageFile").value="";
 if(articleImageObjectUrl){URL.revokeObjectURL(articleImageObjectUrl);articleImageObjectUrl=null;}
 articleGalleryObjectUrls.forEach(url=>URL.revokeObjectURL(url));
 articleGalleryObjectUrls=[];articleGalleryNewFiles=[];articleGalleryItems=[];
 setArticleImagePreview(null);renderArticleGalleryOptions();renderArticleGalleryPreview();renderArticleLivePreview();
 $("articleSaveStatus").textContent="FORMULAR ZURÜCKGESETZT";
};
$("publishType").onchange=render;
$("settingsForm").onsubmit=e=>{e.preventDefault();localStorage.setItem("rr_app_id",$("settingsAppId").value.trim());localStorage.setItem("rr_function_name",$("functionName").value.trim()||"studioPublish");localStorage.setItem("rr_site",$("siteUrl").value);$("publishStatus").textContent="BASE44-FUNKTION GESPEICHERT · USERLOGIN WIRD VERWENDET";};
$("functionName").value=localStorage.getItem("rr_function_name")||"studioPublish";$("siteUrl").value=localStorage.getItem("rr_site")||"https://recklessrecords.base44.app";
$("publishButton").onclick=async()=>{const functionName=$("functionName").value.trim()||"studioPublish",type=$("publishType").value,idx=Number($("publishItem").value),item=(type==="article"?articles:shows)[idx];if(!base44){$("publishStatus").textContent="PUBLISHING-ANBINDUNG WIRD IN EINER FOLGEPHASE AUF SUPABASE UMGESTELLT";return;}if(!item){$("publishStatus").textContent="KEIN INHALT AUSGEWÄHLT";return;}if(!confirm("Inhalt über die angemeldete Base44-Sitzung veröffentlichen?"))return;try{$("publishStatus").textContent="SENDE AN BASE44 …";const response=await base44.functions.invoke(functionName,{action:"publish",type,content:item});const result=response.data;if(result?.success===false)throw new Error(result.message||"Base44 hat die Veröffentlichung abgelehnt.");$("publishStatus").textContent="BASE44 HAT DIE ANFRAGE ANGENOMMEN · "+(result?.message||"ERFOLGREICH");}catch(err){$("publishStatus").textContent="FEHLER: "+(err.response?.data?.error||err.message||"Base44-Aufruf fehlgeschlagen")+" · FUNKTION/RECHTE PRÜFEN";}};
// Media Manager uploads are handled by the persistent image library above.
window.studioInfo?.getVersion?.().then(version=>{const el=$("appVersion");if(el)el.textContent="v"+version;}).catch(()=>{const el=$("appVersion");if(el)el.textContent="v0.0.1546";});

// ---- Radio operations suite: local-first playout, live desk, ads, team and analytics ----
const rrRead=(key,fallback=[])=>{try{return JSON.parse(localStorage.getItem(key)||JSON.stringify(fallback));}catch{return fallback;}};
const rrWrite=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
let rrTracks=rrRead("rr_music"),rrQueue=rrRead("rr_music_queue"),rrHistory=rrRead("rr_play_history"),rrCues=rrRead("rr_cues"),rrHotkeys=rrRead("rr_hotkeys"),rrAds=rrRead("rr_ad_campaigns");
rrAds=rrAds.map(campaign=>campaign.id?campaign:{...campaign,id:crypto.randomUUID()});rrWrite("rr_ad_campaigns",rrAds);
const rrAudio=$("studioAudio");
const rrDeckB=$("studioAudioB");let rrActiveAudio=rrAudio,rrPreparedDeck=null,rrPreparedTrack=null,rrCrossfadeTimer=null;let rrTransitionSeconds=Math.max(0,Math.min(10,Number(rrRead("rr_transition_seconds",2))));let rrFadeTimer=null;let rrAudioUrls=new Map(),rrQueueIndex=0,rrCountdownTimer=null,rrCountdownEnd=0,rrLastTrackIds=[];
let rrAutoDjEnabled=false,rrAutoDjEmergencyOverride=false,rrAutoDjScheduleGuard=rrRead("rr_auto_dj_schedule_guard",false)===true,rrAutoDjAutoBreaks=rrRead("rr_auto_dj_auto_breaks",true)!==false,rrAutoDjAvoidRepeats=Math.max(0,Math.min(20,Number(rrRead("rr_auto_dj_avoid_repeats",5))||0));
let rrAutoDjManualPause=false,rrAutoDjPending=false,rrAutoDjLastBlockKey="",rrAutoDjRetryAt=0;
let rrAutoPrepareBusy=false,rrAutoPrepareToken=0;
const rrAutoDjFailedUntil=new Map();
let rrSafetyLastProgressAt=Date.now(),rrSafetyLastCurrentTime=0,rrSafetyLastAlertAt=0,rrSafetyLastAudio=null;
function rrAutoDjTrackKey(track,index){return String(track?.cloudId||track?.localBlobKey||index);}
function rrAutoDjMarkFailed(track,index,message){const key=rrAutoDjTrackKey(track,index);rrAutoDjFailedUntil.set(key,Date.now()+60000);rrLogBroadcastEvent("TRACK_ERROR",{title:track?.title||"Unbekannter Titel",artist:track?.artist||"",message:String(message||"Audio nicht verfügbar"),cooldown_seconds:60});}

function rrAutoDjCurrentPlayoutKey(){return rrCurrentPlayout?.trackKey||((rrCurrentPlayout?.title||"")+"|"+(rrCurrentPlayout?.artist||""));}
function rrAutoDjTrackWeight(track){
 const rotation=String(track?.rotation||"").trim().toLowerCase();
 return ({power:5,a:4,b:3,c:2,recurrent:1})[rotation]||0;
}
function rrAutoDjRememberTrack(track,index){
 const key=rrAutoDjTrackKey(track,index);
 rrLastTrackIds=rrLastTrackIds.filter(item=>item!==key);
 rrLastTrackIds.push(key);
 while(rrLastTrackIds.length>20)rrLastTrackIds.shift();
}
function rrAutoDjSelectTrack(){
 const now=Date.now();
 for(const [key,until] of rrAutoDjFailedUntil){if(until<=now)rrAutoDjFailedUntil.delete(key);}
 const available=rrTracks.map((track,index)=>({track,index,key:rrAutoDjTrackKey(track,index),weight:rrAutoDjTrackWeight(track)}))
  .filter(item=>item.weight>0&&!rrAutoDjFailedUntil.has(item.key));
 if(!available.length)return null;
 const currentKey=rrAutoDjCurrentPlayoutKey();
 const notCurrent=available.filter(item=>item.key!==currentKey);
 const poolBase=notCurrent.length?notCurrent:available;
 const avoid=Math.max(0,Math.min(20,Number(rrAutoDjAvoidRepeats)||0));
 const recent=avoid?new Set(rrLastTrackIds.slice(-avoid)):new Set();
 let pool=poolBase.filter(item=>!recent.has(item.key));
 if(!pool.length)pool=poolBase;
 const total=pool.reduce((sum,item)=>sum+item.weight,0);
 if(!total)return null;
 let ticket=Math.random()*total,pick=pool[0];
 for(const candidate of pool){ticket-=candidate.weight;if(ticket<=0){pick=candidate;break;}}
 return pick;
}
function rrUpdateNextTrackDisplay(message="Noch kein Titel vorbereitet"){
 const title=$("autoDjNextTrack"),meta=$("autoDjNextTrackMeta");
 if(!title||!meta)return;
 if(rrPreparedTrack){
  title.textContent=(rrPreparedTrack.track?.title||"Unbekannter Titel")+" — "+(rrPreparedTrack.track?.artist||"Unbekannter Interpret");
  meta.textContent=rrPreparedTrack.source==="queue"?"WARTESCHLANGE · DECK B BEREIT":"AUTO-ROTATION · DECK B BEREIT";
 }else{
  title.textContent=message;
  meta.textContent=rrAutoDjEnabled?"WIRD AUTOMATISCH VORBEREITET":"QUEUE ODER AUTO-DJ NOCH NICHT AKTIV";
 }
}
function rrDiscardPreparedDeck(message="Nächster Titel wird neu vorbereitet"){
 rrAutoPrepareToken++;
 rrAutoPrepareBusy=false;
 if(rrPreparedDeck&&rrPreparedDeck!==rrActiveAudio){
  rrPreparedDeck.pause();rrPreparedDeck.removeAttribute("src");rrPreparedDeck.load();
 }
 rrPreparedDeck=null;rrPreparedTrack=null;
 rrUpdateNextTrackDisplay(message);
}


const RR_AUDIO_DB="reckless-audio-v1";
function rrOpenAudioDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open(RR_AUDIO_DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("blobs"))req.result.createObjectStore("blobs");};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function rrBlobPut(key,blob){const db=await rrOpenAudioDb();return new Promise((resolve,reject)=>{const tx=db.transaction("blobs","readwrite");tx.objectStore("blobs").put(blob,key);tx.oncomplete=()=>{db.close();resolve(true);};tx.onerror=()=>{db.close();reject(tx.error);};});}
async function rrBlobGet(key){const db=await rrOpenAudioDb();return new Promise((resolve,reject)=>{const tx=db.transaction("blobs","readonly"),req=tx.objectStore("blobs").get(key);req.onsuccess=()=>{db.close();resolve(req.result||null);};req.onerror=()=>{db.close();reject(req.error);};});}
async function rrBlobDelete(key){const db=await rrOpenAudioDb();return new Promise((resolve,reject)=>{const tx=db.transaction("blobs","readwrite");tx.objectStore("blobs").delete(key);tx.oncomplete=()=>{db.close();resolve(true);};tx.onerror=()=>{db.close();reject(tx.error);};});}
async function rrMigrateLegacyAudio(){
 let changed=false;
 for(const t of rrTracks){if(t.fileData&&!t.localBlobKey){const raw=atob(t.fileData),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);t.localBlobKey="track-"+(t.cloudId||crypto.randomUUID());await rrBlobPut(t.localBlobKey,new Blob([bytes],{type:t.mime||"audio/mpeg"}));delete t.fileData;changed=true;}}
 if(changed)rrWrite("rr_music",rrTracks);
 for(const h of rrHotkeys){if(h.fileData&&!h.localBlobKey){const raw=atob(h.fileData),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);h.localBlobKey="hotkey-"+h.key;await rrBlobPut(h.localBlobKey,new Blob([bytes],{type:h.mime||"audio/mpeg"}));delete h.fileData;changed=true;}}
 if(changed)rrWrite("rr_hotkeys",rrHotkeys);
}
const rrCloudReady=()=>!!supabaseSession?.access_token;
const rrAuthHeaders=()=>({apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+supabaseSession.access_token});
function rrCloudStatus(message,bad=false){const el=$("musicCloudStatus");if(el){el.textContent=message;el.style.color=bad?"#ff7777":"";}}
async function rrCloudUploadTrack(track,file){
 if(!rrCloudReady())throw new Error("Bitte anmelden, um die Cloud-Bibliothek zu nutzen.");
 const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_"),path=supabaseSession.user.id+"/"+crypto.randomUUID()+"-"+safeName;
 const upload=await fetch(SUPABASE_URL+"/storage/v1/object/rr-audio/"+path,{method:"POST",headers:{...rrAuthHeaders(),"Content-Type":file.type||"application/octet-stream","x-upsert":"false"},body:file});
 if(!upload.ok)throw new Error("Audio-Upload fehlgeschlagen ("+upload.status+"): "+(await upload.text()).slice(0,240));
 const payload={title:track.title,artist:track.artist,genre:track.genre,playlist:track.playlist,rotation:track.rotation,file_name:file.name,mime_type:file.type||"audio/mpeg",size_bytes:file.size,object_path:path,is_active:true};
 const saved=await fetch(SUPABASE_URL+"/rest/v1/music_tracks",{method:"POST",headers:{...rrAuthHeaders(),"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(payload)});
 if(!saved.ok){await fetch(SUPABASE_URL+"/storage/v1/object/rr-audio/"+path,{method:"DELETE",headers:rrAuthHeaders()});throw new Error("Track-Metadaten konnten nicht gespeichert werden ("+saved.status+"): "+(await saved.text()).slice(0,240));}
 return (await saved.json())[0];
}
async function loadCloudTracks(){
 if(!rrCloudReady()){rrCloudStatus("OFFLINE · Lokale Musikbibliothek");return;}
 try{const response=await fetch(SUPABASE_URL+"/rest/v1/music_tracks?select=*&is_active=eq.true&order=created_at.desc",{headers:rrAuthHeaders()});if(!response.ok)throw new Error((await response.text()).slice(0,220));const cloud=await response.json();const local=rrTracks.filter(t=>!t.cloudId);const merged=cloud.map(t=>({...t,cloudId:t.id,remote:true,fileData:null,mime:t.mime_type,fileName:t.file_name}));rrTracks=[...local,...merged];rrWrite("rr_music",rrTracks);renderMusic();rrCloudStatus("CLOUD SYNC AKTIV · "+cloud.length+" TRACKS AUS SUPABASE");}catch(e){rrCloudStatus("CLOUD SYNC FEHLER · "+e.message,true);}
}
async function rrTrackUrl(track){
 if(track.cloudId){const r=await fetch(SUPABASE_URL+"/storage/v1/object/sign/rr-audio/"+track.object_path,{method:"POST",headers:{...rrAuthHeaders(),"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});if(!r.ok)throw new Error("Cloud-Audio nicht erreichbar ("+r.status+")");const data=await r.json();return SUPABASE_URL+"/storage/v1"+(data.signedURL||data.signedUrl);}
 const key=track.localBlobKey||(track.fileData?null:null);if(key){const blob=await rrBlobGet(key);if(!blob)throw new Error("Lokale Audiodatei fehlt. Bitte Datei erneut importieren oder Cloud-Sync nutzen.");const url=URL.createObjectURL(blob);rrAudioUrls.set(key,url);return url;}
 throw new Error("Audiodatei fehlt auf diesem PC. Bitte Cloud-Synchronisierung prüfen oder Datei neu importieren.");
}
// Shared bridge for the Audio Production Suite. It exposes only approved library operations.
window.recklessAudioLibrary = {
 async list(){
  await rrMigrateLegacyAudio();
  if(rrCloudReady()) await loadCloudTracks();
  return rrTracks.map((t)=>({id:String(t.cloudId||t.localBlobKey||""),title:t.title||t.file_name||"Unbekannter Titel",artist:t.artist||"",genre:t.genre||"",playlist:t.playlist||"",source:t.cloudId?"CLOUD":"LOKAL"})).filter(t=>t.id);
 },
 async getBlob(id){
  const t=rrTracks.find(x=>String(x.cloudId||x.localBlobKey||"")===String(id));
  if(!t) throw new Error("Track wurde in der Musikbibliothek nicht gefunden.");
  if(t.cloudId){const url=await rrTrackUrl(t);const response=await fetch(url);if(!response.ok)throw new Error("Cloud-Audio konnte nicht geladen werden ("+response.status+").");return await response.blob();}
  const blob=await rrBlobGet(t.localBlobKey);if(!blob)throw new Error("Lokale Audiodatei fehlt. Bitte in der Musikbibliothek erneut importieren.");return blob;
 },
 async addBlob(blob,details={}){
  if(!(blob instanceof Blob)||!blob.size) throw new Error("Der Mixdown enthält keine Audiodaten.");
  if(blob.size>100*1024*1024) throw new Error("Der Mixdown ist größer als 100 MB und überschreitet das konfigurierte Cloud-Limit.");
  const title=String(details.title||"Reckless Production").trim();
  const fileName=(title.replace(/[^a-zA-Z0-9._-]+/g,"-").replace(/^-+|-+$/g,"")||"reckless-production")+".wav";
  const file=new File([blob],fileName,{type:"audio/wav"});
  const track={title,artist:String(details.artist||"Reckless Records Studio"),genre:"Production",playlist:"Productions",rotation:"library",fileName,mime:"audio/wav",addedAt:new Date().toISOString()};
  if(rrCloudReady()){
   const cloud=await rrCloudUploadTrack(track,file);Object.assign(track,{cloudId:cloud.id,object_path:cloud.object_path,remote:true});
  }else{
   track.localBlobKey="track-"+crypto.randomUUID();await rrBlobPut(track.localBlobKey,file);
  }
  rrTracks.unshift(track);rrWrite("rr_music",rrTracks);renderMusic();
  return {id:String(track.cloudId||track.localBlobKey),source:track.cloudId?"CLOUD":"LOKAL"};
 }
};

function renderMusic(){
 const filter=$("musicFilter"),rotation=$("rotationFilter");if(!filter)return;
 const search=$("musicSearch"),term=(search?.value||"").trim().toLowerCase();const playlists=[...new Set(rrTracks.map(t=>t.playlist).filter(Boolean))];filter.innerHTML='<option value="">Alle Playlists</option>'+playlists.map(p=>'<option>'+esc(p)+'</option>').join("");
 const visible=rrTracks.map((t,i)=>({...t,_i:i})).filter(t=>(!filter.value||t.playlist===filter.value)&&(!rotation.value||t.rotation===rotation.value)&&(!term||(t.title+" "+t.artist+" "+t.genre+" "+t.playlist).toLowerCase().includes(term)));
 $("musicList").innerHTML=visible.length?visible.map(t=>'<div class="item"><strong>'+esc(t.title)+' — '+esc(t.artist)+'</strong><small>'+esc(t.genre||"Ohne Genre")+' · '+esc(t.playlist||"Ohne Playlist")+' · '+esc(t.rotation)+' · '+(t.cloudId?"CLOUD":"LOKAL")+'</small><div class="item-actions"><button class="mini" data-music-play="'+t._i+'">PLAY</button><button class="mini" data-music-queue="'+t._i+'">QUEUE</button><button class="danger-mini" data-music-delete="'+t._i+'">LÖSCHEN</button></div></div>').join(""):'<div class="empty">Noch keine Musik hinzugefügt.</div>';
 $("musicQueue").innerHTML=rrQueue.length?rrQueue.map((idx,n)=>{const t=rrTracks[idx];return t?'<div class="item queue-row" draggable="true" data-queue-row="'+n+'"><span class="drag-handle">☰</span><strong>'+(n+1)+'. '+esc(t.title)+'</strong><small>'+esc(t.artist)+'</small><div class="item-actions"><button class="mini" data-queue-up="'+n+'" '+(n===0?'disabled':'')+'>↑</button><button class="mini" data-queue-down="'+n+'" '+(n===rrQueue.length-1?'disabled':'')+'>↓</button><button class="danger-mini" data-queue-remove="'+n+'">×</button></div></div>':""}).join(""):'<div class="empty">Queue ist leer.</div>';
 $("musicQueue").querySelectorAll("[data-queue-up],[data-queue-down]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.queueUp??b.dataset.queueDown),j=i+(b.dataset.queueUp!==undefined?-1:1);if(j<0||j>=rrQueue.length)return;[rrQueue[i],rrQueue[j]]=[rrQueue[j],rrQueue[i]];rrWrite("rr_music_queue",rrQueue);renderMusic();});
 $("musicQueue").querySelectorAll("[data-queue-remove]").forEach(b=>b.onclick=()=>{rrQueue.splice(Number(b.dataset.queueRemove),1);rrWrite("rr_music_queue",rrQueue);renderMusic();});
 let draggedQueueIndex=null;$("musicQueue").querySelectorAll("[data-queue-row]").forEach(row=>{row.addEventListener("dragstart",e=>{draggedQueueIndex=Number(row.dataset.queueRow);e.dataTransfer.effectAllowed="move";});row.addEventListener("dragover",e=>e.preventDefault());row.addEventListener("drop",e=>{e.preventDefault();const to=Number(row.dataset.queueRow);if(draggedQueueIndex===null||draggedQueueIndex===to)return;const [item]=rrQueue.splice(draggedQueueIndex,1);rrQueue.splice(to,0,item);draggedQueueIndex=null;rrWrite("rr_music_queue",rrQueue);renderMusic();});});
 $("musicList").querySelectorAll(".item").forEach(row=>{const play=row.querySelector("[data-music-play]");if(!play)return;const track=rrTracks[Number(play.dataset.musicPlay)];if(!track||!rrPlannerTrackKey(track))return;row.draggable=true;row.title="In den Show Planner ziehen, um einen Songblock anzulegen";row.addEventListener("dragstart",e=>{e.dataTransfer.effectAllowed="copy";e.dataTransfer.setData("text/plain","music:"+rrPlannerTrackKey(track));});});
 $("musicList").querySelectorAll("[data-music-play]").forEach(b=>b.onclick=()=>playTrack(Number(b.dataset.musicPlay)));
 $("musicList").querySelectorAll("[data-music-queue]").forEach(b=>b.onclick=()=>{rrQueue.push(Number(b.dataset.musicQueue));rrWrite("rr_music_queue",rrQueue);renderMusic();});
 $("musicList").querySelectorAll("[data-music-delete]").forEach(b=>b.onclick=async()=>{const n=Number(b.dataset.musicDelete),t=rrTracks[n];if(!confirm("Track aus der Bibliothek entfernen?"))return;try{if(t.cloudId){const r=await fetch(SUPABASE_URL+"/rest/v1/music_tracks?id=eq."+encodeURIComponent(t.cloudId),{method:"DELETE",headers:rrAuthHeaders()});if(!r.ok)throw new Error("Cloud-Löschung nicht erlaubt");}rrTracks.splice(n,1);rrWrite("rr_music",rrTracks);rrQueue=rrQueue.filter(x=>x!==n).map(x=>x>n?x-1:x);rrWrite("rr_music_queue",rrQueue);renderMusic();}catch(e){alert(e.message);}});
}
const rrFadeControl=$("musicFadeSeconds");if(rrFadeControl){rrFadeControl.value=String(rrTransitionSeconds);$("musicFadeLabel").textContent=rrTransitionSeconds+" Sek.";}rrFadeControl?.addEventListener("input",e=>{rrTransitionSeconds=Number(e.target.value);rrWrite("rr_transition_seconds",rrTransitionSeconds);$("musicFadeLabel").textContent=rrTransitionSeconds+" Sek.";});
function rrApplyFadeIn(){if(!rrActiveAudio)return;clearInterval(rrFadeTimer);const target=1,seconds=rrTransitionSeconds;if(seconds<=0){rrActiveAudio.volume=target;return;}rrActiveAudio.volume=0;const started=performance.now();rrFadeTimer=setInterval(()=>{const p=Math.min(1,(performance.now()-started)/(seconds*1000));rrActiveAudio.volume=p*target;if(p>=1)clearInterval(rrFadeTimer);},50);}
async function rrFadeOutAndPause(){if(!rrActiveAudio||rrActiveAudio.paused)return;clearInterval(rrFadeTimer);const seconds=rrTransitionSeconds;if(seconds<=0){rrActiveAudio.pause();rrActiveAudio.volume=1;return;}const initial=rrActiveAudio.volume,started=performance.now();await new Promise(resolve=>{rrFadeTimer=setInterval(()=>{const p=Math.min(1,(performance.now()-started)/(seconds*1000));rrActiveAudio.volume=initial*(1-p);if(p>=1){clearInterval(rrFadeTimer);rrActiveAudio.pause();rrActiveAudio.volume=1;resolve();}},50);});}
async function playTrack(index, autoStart=false){
 const t=rrTracks[index];if(!t){if(autoStart)rrAutoDjPending=false;return;}
 if(autoStart)rrAutoDjPending=true;
 try{
  const url=await rrTrackUrl({...t,_index:index});
  rrActiveAudio.src=url;
  await rrActiveAudio.play();
  rrAutoDjPending=false;
  rrCurrentPlayout={title:t.title,artist:t.artist,trackKey:rrAutoDjTrackKey(t,index),startedAt:new Date().toISOString()};
  if(autoStart)rrAutoDjRememberTrack(t,index);
  rrAutoCrossfadeLastTrack=null;
  rrUpdateNextTrackDisplay("Nächster Titel wird vorbereitet …");
  $("musicNowPlaying").textContent="ON AIR · "+t.title+" — "+t.artist;
  const event={track_id:t.cloudId||null,title:t.title,artist:t.artist,played_at:new Date().toISOString(),source:"Studio Playout"};rrLogBroadcastEvent("TRACK_STARTED",{title:t.title,artist:t.artist});
  rrHistory.unshift({title:t.title,artist:t.artist,playedAt:event.played_at,source:event.source});rrHistory=rrHistory.slice(0,500);rrWrite("rr_play_history",rrHistory);
  if(rrCloudReady())fetch(SUPABASE_URL+"/rest/v1/play_events",{method:"POST",headers:{...rrAuthHeaders(),"Content-Type":"application/json"},body:JSON.stringify(event)}).catch(()=>{});
  renderAutomationDesk();
 }catch(e){
  rrAutoDjPending=false;
  if(autoStart){rrAutoDjMarkFailed(t,index,e.message);rrAutoDjRetryAt=Date.now()+1000;}
  $("musicNowPlaying").textContent="PLAYOUT FEHLER · "+e.message;rrLogBroadcastEvent("PLAYOUT_ERROR",{message:e.message,title:t.title,artist:t.artist});
  renderAutomationDesk();
 }
}
$("musicForm")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const files=[...Array.from($("musicFile")?.files||[]),...Array.from($("musicFolder")?.files||[])].filter((file,index,array)=>array.findIndex(other=>other.name===file.name&&other.size===file.size&&other.lastModified===file.lastModified)===index).filter(file=>file.type.startsWith("audio/")||/\.(mp3|wav|m4a|aac|ogg|flac|aiff?)$/i.test(file.name));
 if(!files.length){alert("Bitte mindestens eine Audiodatei oder einen Musikordner auswählen.");return;}
 const tooLarge=files.filter(file=>file.size>100*1024*1024);
 if(tooLarge.length){alert(tooLarge.length+" Datei(en) überschreiten das 100-MB-Limit und werden übersprungen.");}
 const queue=files.filter(file=>file.size<=100*1024*1024);
 const submit=e.target.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
 const progress=$("musicImportProgress");let success=0,failed=0;
 try{
  for(let i=0;i<queue.length;i++){
   const file=queue[i],cleanName=file.name.split("/").pop().replace(/\.[^.]+$/,"").trim()||file.name;
   const track={title:($("musicTitle").value.trim()&&queue.length===1)?$("musicTitle").value.trim():cleanName,artist:$("musicArtist").value.trim()||"Unbekannter Interpret",genre:$("musicGenre").value,playlist:$("musicPlaylist").value.trim(),rotation:$("musicRotation").value,fileName:file.name,mime:file.type||"audio/mpeg",addedAt:new Date().toISOString()};
   if(progress)progress.textContent="IMPORTIERE "+(i+1)+" / "+queue.length+" · "+file.name;
   try{
    if(rrCloudReady()){
     const cloud=await rrCloudUploadTrack(track,file);Object.assign(track,{cloudId:cloud.id,object_path:cloud.object_path,remote:true});
    }else{
     track.localBlobKey="track-"+crypto.randomUUID();await rrBlobPut(track.localBlobKey,file);
    }
    rrTracks.unshift(track);success++;
    rrWrite("rr_music",rrTracks);
   }catch(fileError){failed++;console.warn("Musikimport fehlgeschlagen:",file.name,fileError);}
  }
  renderMusic();
  if(progress)progress.textContent="FERTIG · "+success+" TRACKS IMPORTIERT · "+failed+" FEHLER · "+(files.length-queue.length)+" ZU GROSS ÜBERSPRUNGEN";
  rrCloudStatus((rrCloudReady()?"CLOUD":"LOKAL / INDEXEDDB")+" · "+success+" VON "+files.length+" TRACKS ÜBERNOMMEN",failed>0);
  e.target.reset();
 }catch(err){rrCloudStatus("IMPORT FEHLGESCHLAGEN: "+err.message,true);}
 finally{if(submit)submit.disabled=false;}
});

$("musicPlay")?.addEventListener("click",async()=>{
 rrAutoDjManualPause=false;
 if(rrActiveAudio?.src&&rrActiveAudio.paused&&!rrActiveAudio.ended){try{await rrActiveAudio.play();}catch(e){$("musicNowPlaying").textContent="WIEDERGABE FEHLER · "+e.message;}renderAutomationDesk();return;}
 if(rrQueue.length){const idx=rrQueue.shift();rrWrite("rr_music_queue",rrQueue);renderMusic();playTrack(idx,rrAutoDjEnabled);renderAutomationDesk();return;}
 if(rrTracks.length)playTrack(0,rrAutoDjEnabled);else $("musicNowPlaying").textContent="ZUERST Tracks importieren.";
});
$("musicPause")?.addEventListener("click",async()=>{rrAutoDjManualPause=true;await rrFadeOutAndPause();rrLogBroadcastEvent("PLAYOUT_PAUSED",{title:$("musicNowPlaying")?.textContent||""});renderAutomationDesk();});
$("musicNext")?.addEventListener("click",()=>rrPlayNext());
async function rrPrepareNextDeck(autoMode=false){
 if(!rrDeckB){$("dualDeckStatus").textContent="DUAL-DECK NICHT VERFÜGBAR.";rrUpdateNextTrackDisplay("Dual-Deck nicht verfügbar");return;}
 if(rrAutoPrepareBusy)return;
 const request=++rrAutoPrepareToken;
 rrAutoPrepareBusy=true;
 let choice=null;
 try{
  let queueChanged=false;
  while(rrQueue.length&&!rrTracks[rrQueue[0]]){rrQueue.shift();queueChanged=true;}
  if(queueChanged){rrWrite("rr_music_queue",rrQueue);renderMusic();}
  if(rrQueue.length){
   const index=rrQueue[0],track=rrTracks[index];
   choice={index,track,key:rrAutoDjTrackKey(track,index),source:"queue",autoMode};
  }else if(autoMode&&rrAutoDjEnabled&&!rrAutoDjManualPause&&rrAutoDjAllowed()){
   const pick=rrAutoDjSelectTrack();
   if(pick)choice={...pick,source:"rotation"};
  }
  if(!choice){
   if(!autoMode){
    rrUpdateNextTrackDisplay("Warteschlange ist leer");
    $("dualDeckStatus").textContent="QUEUE LEER · AUTO-DJ STARTEN FÜR AUTOMATISCHE ROTATION";
    return;
   }
   rrUpdateNextTrackDisplay(rrTracks.length?"Keine freigegebene Rotation":"Keine Tracks in der Musikbibliothek");
   $("dualDeckStatus").textContent=rrTracks.length?"AUTO-DJ · KEIN TRACK MIT FREIGEGEBENER ROTATION":"AUTO-DJ · MUSIKBIBLIOTHEK LEER";
   rrAutoDjRetryAt=Date.now()+5000;return;
  }
  const currentKey=rrAutoDjCurrentPlayoutKey();
  if(choice.key===currentKey){rrAutoDjRetryAt=Date.now()+5000;rrUpdateNextTrackDisplay("Nur ein freigegebener Titel vorhanden");return;}
  const outgoing=rrActiveAudio,targetDeck=rrActiveAudio===rrAudio?rrDeckB:rrAudio;
  const url=await rrTrackUrl({...choice.track,_index:choice.index});
  if(request!==rrAutoPrepareToken||outgoing!==rrActiveAudio||currentKey!==rrAutoDjCurrentPlayoutKey())return;
  targetDeck.pause();targetDeck.preload="auto";targetDeck.src=url;targetDeck.currentTime=0;targetDeck.volume=0;
  await new Promise((resolve,reject)=>{
   let settled=false;
   const finish=error=>{
    if(settled)return;settled=true;clearTimeout(timer);
    targetDeck.removeEventListener("canplay",ready);
    targetDeck.removeEventListener("error",failed);
    error?reject(error):resolve();
   };
   const ready=()=>finish();
   const failed=()=>finish(new Error(targetDeck.error?.message||"Nächster Track konnte nicht geladen werden."));
   const timer=setTimeout(()=>finish(new Error("Zeitüberschreitung beim Vorladen des nächsten Tracks.")),15000);
   targetDeck.addEventListener("canplay",ready,{once:true});
   targetDeck.addEventListener("error",failed,{once:true});
   targetDeck.load();
   if(targetDeck.readyState>=3)finish();
  });
  if(request!==rrAutoPrepareToken||outgoing!==rrActiveAudio||currentKey!==rrAutoDjCurrentPlayoutKey()){
   targetDeck.pause();targetDeck.removeAttribute("src");targetDeck.load();return;
  }
  rrPreparedDeck=targetDeck;
  rrPreparedTrack={index:choice.index,track:choice.track,key:choice.key,source:choice.source,autoMode:!!choice.autoMode,currentKey};
  $("dualDeckStatus").textContent=(targetDeck===rrDeckB?"DECK B":"DECK A")+" BEREIT · "+choice.track.title+" — "+choice.track.artist;
  rrUpdateNextTrackDisplay();
 }catch(error){
  if(choice){
   rrAutoDjMarkFailed(choice.track,choice.index,error.message);
   if(choice.source==="queue"&&rrQueue[0]===choice.index){rrQueue.shift();rrWrite("rr_music_queue",rrQueue);renderMusic();}
   rrAutoDjRetryAt=Date.now()+1000;
  }
  $("dualDeckStatus").textContent="NEXT-DECK FEHLER · "+error.message;
  rrUpdateNextTrackDisplay("Vorladen fehlgeschlagen · nächster Versuch folgt");
 }finally{if(request===rrAutoPrepareToken)rrAutoPrepareBusy=false;}
}
async function rrCrossfadeToPrepared(){
 if(!rrPreparedDeck||!rrPreparedTrack){await rrPrepareNextDeck(rrAutoDjEnabled);if(!rrPreparedDeck||!rrPreparedTrack)return;}
 const prepared=rrPreparedTrack,incoming=rrPreparedDeck,outgoing=rrActiveAudio,track=prepared.track;
 if(incoming===outgoing||prepared.currentKey!==rrAutoDjCurrentPlayoutKey()){
  rrDiscardPreparedDeck("Track hat sich geändert · wird neu vorbereitet");return;
 }
 if(prepared.autoMode&&(!rrAutoDjEnabled||rrAutoDjManualPause||!rrAutoDjAllowed())){
  rrDiscardPreparedDeck("Show Planner blockiert den nächsten Song");return;
 }
 if(prepared.source==="queue"&&rrQueue[0]!==prepared.index){
  rrDiscardPreparedDeck("Queue wurde geändert · wird neu vorbereitet");return;
 }
 try{
  await incoming.play();
  if(prepared.autoMode&&(!rrAutoDjEnabled||rrAutoDjManualPause||!rrAutoDjAllowed())){incoming.pause();incoming.volume=0;rrDiscardPreparedDeck("Auto-DJ wurde gestoppt oder der Plan blockiert den Titel");return;}
  if(outgoing!==rrActiveAudio||prepared.currentKey!==rrAutoDjCurrentPlayoutKey()){
   incoming.pause();incoming.volume=0;return;
  }
  clearInterval(rrFadeTimer);clearInterval(rrCrossfadeTimer);
  const seconds=rrTransitionSeconds;let transitionCompleted=true;
  if(seconds<=0){outgoing.pause();outgoing.volume=1;incoming.volume=1;}
  else{
   const started=performance.now(),outStart=outgoing.paused?0:outgoing.volume;
   await new Promise(resolve=>{rrCrossfadeTimer=setInterval(()=>{
    if(prepared.autoMode&&(!rrAutoDjEnabled||rrAutoDjManualPause||!rrAutoDjAllowed())){
     clearInterval(rrCrossfadeTimer);rrCrossfadeTimer=null;outgoing.volume=1;incoming.pause();incoming.volume=0;transitionCompleted=false;resolve();return;
    }
    const p=Math.min(1,(performance.now()-started)/(seconds*1000));
    incoming.volume=p;outgoing.volume=outStart*(1-p);
    if(p>=1){clearInterval(rrCrossfadeTimer);rrCrossfadeTimer=null;outgoing.pause();outgoing.volume=1;incoming.volume=1;resolve();}
   },30);});
  }
  if(!transitionCompleted){rrDiscardPreparedDeck("Übergang wegen Sendepause abgebrochen");return;}
  if(prepared.source==="queue"){rrQueue.shift();rrWrite("rr_music_queue",rrQueue);renderMusic();}
  if(rrCurrentPlayout)rrLogBroadcastEvent("TRACK_FINISHED",{title:rrCurrentPlayout.title,artist:rrCurrentPlayout.artist,duration_seconds:Number.isFinite(outgoing.duration)?Math.round(outgoing.duration):null,played_seconds:Math.round(outgoing.currentTime||0),transitioned:true});
  rrActiveAudio=incoming;
  const playedAt=new Date().toISOString();
  rrCurrentPlayout={title:track.title,artist:track.artist,trackKey:prepared.key,startedAt:playedAt};
  if(rrAutoDjEnabled||prepared.source==="rotation")rrAutoDjRememberTrack(track,prepared.index);
  $("musicNowPlaying").textContent="ON AIR · "+track.title+" — "+track.artist;
  const event={track_id:track.cloudId||null,title:track.title,artist:track.artist,played_at:playedAt,source:"Studio Playout"};
  rrLogBroadcastEvent("TRACK_STARTED",{title:track.title,artist:track.artist,deck:incoming===rrAudio?"A":"B"});
  rrHistory.unshift({title:track.title,artist:track.artist,playedAt,source:event.source});rrHistory=rrHistory.slice(0,500);rrWrite("rr_play_history",rrHistory);
  if(rrCloudReady())fetch(SUPABASE_URL+"/rest/v1/play_events",{method:"POST",headers:{...rrAuthHeaders(),"Content-Type":"application/json"},body:JSON.stringify(event)}).catch(()=>{});
  rrPreparedDeck=outgoing;rrPreparedTrack=null;rrAutoCrossfadeLastTrack=null;
  $("dualDeckStatus").textContent=(incoming===rrAudio?"DECK A":"DECK B")+" ON AIR · Nächster Titel wird vorbereitet";
  rrUpdateNextTrackDisplay("Nächster Titel wird vorbereitet …");renderAutomationDesk();
 }catch(error){
  incoming.pause();incoming.volume=0;
  $("dualDeckStatus").textContent="ÜBERBLENDUNG FEHLGESCHLAGEN · "+error.message;
  rrUpdateNextTrackDisplay("Übergang fehlgeschlagen · aktuelle Wiedergabe bleibt aktiv");
 }
}
$("musicPrepareNext")?.addEventListener("click",()=>rrPrepareNextDeck(rrAutoDjEnabled));
$("musicCrossfade")?.addEventListener("click",rrCrossfadeToPrepared);
let rrAutoCrossfadeBusy=false,rrAutoCrossfadeLastTrack=null;
async function rrAutoCrossfadeTick(){
 if(rrAutoCrossfadeBusy||!rrAutoDjEnabled||rrAutoDjManualPause||!rrActiveAudio||rrActiveAudio.paused||rrActiveAudio.ended)return;
 if(rrAutoDjScheduleGuard&&!rrAutoDjAllowed()){if(rrPreparedTrack)rrDiscardPreparedDeck("Show Planner hat aktuell keinen Musikslot");return;}
 const current=rrAutoDjCurrentPlayoutKey();
 if(current!==rrAutoCrossfadeLastTrack){rrAutoCrossfadeLastTrack=current;if(rrPreparedTrack)rrDiscardPreparedDeck("Neuer Titel · nächster Track wird vorbereitet");}
 if(rrPreparedTrack?.source==="rotation"&&rrQueue.length)rrDiscardPreparedDeck("Warteschlange hat Vorrang");
 if(rrPreparedTrack?.source==="queue"&&rrQueue[0]!==rrPreparedTrack.index)rrDiscardPreparedDeck("Warteschlange wurde geändert");
 if(!rrPreparedTrack){if(Date.now()<rrAutoDjRetryAt)return;await rrPrepareNextDeck(true);return;}
 const remaining=rrActiveAudio.duration-rrActiveAudio.currentTime;if(!Number.isFinite(remaining))return;
 const fade=Math.max(0,rrTransitionSeconds);
 if(remaining<=fade+.5){rrAutoCrossfadeBusy=true;try{await rrCrossfadeToPrepared();rrAutoCrossfadeLastTrack=null;}finally{rrAutoCrossfadeBusy=false;}}
}
setInterval(()=>{rrAutoCrossfadeTick().catch(error=>{const status=$("dualDeckStatus");if(status)status.textContent="AUTO-CROSSFADE FEHLER · "+error.message;});},500);


$("musicShuffle")?.addEventListener("click",()=>{for(let i=rrQueue.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[rrQueue[i],rrQueue[j]]=[rrQueue[j],rrQueue[i]];}rrWrite("rr_music_queue",rrQueue);renderMusic();});
function rrCurrentShowBlock(){
 const now=new Date(),date=todayISO(),minutes=now.getHours()*60+now.getMinutes();
 return shows.filter(s=>s.date===date&&minutes>=minutesOf(s)&&minutes<minutesOf(s)+Number(s.duration||10))
  .sort((a,b)=>minutesOf(b)-minutesOf(a))[0]||null;
}
function rrAutoDjAllowed(){
 if(rrAutoDjEmergencyOverride)return true;
 if(!rrAutoDjScheduleGuard)return true;
 return rrCurrentShowBlock()?.type==="Song";
}
async function loadEmergencyAudioAssets(){
 const select=$("autoDjEmergencyJingle");if(!select||!supabaseSession?.access_token)return;
 try{
  const rows=await supabaseRequest("/rest/v1/media_assets?bucket=eq.studio-media&select=id,object_path,file_name,mime_type,size_bytes,alt_text,created_at&object_path=like.jingles%25&order=created_at.desc",{headers:{Authorization:"Bearer "+supabaseSession.access_token}});
  privateJingles=rows;
  const preferred=rows.filter(x=>/station/i.test(String(x.alt_text||""))||/final/i.test(String(x.alt_text||"")));
  select.innerHTML='<option value="">Jingle auswählen …</option>'+preferred.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.file_name)+'</option>').join("");
 }catch(error){const status=$("autoDjEmergencyStatus");if(status)status.textContent="JINGLE-BIBLIOTHEK NICHT VERFÜGBAR · "+error.message;}
}
function rrRenderSafetyDesk(){
 const status=$("autoDjSafetyStatus"),detail=$("autoDjSafetyDetail"),blockLabel=$("autoDjSafetyBlock"),nextLabel=$("autoDjSafetyNext"),warnings=$("autoDjSafetyWarnings");
 const block=rrCurrentShowBlock(),now=new Date(),minute=now.getHours()*60+now.getMinutes();
 const upcoming=shows.filter(s=>s.date===todayISO()&&minutesOf(s)+Number(s.duration||10)>minute).sort((a,b)=>minutesOf(a)-minutesOf(b));
 const next=upcoming[0]||null;
 if(blockLabel)blockLabel.textContent=block?block.title:"Kein Block aktiv";
 if(nextLabel)nextLabel.textContent=next?"Als Nächstes: "+next.time+" · "+next.title:"Keine weiteren Blöcke heute";
 if(status)status.textContent=rrActiveAudio&&!rrActiveAudio.paused?"PLAYOUT LÄUFT":"KEINE AUDIOWIEDERGABE";
 if(detail)detail.textContent=rrActiveAudio&&!rrActiveAudio.paused?((rrCurrentPlayout?.title||"Audio")+" · "+Math.round(rrActiveAudio.currentTime||0)+"s"):"Player bereit · Watchdog aktiv";
 const missing=upcoming.filter(item=>(item.type==="Song"&&!item.trackId)||(["Jingle","Werbung"].includes(item.type)&&!item.mediaPath));
 if(warnings)warnings.innerHTML=missing.length?'<div class="notice">FEHLENDE MEDIEN · '+missing.length+' PROGRAMMBLÖCKE</div>'+missing.slice(0,8).map(item=>'<div class="safety-warning-row"><b>'+esc(item.time)+' · '+esc(item.type)+'</b><span>'+esc(item.title)+' · '+(item.type==="Song"?"Kein Song verknüpft":"Keine private Audio-Datei zugeordnet")+'</span></div>').join(""):'<div class="statusline">SENDPLAN-ASSETS OK · Keine fehlenden Musik-/Jingle-/Werbe-Zuordnungen.</div>';
}
async function playEmergencyJingle(){
 const status=$("autoDjEmergencyStatus"),asset=privateJingles.find(x=>x.id===$("autoDjEmergencyJingle")?.value);
 if(!asset){if(status)status.textContent="BITTE ZUERST EINEN NOTFALL-JINGLE AUSWÄHLEN.";return;}
 try{
  rrAutoDjEnabled=false;rrAutoDjEmergencyOverride=false;rrAutoDjManualPause=true;rrAutoDjPending=false;
  rrActiveAudio?.pause();
  const url=await signedJingleUrl(asset.object_path);
  rrActiveAudio.src=url;rrActiveAudio.currentTime=0;rrActiveAudio.volume=1;rrActiveAudio.load();await rrActiveAudio.play();
  rrCurrentPlayout={title:asset.file_name,artist:"NOTFALL-JINGLE",startedAt:new Date().toISOString(),kind:"emergency-jingle"};
  $("musicNowPlaying").textContent="ON AIR · NOTFALL-JINGLE · "+asset.file_name;
  if(status)status.textContent="NOTFALL-JINGLE LÄUFT · "+asset.file_name;
  rrLogBroadcastEvent("EMERGENCY_JINGLE_STARTED",{file:asset.file_name});
  renderAutomationDesk();
 }catch(error){if(status)status.textContent="NOTFALL-JINGLE FEHLER · "+error.message;}
}
function startEmergencyRotation(){
 rrAutoDjEmergencyOverride=true;rrAutoDjEnabled=true;rrAutoDjManualPause=false;rrAutoDjPending=false;rrAutoDjRetryAt=0;rrAutoDjLastBlockKey="";
 rrActiveAudio?.pause();rrCurrentPlayout=null;rrLogBroadcastEvent("EMERGENCY_ROTATION_STARTED");
 if($("autoDjEmergencyStatus"))$("autoDjEmergencyStatus").textContent="NOTFALL-ROTATION AKTIV · PLAN-GUARD WIRD ÜBERSTEUERT.";
 renderAutomationDesk();rrPlayNext();
}
function stopEmergencyRotation(){
 rrAutoDjEmergencyOverride=false;rrAutoDjEnabled=false;rrAutoDjManualPause=true;rrDiscardPreparedDeck("Notfall-Rotation gestoppt");rrActiveAudio?.pause();rrCurrentPlayout=null;rrLogBroadcastEvent("EMERGENCY_ROTATION_STOPPED");
 if($("autoDjEmergencyStatus"))$("autoDjEmergencyStatus").textContent="NOTFALL-ROTATION GESTOPPT.";
 renderAutomationDesk();
}
function rrSafetyWatchdogTick(){
 const audio=rrActiveAudio;
 if(!audio||audio.paused||audio.ended){rrRenderSafetyDesk();return;}
 if(audio!==rrSafetyLastAudio){rrSafetyLastAudio=audio;rrSafetyLastProgressAt=Date.now();rrSafetyLastCurrentTime=audio.currentTime||0;}
 const current=Number(audio.currentTime||0);
 if(current>rrSafetyLastCurrentTime+.15){rrSafetyLastCurrentTime=current;rrSafetyLastProgressAt=Date.now();}
 if(audio.readyState>=2&&Date.now()-rrSafetyLastProgressAt>14000&&Date.now()-rrSafetyLastAlertAt>30000){
  rrSafetyLastAlertAt=Date.now();
  const message="WIEDERGABE-STILLSTAND ERKANNT · "+(rrCurrentPlayout?.title||"Unbekannter Titel");
  if($("autoDjEmergencyStatus"))$("autoDjEmergencyStatus").textContent=message;
  rrAutomationStatus(message);rrLogBroadcastEvent("PLAYOUT_STALLED",{title:rrCurrentPlayout?.title||"",current_time:current});
  if(rrAutoDjEnabled&&!rrAutoDjEmergencyOverride&&rrCurrentShowBlock()?.type==="Song"&&!rrAutoDjPending){
   const track=rrTracks.findIndex(t=>t.title===rrCurrentPlayout?.title&&t.artist===rrCurrentPlayout?.artist);
   if(track>=0)rrAutoDjMarkFailed(rrTracks[track],track,"Wiedergabe-Fortschritt stand still");
   audio.pause();rrCurrentPlayout=null;rrSafetyLastProgressAt=Date.now();rrPlayNext();
  }
 }
 rrRenderSafetyDesk();
}
[rrAudio,rrDeckB].filter(Boolean).forEach(audio=>{
 audio.addEventListener("timeupdate",()=>{if(audio===rrActiveAudio){rrSafetyLastProgressAt=Date.now();rrSafetyLastCurrentTime=audio.currentTime||0;rrSafetyLastAudio=audio;}});
 audio.addEventListener("error",()=>{
  rrLogBroadcastEvent("PLAYOUT_MEDIA_ERROR",{code:audio.error?.code||0,message:audio.error?.message||"Audiofehler"});
  if(audio===rrActiveAudio&&rrAutoDjEnabled&&!rrAutoDjEmergencyOverride&&!rrAutoDjPending&&rrCurrentShowBlock()?.type==="Song"){
   audio.pause();rrCurrentPlayout=null;rrAutoDjRetryAt=Date.now();rrPlayNext();
  }
  if($("autoDjEmergencyStatus"))$("autoDjEmergencyStatus").textContent="AUDIO-FEHLER · "+(audio.error?.message||"Quelldatei prüfen");
 });
});
setInterval(rrSafetyWatchdogTick,4000);
$("autoDjEmergencyPlay")?.addEventListener("click",playEmergencyJingle);
$("autoDjEmergencyRotation")?.addEventListener("click",startEmergencyRotation);
$("autoDjEmergencyStop")?.addEventListener("click",stopEmergencyRotation);
$("autoDjEmergencyJingle")?.addEventListener("change",()=>{if($("autoDjEmergencyStatus"))$("autoDjEmergencyStatus").textContent="NOTFALL-JINGLE AUSGEWÄHLT";});
function rrAutomationStatus(message){
 const el=$("autoDjScheduleStatus");if(el)el.textContent=message;
}
function renderAutomationDesk(){
 const block=rrCurrentShowBlock();
 const state=$("autoDjStateLabel"),hint=$("autoDjStateHint"),signal=$("autoDjSignal");
 const start=$("autoDjStart"),stop=$("autoDjStop"),guard=$("autoDjScheduleGuard"),autoBreaks=$("autoDjAutoBreaks"),avoid=$("autoDjAvoidRepeats");
 const playableBlock=!rrAutoDjScheduleGuard||["Song","Jingle","Werbung"].includes(block?.type);
 if(state)state.textContent=rrAutoDjEnabled?(playableBlock?"AUTO-DJ AKTIV":"AUTO-DJ WARTET"):"AUTO-DJ AUS";
 if(hint)hint.textContent=rrAutoDjEnabled?(playableBlock?"Die Rotation folgt dem Show Planner; geplante Jingles und Werbespots werden an ihren Slots ausgespielt.":"Wartet auf den nächsten Musik-, Jingle- oder Werbeblock. News und Traffic bleiben für die Liveshow frei."):"Die Rotation ist angehalten. Die manuelle Musikwarteschlange kann weiterhin einzeln abgespielt werden.";
 if(signal)signal.classList.toggle("active",rrAutoDjEnabled&&playableBlock);
 if(start)start.disabled=rrAutoDjEnabled;
 if(stop)stop.disabled=!rrAutoDjEnabled;
 if(guard)guard.checked=rrAutoDjScheduleGuard;
 if(autoBreaks)autoBreaks.checked=rrAutoDjAutoBreaks;
 if(avoid){avoid.value=String(rrAutoDjAvoidRepeats);const out=$("autoDjAvoidRepeatsLabel");if(out)out.value=rrAutoDjAvoidRepeats+" Titel";}
 const current=$("autoDjCurrentShow"),meta=$("autoDjCurrentShowMeta");
 if(current)current.textContent=block?block.title:"Kein aktiver Block";
 if(meta)meta.textContent=block?block.time+" · "+block.duration+" Min. · "+block.type:"Heute läuft laut lokalem Show Planner gerade kein Programmblock";
 const playing=$("musicNowPlaying")?.textContent||"";
 const nowPlaying=$("autoDjNowPlaying");
 if(nowPlaying)nowPlaying.textContent=rrActiveAudio&&!rrActiveAudio.paused?playing.replace(/^ON AIR · /,""):"Kein Titel wird wiedergegeben";
 const queue=$("autoDjQueueCount");if(queue)queue.textContent=rrQueue.length+" Titel";
 rrUpdateNextTrackDisplay();
 if(!rrAutoDjScheduleGuard)rrAutomationStatus("PLAN-GUARD AUS · Auto-DJ läuft unabhängig vom Show Planner.");
 else if(block?.type==="Song")rrAutomationStatus("PLAN-GUARD AKTIV · Musikrotation läuft.");
 else if(["Jingle","Werbung"].includes(block?.type))rrAutomationStatus(rrAutoDjAutoBreaks?(block.mediaPath?"PLAN-GUARD AKTIV · "+block.type+" wird automatisch ausgespielt.":"PLAN-GUARD AKTIV · "+block.type+" hat noch keine private Audiodatei."):"AUTOMATISCHE WERBE-/JINGLE-SLOTS SIND DEAKTIVIERT.");
 else if(block?.type==="News"||block?.type==="Traffic")rrAutomationStatus("TOP-OF-HOUR · "+block.type+" · Auto-DJ pausiert für News / Server-Traffic.");
 else rrAutomationStatus("PLAN-GUARD AKTIV · "+(block?.type||"Kein aktiver Block")+" · Auto-DJ wartet auf den nächsten Musikslot.");
}
async function rrPlayScheduledMediaBlock(block){
 if(!rrAutoDjEnabled||!rrAutoDjScheduleGuard||!rrAutoDjAutoBreaks||rrAutoDjManualPause||!block?.mediaPath||rrAutoDjPending)return;
 rrAutoDjPending=true;
 try{
  const url=await signedJingleUrl(block.mediaPath);
  if(!rrAutoDjEnabled||!rrAutoDjScheduleGuard||rrAutoDjManualPause||rrCurrentShowBlock()!==block)return;
  if(rrActiveAudio){rrActiveAudio.pause();rrActiveAudio.src=url;rrActiveAudio.currentTime=0;rrActiveAudio.volume=1;rrActiveAudio.load();}
  await rrActiveAudio.play();
  rrCurrentPlayout={title:block.mediaTitle||block.title,artist:block.type,startedAt:new Date().toISOString(),kind:"scheduled-media",blockKey:[block.date,block.time,block.type,block.mediaPath].join("|")};
  $("musicNowPlaying").textContent="ON AIR · "+(block.type==="Werbung"?"WERBUNG · ":"JINGLE · ")+(block.mediaTitle||block.title);
  rrLogBroadcastEvent(block.type==="Werbung"?"AD_STARTED":"JINGLE_STARTED",{title:block.mediaTitle||block.title,media_path:block.mediaPath});
  if(block.type==="Werbung"&&block.campaignId){
   const campaign=rrAds.find(item=>String(item.id)===String(block.campaignId));
   if(campaign){
    campaign.playHistory=Array.isArray(campaign.playHistory)?campaign.playHistory:[];
    campaign.playHistory.push({at:new Date().toISOString(),date:block.date,time:block.time,title:block.title});
    if(campaign.playHistory.length>500)campaign.playHistory=campaign.playHistory.slice(-500);
    rrWrite("rr_ad_campaigns",rrAds);
    if($("adplanner")?.classList.contains("active"))renderAds();
   }
  }
 }catch(error){
  if($("musicNowPlaying"))$("musicNowPlaying").textContent="AUTO-DJ · "+block.type+" NICHT ABGESPIELT · "+error.message;
  rrAutomationStatus(block.type+" konnte nicht geladen werden: "+error.message);
 }finally{rrAutoDjPending=false;renderAutomationDesk();}
}
function rrAutoDjTick(){
 if(rrAutoDjEnabled){
  if(rrAutoDjScheduleGuard&&!rrAutoDjManualPause){
   const block=rrCurrentShowBlock();
   const key=block?([block.date,block.time,block.title,block.type,block.mediaPath||""].join("|")):"no-active-block";
   if(key!==rrAutoDjLastBlockKey){
    rrAutoDjLastBlockKey=key;
    if(block?.type==="Jingle"||block?.type==="Werbung"){
     if(rrAutoDjAutoBreaks&&block.mediaPath)rrPlayScheduledMediaBlock(block);
     else{if(rrActiveAudio&&!rrActiveAudio.paused){rrActiveAudio.pause();rrCurrentPlayout=null;}if(block.mediaPath==="")rrAutomationStatus(block.type+" · Keine Audiodatei zugeordnet.");}
    }else if(block?.type==="Song"){
     if(rrCurrentPlayout?.kind==="scheduled-media"){rrActiveAudio?.pause();rrActiveAudio?.removeAttribute("src");rrActiveAudio?.load();rrCurrentPlayout=null;}
     const selectedTrack=block.trackId?rrPlannerTrackById(block.trackId):null;
     const selectedIndex=selectedTrack?rrTracks.indexOf(selectedTrack):-1;
     if(selectedIndex>=0){rrActiveAudio?.pause();rrCurrentPlayout=null;playTrack(selectedIndex,true);}
     else if((!rrActiveAudio||rrActiveAudio.paused)&&!rrAutoDjManualPause)rrPlayNext();
    }else{
     if(rrActiveAudio&&!rrActiveAudio.paused){rrActiveAudio.pause();rrCurrentPlayout=null;}
    }
   }
  }
  if(rrAutoDjAllowed()&&rrActiveAudio?.paused&&!rrAutoDjPending&&!rrAutoDjManualPause&&Date.now()>=rrAutoDjRetryAt)rrPlayNext();
 }
 if($("automation")?.classList.contains("active"))renderAutomationDesk();
}
function rrPlayNext(){
 if(rrAutoDjEnabled&&rrAutoDjScheduleGuard&&!rrAutoDjAllowed()){
  $("musicNowPlaying").textContent="AUTO-DJ WARTET · Show Planner hat aktuell keinen Song-Block.";
  renderAutomationDesk();return;
 }
 while(rrQueue.length&&!rrTracks[rrQueue[0]])rrQueue.shift();
 if(rrQueue.length){const idx=rrQueue.shift();rrWrite("rr_music_queue",rrQueue);renderMusic();playTrack(idx,rrAutoDjEnabled);renderAutomationDesk();return;}
 if(!rrAutoDjEnabled){
  $("musicNowPlaying").textContent="QUEUE BEENDET · AUTO-DJ IST AUS.";
  rrUpdateNextTrackDisplay("Warteschlange ist leer");renderAutomationDesk();return;
 }
 const pick=rrAutoDjSelectTrack();
 if(!pick){
  const retryTimes=[...rrAutoDjFailedUntil.values()].filter(until=>until>Date.now());
  rrAutoDjRetryAt=retryTimes.length?Math.min(...retryTimes):Date.now()+5000;
  $("musicNowPlaying").textContent=rrTracks.length?"AUTO-DJ · KEINE TRACKS MIT FREIGEGEBENER ROTATION VERFÜGBAR":"AUTO-DJ · MUSIKBIBLIOTHEK LEER";
  rrUpdateNextTrackDisplay("Keine freigegebenen Rotationstitel");renderAutomationDesk();return;
 }
 playTrack(pick.index,true);
}
$("autoDjStart")?.addEventListener("click",()=>{
 rrAutoDjEmergencyOverride=false;rrAutoDjEnabled=true;rrAutoDjManualPause=false;rrAutoDjRetryAt=0;rrAutoDjLastBlockKey="";rrLogBroadcastEvent("AUTO_DJ_STARTED");
 renderAutomationDesk();
 if(rrAutoDjScheduleGuard){rrAutoDjTick();return;}
 if(!rrActiveAudio||rrActiveAudio.paused||rrActiveAudio.ended)rrPlayNext();
 else rrAutomationStatus("AUTO-DJ AKTIVIERT · Der laufende Titel spielt zu Ende; danach übernimmt die Rotation.");
});
$("autoDjStop")?.addEventListener("click",async()=>{
 rrAutoDjEmergencyOverride=false;rrAutoDjEnabled=false;rrAutoDjManualPause=false;rrAutoDjPending=false;rrAutoDjRetryAt=0;rrAutoDjLastBlockKey="";rrDiscardPreparedDeck("Auto-DJ gestoppt");await rrFadeOutAndPause();rrLogBroadcastEvent("AUTO_DJ_STOPPED");
 $("musicNowPlaying").textContent="AUTO-DJ GESTOPPT · lokale Wiedergabe pausiert.";
 renderAutomationDesk();
});
$("autoDjAutoBreaks")?.addEventListener("change",event=>{rrAutoDjAutoBreaks=!!event.target.checked;rrWrite("rr_auto_dj_auto_breaks",rrAutoDjAutoBreaks);renderAutomationDesk();});
$("autoDjScheduleGuard")?.addEventListener("change",event=>{
 rrAutoDjScheduleGuard=!!event.target.checked;rrWrite("rr_auto_dj_schedule_guard",rrAutoDjScheduleGuard);rrAutoDjLastBlockKey="";
 renderAutomationDesk();
 if(rrAutoDjEnabled&&rrAutoDjAllowed()&&rrActiveAudio?.paused&&!rrAutoDjManualPause)rrPlayNext();
});
$("autoDjAvoidRepeats")?.addEventListener("input",event=>{
 rrAutoDjAvoidRepeats=Math.max(0,Math.min(20,Number(event.target.value)||0));
 rrWrite("rr_auto_dj_avoid_repeats",rrAutoDjAvoidRepeats);
 const out=$("autoDjAvoidRepeatsLabel");if(out)out.value=rrAutoDjAvoidRepeats+" Titel";
});
setInterval(rrAutoDjTick,1000);

function rrAttachDeckEvents(deck){
 deck?.addEventListener("ended",()=>{
  if(deck!==rrActiveAudio)return;
  if(rrCurrentPlayout){rrLogBroadcastEvent("TRACK_FINISHED",{title:rrCurrentPlayout.title,artist:rrCurrentPlayout.artist,duration_seconds:Number.isFinite(deck.duration)?Math.round(deck.duration):null,played_seconds:Math.round(deck.currentTime||0)});rrCurrentPlayout=null;}
  rrPlayNext();
 });
 deck?.addEventListener("error",()=>{
  if(deck!==rrActiveAudio||!deck.src)return;
  const failed=rrTracks.find(track=>track.title===rrCurrentPlayout?.title&&track.artist===rrCurrentPlayout?.artist)||null;
  const failedIndex=failed?rrTracks.indexOf(failed):-1;
  $("musicNowPlaying").textContent="AUDIO-DEKODIERFEHLER · Titel wird übersprungen.";
  if(failed)rrAutoDjMarkFailed(failed,failedIndex,"Audio-Dekodierfehler");
  else if(rrCurrentPlayout)rrLogBroadcastEvent("TRACK_ERROR",{title:rrCurrentPlayout.title,artist:rrCurrentPlayout.artist,message:"Audio-Wiedergabefehler",played_seconds:Math.round(rrCurrentPlayout.played_seconds||0)});
  deck.pause();rrCurrentPlayout=null;
  if(rrAutoDjEnabled&&!rrAutoDjManualPause){rrAutoDjPending=false;rrAutoDjRetryAt=Date.now();rrPlayNext();}
 });
}
rrAttachDeckEvents(rrAudio);rrAttachDeckEvents(rrDeckB);
$("musicSearch")?.addEventListener("input",renderMusic);
$("musicCloudRefresh")?.addEventListener("click",loadCloudTracks);
// ---- Broadcast log / Sendeprotokoll ----
let rrBroadcastLog=rrRead("rr_broadcast_log",[]);
let rrCurrentPlayout=null;
function rrLogBroadcastEvent(type,details={}){
 const row={id:crypto.randomUUID(),at:new Date().toISOString(),type,...details};
 rrBroadcastLog.unshift(row);rrBroadcastLog=rrBroadcastLog.slice(0,2000);rrWrite("rr_broadcast_log",rrBroadcastLog);
 if($("broadcastLogList"))renderBroadcastLog();
}
function renderBroadcastLog(){
 const host=$("broadcastLogList");if(!host)return;
 const rows=rrBroadcastLog.slice(0,100);
 host.innerHTML=rows.length?rows.map(x=>'<div class="item"><strong>'+esc(x.title||x.type.replaceAll("_"," "))+'</strong><small>'+new Date(x.at).toLocaleString("de-DE")+' · '+esc(x.artist||x.message||"Sendeereignis")+'</small></div>').join(""):'<div class="empty">Noch keine Sendeereignisse protokolliert.</div>';
 const count=$("broadcastLogCount");if(count)count.textContent=rrBroadcastLog.length+" EREIGNISSE";
}
$("broadcastLogExport")?.addEventListener("click",()=>{
 const cols=["at","type","title","artist","duration_seconds","played_seconds","message"];
 const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
 const csv=[cols.join(";"),...rrBroadcastLog.slice().reverse().map(row=>cols.map(k=>quote(row[k])).join(";"))].join("\r\n");
 const url=URL.createObjectURL(new Blob(["\\ufeff"+csv],{type:"text/csv;charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download="reckless-sendeprotokoll-"+todayISO()+".csv";link.click();URL.revokeObjectURL(url);
});
$("broadcastLogClear")?.addEventListener("click",()=>{
 if(!confirm("Das lokale Sendeprotokoll wirklich vollständig löschen?"))return;
 rrBroadcastLog=[];rrWrite("rr_broadcast_log",rrBroadcastLog);renderBroadcastLog();
});
function renderLiveDesk(){renderBroadcastLog();const now=new Date();$("studioClock").textContent=now.toLocaleTimeString("de-DE");$("studioDate").textContent=now.toLocaleDateString("de-DE",{weekday:"long",year:"numeric",month:"long",day:"numeric"});$("cueList").innerHTML=rrCues.length?rrCues.map((c,i)=>'<div class="item"><strong>'+esc(c.text)+'</strong><small>'+esc(c.type)+' · '+esc(c.time||"ohne Zeitmarke")+'</small><div class="item-actions"><button class="danger-mini" data-cue-delete="'+i+'">ENTFERNEN</button></div></div>').join(""):'<div class="empty">Noch keine Show-Notizen.</div>';document.querySelectorAll("[data-cue-delete]").forEach(b=>b.onclick=()=>{rrCues.splice(Number(b.dataset.cueDelete),1);rrWrite("rr_cues",rrCues);renderLiveDesk();});$("hotkeyList").innerHTML=rrHotkeys.map(h=>'<div class="item"><strong>KEY '+esc(h.key)+' · '+esc(h.label||h.fileName)+'</strong><small>'+esc(h.fileName)+'</small></div>').join("")||'<div class="empty">Keine Jingle-Hotkeys belegt.</div>';}
$("cueForm")?.addEventListener("submit",e=>{e.preventDefault();rrCues.unshift({text:$("cueText").value,time:$("cueTime").value,type:$("cueType").value,createdAt:new Date().toISOString()});rrWrite("rr_cues",rrCues);e.target.reset();renderLiveDesk();});
$("hotkeyForm")?.addEventListener("submit",async e=>{e.preventDefault();const f=$("hotkeyFile").files[0];if(!f)return;if(f.size>8*1024*1024){alert("Jingle-Datei maximal 8 MB.");return;}const key=$("hotkeyKey").value;const localBlobKey="hotkey-"+key;await rrBlobPut(localBlobKey,f);rrHotkeys=rrHotkeys.filter(h=>h.key!==key);rrHotkeys.push({key,label:$("hotkeyLabel").value,fileName:f.name,mime:f.type,localBlobKey});rrWrite("rr_hotkeys",rrHotkeys);e.target.reset();renderLiveDesk();});
document.addEventListener("keydown",async e=>{if(e.target.matches("input,textarea,select")||e.ctrlKey||e.altKey||e.metaKey)return;const h=rrHotkeys.find(x=>x.key===e.key);if(!h)return;try{const blob=h.localBlobKey?await rrBlobGet(h.localBlobKey):null;if(!blob)return;const audio=new Audio(URL.createObjectURL(blob));audio.play().catch(()=>{});}catch(err){console.warn("Hotkey-Audio:",err);}});
function tickStudioClock(){const el=$("studioClock");if(el&&document.getElementById("livedesk")?.classList.contains("active")){const n=new Date();el.textContent=n.toLocaleTimeString("de-DE");$("studioDate").textContent=n.toLocaleDateString("de-DE",{weekday:"long",year:"numeric",month:"long",day:"numeric"});}if(rrCountdownEnd){const left=Math.max(0,Math.ceil((rrCountdownEnd-Date.now())/1000));$("clockCountdown").textContent=Math.floor(left/60)+":"+String(left%60).padStart(2,"0");if(left<=0){rrCountdownEnd=0;clearInterval(rrCountdownTimer);$("clockCountdown").textContent="ZEIT ABGELAUFEN";}}}
setInterval(tickStudioClock,1000);
$("clockStart")?.addEventListener("click",()=>{rrCountdownEnd=Date.now()+Math.max(1,Math.min(240,Number($("clockMinutes").value)||5))*60000;clearInterval(rrCountdownTimer);rrCountdownTimer=setInterval(tickStudioClock,250);tickStudioClock();});
$("clockStop")?.addEventListener("click",()=>{rrCountdownEnd=0;clearInterval(rrCountdownTimer);$("clockCountdown").textContent="GESTOPPT";});
async function loadCommercialAudioAssets(){
 if(!supabaseSession?.access_token)return;
 try{
  const rows=await supabaseRequest("/rest/v1/media_assets?bucket=eq.studio-media&select=id,object_path,file_name,mime_type,size_bytes,alt_text,created_at&object_path=like.jingles%25&order=created_at.desc",{headers:{Authorization:"Bearer "+supabaseSession.access_token}});
  privateJingles=rows;
  renderCommercialAudioOptions();
  renderAds();
 }catch(error){const status=$("adFormStatus");if(status)status.textContent="WERBE-AUDIOS NICHT GELADEN · "+error.message;}
}
function renderCommercialAudioOptions(){
 const select=$("adMediaAsset");if(!select)return;
 const chosen=select.value;
 const ads=privateJingles.filter(x=>/advertising|werbung/i.test(String(x.alt_text||""))||/werbung|advert/i.test(String(x.file_name||"")));
 select.innerHTML='<option value="">Werbespot aus Jingle-Bibliothek wählen …</option>'+ads.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.file_name)+'</option>').join("");
 if(ads.some(x=>x.id===chosen))select.value=chosen;
}
function adWindowBounds(windowLabel){
 const bounds={"Alle Zeiten":[8*60,22*60],"06–10 Uhr":[6*60,10*60],"10–14 Uhr":[10*60,14*60],"14–18 Uhr":[14*60,18*60],"18–22 Uhr":[18*60,22*60],"22–06 Uhr":[22*60,24*60]};
 return bounds[windowLabel]||bounds["Alle Zeiten"];
}
function renderAds(){
 const host=$("adList");if(!host)return;
 host.innerHTML=rrAds.length?rrAds.map((a,i)=>{
  const scheduled=shows.filter(s=>s.campaignId===a.id).length;
  const played=Array.isArray(a.playHistory)?a.playHistory.length:0;
  return '<div class="item"><strong>'+esc(a.name)+' — '+esc(a.client)+'</strong><small>'+esc(a.start)+' bis '+esc(a.end)+' · '+esc(a.window)+' · '+a.frequency+' Spots/Tag · '+a.length+' Sek. · '+esc(a.status)+'</small><small>'+esc(a.mediaTitle||"Kein Spot-Audio verknüpft")+' · '+scheduled+' geplant · '+played+' lokal gestartet</small><div class="item-actions"><button class="mini" data-ad-schedule="'+i+'">SPOTS IN SENDPLAN EINPLANEN</button><button class="mini" data-ad-status="'+i+'">STATUS WECHSELN</button><button class="danger-mini" data-ad-delete="'+i+'">LÖSCHEN</button></div></div>';
 }).join(""):'<div class="empty">Keine Kampagnen angelegt.</div>';
 document.querySelectorAll("[data-ad-status]").forEach(b=>b.onclick=()=>{const a=rrAds[Number(b.dataset.adStatus)],states=["Entwurf","Freigegeben","Aktiv","Pausiert","Abgeschlossen"];a.status=states[(states.indexOf(a.status)+1)%states.length];rrWrite("rr_ad_campaigns",rrAds);renderAds();});
 document.querySelectorAll("[data-ad-delete]").forEach(b=>b.onclick=()=>{rrAds.splice(Number(b.dataset.adDelete),1);rrWrite("rr_ad_campaigns",rrAds);renderAds();});
 document.querySelectorAll("[data-ad-schedule]").forEach(b=>b.onclick=()=>scheduleAdCampaign(Number(b.dataset.adSchedule)));
 renderCommercialAudioOptions();
}
function scheduleAdCampaign(index){
 const campaign=rrAds[index],date=$("adScheduleDate")?.value||todayISO(),status=$("adScheduleStatus");
 if(!campaign)return;
 if(!["Freigegeben","Aktiv"].includes(campaign.status)){if(status)status.textContent="KAMPAGNE ZUERST FREIGEBEN ODER AKTIVIEREN.";return;}
 if(date<campaign.start||date>campaign.end){if(status)status.textContent="DAS AUSGEWÄHLTE DATUM LIEGT AUSSERHALB DER KAMPAGNENLAUFZEIT.";return;}
 const media=privateJingles.find(x=>x.id===campaign.mediaId)||null;
 if(!campaign.mediaPath||!media){if(status)status.textContent="KEIN WERBESPOT VERKNÜPFT · Bitte zuerst eine Audio-Datei auswählen.";return;}
 const [startMinute,endMinute]=adWindowBounds(campaign.window);
 const frequency=Math.max(1,Math.min(24,Number(campaign.frequency)||1));
 const duration=Math.max(1,Math.ceil(Number(campaign.length||30)/60));
 const existing=shows.filter(x=>x.campaignId===campaign.id&&x.date===date).length;
 const needed=Math.max(0,frequency-existing);
 if(!needed){if(status)status.textContent="DIE TÄGLICHE SPOT-ANZAHL IST BEREITS EINGEPLANT.";return;}
 const placed=[];
 for(let n=0;n<needed;n++){
  const target=startMinute+Math.round((endMinute-startMinute)*(n+1)/(frequency+1));
  let found=null;
  for(let offset=0;offset<(endMinute-startMinute);offset+=5){
   const minute=target+offset;
   if(minute+duration>endMinute||minute>=1440)continue;
   const candidate={title:campaign.name+" · "+campaign.client,type:"Werbung",time:rrPlannerTimeLabel(minute),date,duration,host:"Werbekampagne · "+campaign.client,mediaPath:campaign.mediaPath,mediaTitle:campaign.mediaTitle,mediaKind:"advertising",campaignId:campaign.id,saved:Date.now()};
   if(!findOverlap(candidate,-1)){found=candidate;break;}
  }
  if(!found)continue;
  shows.push(found);placed.push(found);
 }
 if(placed.length){
  shows.sort((a,b)=>String(a.date).localeCompare(String(b.date))||minutesOf(a)-minutesOf(b));
  write("rr_shows",shows);syncCloudShows(true);
  if(status)status.textContent=placed.length+" WERBESPOT(S) AM "+date+" EINGEPLANT · SHOW PLANNER WIRD GEÖFFNET.";
  selectedDate=date;page("shows");
 }else if(status)status.textContent="KEINE FREIEN ZEITFENSTER · Prüfe Überschneidungen oder reduziere die Spot-Anzahl.";
}
$("adScheduleDate")?.addEventListener("change",()=>{});
$("adForm")?.addEventListener("submit",e=>{
 e.preventDefault();
 if($("adEnd").value<$("adStart").value){alert("Enddatum darf nicht vor dem Startdatum liegen.");return;}
 const media=privateJingles.find(x=>x.id===$("adMediaAsset")?.value)||null;
 rrAds.unshift({id:crypto.randomUUID(),name:$("adName").value.trim(),client:$("adClient").value.trim(),length:Number($("adLength").value),start:$("adStart").value,end:$("adEnd").value,window:$("adWindow").value,frequency:Number($("adFrequency").value),status:$("adStatus").value,mediaId:media?.id||"",mediaPath:media?.object_path||"",mediaTitle:media?.file_name||"",playHistory:[],createdAt:new Date().toISOString()});
 rrWrite("rr_ad_campaigns",rrAds);e.target.reset();renderAds();
 const status=$("adFormStatus");if(status)status.textContent=media?"KAMPAGNE MIT SPOT-AUDIO GESPEICHERT":"KAMPAGNE GESPEICHERT · SPOT-AUDIO KANN NACHVERKNÜPFT WERDEN";
});
async function loadTeamDesk(){
 const me=currentProfile||{},role=me.role||"besucher",canInvite=["management","admin","owner"].includes(role);
 $("teamMe").textContent=(me.email||"Konto")+" · Rolle: "+role;
 const form=$("teamInviteForm");if(form)form.hidden=!canInvite;
 const token=supabaseSession?.access_token;
 if(!token){$("teamList").textContent="Bitte anmelden, um Teamdaten zu laden.";return;}
 try{
  const response=await fetch(SUPABASE_URL+"/rest/v1/profiles?select=id,email,display_name,role,created_at&order=created_at.asc",{headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token}});
  const data=await response.json();if(!response.ok)throw new Error(data.message||"Profilabfrage nicht erlaubt");
  $("teamList").innerHTML=data.map(p=>'<div class="item"><strong>'+esc(p.display_name||p.email||"Unbekannter Nutzer")+'</strong><small>'+esc(p.email||"")+' · '+esc(studioRoleLabel(p.role))+' · '+esc(p.created_at?new Date(p.created_at).toLocaleDateString("de-DE"):"")+'</small></div>').join("")||'<div class="empty">Noch keine Teamprofile sichtbar.</div>';
 }catch(err){$("teamList").textContent="TEAMDATEN NICHT VERFÜGBAR · "+err.message+" · Prüfe die profiles-RLS-Regeln."}
}
$("teamInviteForm")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const role=currentProfile?.role||"besucher";
 if(!["management","admin","owner"].includes(role)){$("teamInviteStatus").textContent="KEINE BERECHTIGUNG · NUR MANAGEMENT / ADMIN";return;}
 const button=$("teamInviteSubmit");button.disabled=true;$("teamInviteStatus").textContent="EINLADUNG WIRD SERVERSEITIG ERSTELLT …";
 try{
  const response=await fetch(SUPABASE_URL+"/functions/v1/create-team-invite",{method:"POST",headers:{...rrAuthHeaders(),"Content-Type":"application/json"},body:JSON.stringify({email:$("teamInviteEmail").value.trim(),displayName:$("teamInviteName").value.trim(),role:$("teamInviteRole").value})});
  const result=await response.json();if(!response.ok)throw new Error(result.error||result.message||"Einladung fehlgeschlagen");
  $("teamInviteStatus").textContent="EINLADUNG VERSENDET · "+(result.email||$("teamInviteEmail").value.trim())+" · ROLLE "+result.role;
  e.target.reset();await loadTeamDesk();
 }catch(err){$("teamInviteStatus").textContent="EINLADUNG FEHLGESCHLAGEN · "+err.message;}
 finally{button.disabled=false;}
});
$("teamRefresh")?.addEventListener("click",loadTeamDesk);

// ---- Supabase-backed internal team mail (shared between desktop PCs) ----
let teamMailRows=[],teamMailProfiles=[],teamMailFolder="inbox",selectedTeamMailId=null,teamMailPollTimer=null,teamMailLoading=false,teamMailSearchTerm="";
function stopTeamMailPolling(){if(teamMailPollTimer){clearInterval(teamMailPollTimer);teamMailPollTimer=null;}}
function teamMailStatus(message,bad=false){const el=$("teamMailStatus");if(el){el.textContent=message;el.classList.toggle("error",bad);}}
function teamMailProfile(id){return teamMailProfiles.find(p=>p.id===id)||null;}
function teamMailProfileName(id){
 const p=teamMailProfile(id);
 if(p?.display_name)return p.display_name;
 if(p?.email)return p.email;
 if(id===supabaseSession?.user?.id)return supabaseSession?.user?.email||"Mein Konto";
 return "Teammitglied";
}
function teamMailProfileEmail(id){
 const p=teamMailProfile(id);
 if(p?.email)return p.email;
 if(id===supabaseSession?.user?.id)return currentProfile?.email||supabaseSession?.user?.email||"";
 return "";
}
function teamMailInitials(id){
 const name=teamMailProfileName(id),parts=name.split(/[\s._-]+/).filter(Boolean);
 return (parts.length>1?parts[0][0]+parts[1][0]:name.slice(0,2)).toUpperCase();
}
function teamMailDate(value){
 const date=new Date(value);
 return Number.isNaN(date.getTime())?"":date.toLocaleString("de-DE",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
}
function teamMailRowsForFolder(){
 const uid=supabaseSession?.user?.id||"";
 let rows=teamMailRows.filter(m=>{
  if(teamMailFolder==="sent")return m.sender_id===uid;
  if(teamMailFolder==="all")return m.sender_id===uid||m.recipient_id===uid||m.recipient_id===null;
  return m.sender_id!==uid&&(m.recipient_id===uid||m.recipient_id===null);
 });
 const term=teamMailSearchTerm.trim().toLowerCase();
 if(term)rows=rows.filter(m=>{
  const sender=teamMailProfileName(m.sender_id)+" "+teamMailProfileEmail(m.sender_id);
  const target=m.recipient_id?teamMailProfileName(m.recipient_id)+" "+teamMailProfileEmail(m.recipient_id):"alle teammitglieder";
  return [m.subject,m.body,sender,target].join(" ").toLowerCase().includes(term);
 });
 return rows;
}
function renderTeamMail(){
 const uid=supabaseSession?.user?.id||"",list=$("teamMailList"),detail=$("teamMailDetail");
 if(!list||!detail)return;
 const currentEmail=currentProfile?.email||supabaseSession?.user?.email||"E-Mail-Adresse nicht hinterlegt";
 $("teamMailAccount").textContent=currentEmail;
 $("teamMailFrom").value=currentEmail;
 const recipient=$("teamMailRecipient");
 if(recipient){
  const current=recipient.value||"all";
  recipient.innerHTML='<option value="all">Alle Teammitglieder · Team-Verteiler</option>'+teamMailProfiles.filter(p=>p.id!==uid).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.display_name||p.email||"Teammitglied")+' <'+esc(p.email||"E-Mail nicht hinterlegt")+'></option>').join("");
  recipient.value=[...recipient.options].some(o=>o.value===current)?current:"all";
 }
 const unreadCount=teamMailRows.filter(m=>m.sender_id!==uid&&m.recipient_id===uid&&!m.read_at).length;
 $("teamMailUnreadCount").textContent=String(unreadCount);
 $("teamMailInboxButton")?.classList.toggle("active",teamMailFolder==="inbox");
 $("teamMailSentButton")?.classList.toggle("active",teamMailFolder==="sent");
 $("teamMailAllButton")?.classList.toggle("active",teamMailFolder==="all");
 const folderTitles={inbox:["DEIN POSTFACH","Posteingang"],sent:["DEINE AUSGÄNGE","Gesendet"],all:["ALLE NACHRICHTEN","Alle E-Mails"]};
 $("teamMailFolderEyebrow").textContent=folderTitles[teamMailFolder][0];
 $("teamMailFolderTitle").textContent=folderTitles[teamMailFolder][1];
 const rows=teamMailRowsForFolder();
 $("teamMailCount").textContent=rows.length+" E-MAIL"+(rows.length===1?"":"S");
 list.innerHTML=rows.length?rows.map(m=>{
  const incoming=m.sender_id!==uid;
  const personId=incoming?m.sender_id:m.recipient_id;
  const name=incoming?teamMailProfileName(m.sender_id):(m.recipient_id?teamMailProfileName(m.recipient_id):"Alle Teammitglieder");
  const email=incoming?teamMailProfileEmail(m.sender_id):(m.recipient_id?teamMailProfileEmail(m.recipient_id):"Team-Verteiler");
  const unread=incoming&&m.recipient_id===uid&&!m.read_at;
  const active=m.id===selectedTeamMailId?" selected":"";
  const label=incoming?"Von: ":"An: ";
  return '<button type="button" class="team-mail-row'+active+(unread?" unread":"")+'" data-team-mail-id="'+esc(m.id)+'"><span class="team-mail-avatar">'+esc(incoming?teamMailInitials(m.sender_id):"↗")+'</span><span class="team-mail-row-content"><span class="team-mail-row-top"><strong>'+esc(name)+'</strong><time>'+esc(teamMailDate(m.created_at))+'</time></span><small class="team-mail-address">'+label+esc(email||"Keine E-Mail hinterlegt")+'</small><b class="team-mail-row-subject">'+(unread?'<i></i>':"")+esc(m.subject)+'</b><span class="team-mail-row-preview">'+esc(String(m.body||"").replace(/\s+/g," ").slice(0,115))+'</span></span></button>';
 }).join(""):'<div class="team-mail-empty-list"><span>✉</span><strong>'+(teamMailSearchTerm?"Keine passenden E-Mails gefunden":"Hier ist es noch ruhig")+'</strong><small>'+(teamMailSearchTerm?"Passe deinen Suchbegriff an.":"In diesem Ordner liegen aktuell keine E-Mails.")+'</small></div>';
 list.querySelectorAll("[data-team-mail-id]").forEach(button=>button.addEventListener("click",()=>openTeamMailMessage(button.dataset.teamMailId)));
 const selected=teamMailRows.find(m=>m.id===selectedTeamMailId&&rows.some(r=>r.id===m.id));
 if(!selected){
  selectedTeamMailId=null;
  detail.innerHTML='<div class="team-mail-empty-state"><span>✉</span><strong>Keine E-Mail ausgewählt</strong><small>Wähle links eine Nachricht aus, um sie zu lesen.</small></div>';
  return;
 }
 const senderName=teamMailProfileName(selected.sender_id),senderEmail=teamMailProfileEmail(selected.sender_id);
 const recipientName=selected.recipient_id?teamMailProfileName(selected.recipient_id):"Alle Teammitglieder";
 const recipientEmail=selected.recipient_id?teamMailProfileEmail(selected.recipient_id):"Team-Verteiler";
 const canReply=selected.sender_id!==uid||!!selected.recipient_id;
 detail.innerHTML='<div class="team-mail-reader-toolbar"><span>MESSAGE / '+esc(teamMailDate(selected.created_at))+'</span><button type="button" id="teamMailReply" '+(canReply?"":"disabled")+' title="Antworten">↶ ANTWORTEN</button></div><div class="team-mail-reader-content"><div class="team-mail-subject">'+esc(selected.subject)+'</div><div class="team-mail-sender"><span class="team-mail-avatar large">'+esc(teamMailInitials(selected.sender_id))+'</span><div class="team-mail-sender-info"><strong>'+esc(senderName)+'</strong><a>'+esc(senderEmail||"Keine E-Mail-Adresse hinterlegt")+'</a></div><time>'+esc(teamMailDate(selected.created_at))+'</time></div><div class="team-mail-address-lines"><div><b>VON</b><span>'+esc(senderName)+' &lt;'+esc(senderEmail||"keine E-Mail-Adresse hinterlegt")+'&gt;</span></div><div><b>AN</b><span>'+esc(recipientName)+(selected.recipient_id?" &lt;"+esc(recipientEmail||"keine E-Mail-Adresse hinterlegt")+">":" · "+esc(recipientEmail))+'</span></div></div><div class="team-mail-body">'+esc(selected.body)+'</div></div>';
 $("teamMailReply")?.addEventListener("click",()=>startTeamMailReply(selected));
}
function openTeamMailComposer(recipientId=null,subject=""){
 const modal=$("teamMailComposeModal");if(!modal)return;
 $("teamMailForm").reset();
 $("teamMailFrom").value=currentProfile?.email||supabaseSession?.user?.email||"E-Mail-Adresse nicht hinterlegt";
 $("teamMailRecipient").value=recipientId||"all";
 $("teamMailSubject").value=subject;
 modal.hidden=false;
 $("teamMailSubject").focus();
}
function closeTeamMailComposer(){
 const modal=$("teamMailComposeModal");if(modal)modal.hidden=true;
}
function startTeamMailReply(message){
 const uid=supabaseSession?.user?.id;
 const target=message.sender_id===uid?message.recipient_id:message.sender_id;
 if(!target){teamMailStatus("Auf eine Team-Rundmail kann nicht direkt geantwortet werden. Bitte Empfänger auswählen.");return;}
 const prefix=/^re:\s*/i.test(message.subject)?"":"Re: ";
 openTeamMailComposer(target,prefix+message.subject);
 $("teamMailBody").value="\n\n--- Ursprüngliche Nachricht ---\n"+message.body;
 $("teamMailBody").focus();
}
async function loadTeamMail(silent=false){
 if(teamMailLoading||!supabaseSession?.access_token)return;
 teamMailLoading=true;
 try{
  const token=supabaseSession.access_token,uid=supabaseSession.user.id;
  const [profiles,messages]=await Promise.all([
   supabaseRequest("/rest/v1/profiles?select=id,email,display_name,role&order=display_name.asc",{headers:{Authorization:"Bearer "+token}}),
   supabaseRequest("/rest/v1/team_messages?select=id,sender_id,recipient_id,subject,body,created_at,read_at&or=(sender_id.eq."+encodeURIComponent(uid)+",recipient_id.eq."+encodeURIComponent(uid)+",recipient_id.is.null)&order=created_at.desc&limit=100",{headers:{Authorization:"Bearer "+token}})
  ]);
  teamMailProfiles=Array.isArray(profiles)?profiles:[];
  teamMailRows=Array.isArray(messages)?messages:[];
  if(!teamMailRows.some(m=>m.id===selectedTeamMailId))selectedTeamMailId=null;
  renderTeamMail();
  if(!silent)teamMailStatus("POSTFACH SYNCHRONISIERT · "+teamMailRows.length+" E-MAILS");
  if(!teamMailPollTimer)teamMailPollTimer=setInterval(()=>{if(document.getElementById("teammail")?.classList.contains("active"))loadTeamMail(true);},15000);
 }catch(error){
  if(!silent)teamMailStatus("POSTFACH NICHT VERFÜGBAR · "+error.message+" · Bitte team-mail-migration.sql in Supabase ausführen.",true);
  $("teamMailList").innerHTML='<div class="team-mail-empty-list"><strong>Postfach konnte nicht geladen werden</strong><small>'+esc(error.message)+'</small></div>';
 }finally{teamMailLoading=false;}
}
async function openTeamMailMessage(id){
 const message=teamMailRows.find(m=>m.id===id);if(!message)return;
 selectedTeamMailId=id;renderTeamMail();
 const uid=supabaseSession?.user?.id;
 if(message.recipient_id===uid&&!message.read_at){
  try{
   await supabaseRequest("/rest/v1/rpc/mark_team_message_read",{method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token},body:JSON.stringify({p_message_id:id})});
   message.read_at=new Date().toISOString();
   renderTeamMail();
  }catch(error){teamMailStatus("E-MAIL GEÖFFNET · LESSTATUS KONNTE NICHT GESPEICHERT WERDEN",true);}
 }
}
$("teamMailForm")?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!supabaseSession?.access_token){teamMailStatus("BITTE ERNEUT ANMELDEN",true);return;}
 const subject=$("teamMailSubject").value.trim(),body=$("teamMailBody").value.trim(),choice=$("teamMailRecipient").value;
 if(!subject||!body){teamMailStatus("BETREFF UND NACHRICHT SIND ERFORDERLICH",true);return;}
 const button=$("teamMailSend");button.disabled=true;teamMailStatus("E-MAIL WIRD GESENDET …");
 try{
  await supabaseRequest("/rest/v1/team_messages",{method:"POST",headers:{Authorization:"Bearer "+supabaseSession.access_token,Prefer:"return=minimal"},body:JSON.stringify({sender_id:supabaseSession.user.id,recipient_id:choice==="all"?null:choice,subject,body})});
  closeTeamMailComposer();teamMailStatus("E-MAIL ERFOLGREICH GESENDET");
  await loadTeamMail(true);
 }catch(error){teamMailStatus("SENDEN FEHLGESCHLAGEN · "+error.message,true);}
 finally{button.disabled=false;}
});
$("teamMailInboxButton")?.addEventListener("click",()=>{teamMailFolder="inbox";selectedTeamMailId=null;renderTeamMail();});
$("teamMailSentButton")?.addEventListener("click",()=>{teamMailFolder="sent";selectedTeamMailId=null;renderTeamMail();});
$("teamMailAllButton")?.addEventListener("click",()=>{teamMailFolder="all";selectedTeamMailId=null;renderTeamMail();});
$("teamMailSearch")?.addEventListener("input",event=>{teamMailSearchTerm=event.target.value;renderTeamMail();});
$("teamMailComposeOpen")?.addEventListener("click",()=>openTeamMailComposer());
$("teamMailComposeClose")?.addEventListener("click",closeTeamMailComposer);
$("teamMailComposeCancel")?.addEventListener("click",closeTeamMailComposer);
$("teamMailComposeModal")?.addEventListener("click",event=>{if(event.target.id==="teamMailComposeModal")closeTeamMailComposer();});
$("teamMailRefresh")?.addEventListener("click",()=>loadTeamMail());
function analyticsMetric(label,value){return '<div class="analytics-metric"><small>'+esc(label)+'</small><strong>'+esc(value===undefined||value===null?"—":String(value))+'</strong></div>';}
function analyticsRows(rows,formatter){
 return rows.length?rows.map((row,i)=>'<div class="item"><strong>'+esc(formatter(row,i).title)+'</strong><small>'+esc(formatter(row,i).meta||"")+'</small></div>').join(""):'<div class="empty">Noch keine Daten verfügbar.</div>';
}
function renderAnalyticsExternalLinks(){
 const links=[
  ["laut.fm","https://laut.fm/recklessrecords","Offizieller Sender · Offenbach am Main","LIVE / STATION"],
  ["RadioReg","https://radioreg.net/","Öffentlicher Sender-Eintrag · API verfügbar","STREAM / HISTORY"],
  ["MeinRadioPlayer","https://meinradioplayer.de/recklessrecords","Aktueller Titel und zuletzt gespielte Songs","PLAYER / HISTORY"],
  ["Online Radio Box","https://onlineradiobox.com/de/recklessrecords/playlist/","Playlist-Historie der letzten sieben Tage","PLAYLIST / EXTERN"],
  ["radio.de","https://www.radio.de/s/lautfm-recklessrecords","Zusätzlicher Sender-Eintrag","DIRECTORY"],
  ["RecklessRecords Website","https://recklessrecords.de/","Eigene Website · Events, News und Community","OWN WEBSITE"],
  ["TuneIn","https://tunein.com/radio/Recklessrecords-s317898/","Zusätzlicher internationaler Sender-Eintrag","DIRECTORY"],
  ["SoundNode","https://soundnode.de/sender/recklessrecords/","Senderprofil · Hessen, Deutschland","DIRECTORY"]
 ];
 $("recklessExternalSources").innerHTML=links.map(([name,url,desc,tag])=>'<a class="external-source" href="'+url+'" target="_blank" rel="noopener noreferrer"><span><b>'+esc(name)+'</b><small>'+esc(desc)+'</small></span><em>'+esc(tag)+' ↗</em></a>').join("");
}
function renderRadioStats(){
 const played=rrHistory.length,today=todayISO(),todayShows=shows.filter(s=>s.date===today),byType={};
 for(const s of shows)byType[s.type]=(byType[s.type]||0)+1;
 const kpis=[["STUDIO PLAY EVENTS",played],["MUSIKTITEL",rrTracks.length],["SHOWS HEUTE",todayShows.length],["WERBEKAMPAGNEN",rrAds.length]];
 $("radioKpis").innerHTML=kpis.map(([k,v])=>'<div class="admin-stat"><small>'+k+'</small><b>'+v+'</b></div>').join("");
 $("radioHistory").innerHTML=rrHistory.slice(0,30).map(h=>'<div class="item"><strong>'+esc(h.title)+' — '+esc(h.artist)+'</strong><small>'+esc(new Date(h.playedAt).toLocaleString("de-DE"))+' · '+esc(h.source||"Playout")+'</small></div>').join("")||'<div class="empty">Noch keine Studio-Wiedergaben protokolliert.</div>';
 $("radioShowStats").innerHTML=Object.entries(byType).map(([k,v])=>'<div class="statline"><span>'+esc(k)+'</span><b>'+v+'</b></div>').join("")||'<div class="empty">Keine Programmblöcke vorhanden.</div>';
 renderAnalyticsExternalLinks();
}
function analyticsMetricList(elId,items){
 const el=$(elId);if(el)el.innerHTML=items.map(([label,value])=>analyticsMetric(label,value)).join("");
}
function renderLogBars(elId,log,label){
 const el=$(elId);if(!el)return;
 const rows=Object.entries(log||{}).sort((a,b)=>a[0].localeCompare(b[0])).slice(-15);
 if(!rows.length){el.innerHTML='<div class="empty">Keine Verlaufsdaten von dieser Quelle geliefert.</div>';return;}
 const max=Math.max(1,...rows.map(x=>Number(x[1])||0));
 el.innerHTML=rows.map(([date,value])=>'<div class="analytics-log-row"><span>'+esc(date)+'</span><div class="analytics-log-track"><i style="width:'+Math.max(0,Math.min(100,(Number(value)||0)/max*100))+'%"></i></div><b>'+esc(value)+'</b></div>').join("");
}
async function loadLautAdminAnalytics(){
 const status=$("lautAdminAnalyticsStatus");if(status)status.textContent="PRÜFE GESPEICHERTEN RADIOADMIN-TOKEN …";
 try{
  if(!window.studioInfo?.laut){throw new Error("Radioadmin-Funktion ist nur in der Windows-Desktop-App verfügbar.");}
  const token=await laut.tokenStatus();if(!token.configured){throw new Error("Kein Radioadmin-Token gespeichert. Bitte im laut.fm Radioadmin-Bereich verbinden.");}
  const stations=await laut.stations(),list=Array.isArray(stations)?stations:(stations?.stations||[]);
  const station=list.find(x=>String(x.name||"").toLowerCase()==="recklessrecords");
  if(!station?.id)throw new Error("RecklessRecords wurde im Radioadmin-Konto nicht gefunden.");
  const [stats,tracks]=await Promise.all([laut.listenerStats(Number(station.id)),laut.trackStats({stationId:Number(station.id)})]);
  analyticsMetricList("lautAdminMetrics",[
   ["AKTUELLE HÖRER",stats.listeners_now],["RADIOADMIN POSITION",stats.position_now],
   ["SWITCH-ONS (LETZTER TAG)",Object.values(stats.switchons_log||{}).slice(-1)[0]??"—"],
   ["TLH (LETZTER TAG)",Object.values(stats.tlh_log||{}).slice(-1)[0]??"—"]
  ]);
  renderLogBars("lautAdminHistory",stats.switchons_log,"Switch-ons");
  renderLogBars("lautAdminTLH",stats.tlh_log,"Total Listening Hours");
  const rows=Array.isArray(tracks)?tracks:[];
  $("lautTrackAnalytics").innerHTML=rows.slice(0,25).map(t=>'<div class="item"><strong>'+esc((t.artist?.name||t.artist_name||"Unbekannter Interpret")+" — "+(t.title||"Unbekannter Titel"))+'</strong><small>'+esc(t.started_at||"")+" · "+esc(t.listeners??"—")+" Hörer · "+(t.live?"LIVE":"AUTO-DJ")+'</small></div>').join("")||'<div class="empty">Keine Track-Statistik für heute verfügbar.</div>';
  if(status)status.textContent="RADIOADMIN VERBUNDEN · "+(station.name||"RECKLESSRECORDS")+" · DATEN AKTUALISIERT";
 }catch(error){
  if(status)status.textContent="RADIOADMIN NICHT VERFÜGBAR · "+error.message;
  $("lautAdminMetrics").innerHTML=analyticsMetric("STATUS","Token / Station prüfen");
  $("lautAdminHistory").innerHTML='<div class="empty">Hörerhistorie ist erst nach Radioadmin-Anmeldung verfügbar.</div>';
  $("lautAdminTLH").innerHTML='<div class="empty">Hörstundenverlauf ist erst nach Radioadmin-Anmeldung verfügbar.</div>';
  $("lautTrackAnalytics").innerHTML='<div class="empty">Trackstatistik ist erst nach Radioadmin-Anmeldung verfügbar.</div>';
 }
}
async function loadLautPublicAnalytics(){
 const status=$("lautPublicAnalyticsStatus");
 try{
  const [info,current,listeners,last]=await Promise.all([
   lautGet("/station/"+STATION),lautGet("/station/"+STATION+"/current_song"),
   lautGet("/station/"+STATION+"/listeners"),lautGet("/station/"+STATION+"/last_songs")
  ]);
  const cur=Array.isArray(current)?current[0]:current;
  const count=typeof listeners==="number"?listeners:valueOf(listeners,["listeners","count","current_listeners"],"—");
  analyticsMetricList("lautPublicMetrics",[["LIVE-HÖRER",count],["AKTUELLER TITEL",trackName(cur)],["INTERPRET",trackArtist(cur)],["STATION",valueOf(info,["name","display_name"],STATION)]]);
  const rows=asList(last).slice(0,12);
  $("lautPublicHistory").innerHTML=rows.map(t=>'<div class="item"><strong>'+esc(trackName(t))+' — '+esc(trackArtist(t))+'</strong><small>'+esc(valueOf(t,["started_at","time","played_at"],""))+'</small></div>').join("")||'<div class="empty">Keine Titelhistorie geliefert.</div>';
  if(status)status.textContent="ÖFFENTLICHE LAUT.FM API · LIVE-DATEN";
 }catch(error){if(status)status.textContent="ÖFFENTLICHE API NICHT ERREICHBAR · "+error.message;$("lautPublicMetrics").innerHTML=analyticsMetric("STATUS","Nicht erreichbar");}
}
async function loadRadioRegAnalytics(){
 const status=$("radioRegStatus");
 try{
  const response=await fetch("https://api.radioreg.net/stream",{headers:{Accept:"application/json"}});
  if(!response.ok)throw new Error("RadioReg API "+response.status);
  const streams=await response.json();
  const matches=(Array.isArray(streams)?streams:[]).filter(s=>String(s.name||"").toLowerCase().replace(/[^a-z0-9]/g,"")==="recklessrecords"||String(s.organization?.name||"").toLowerCase().replace(/[^a-z0-9]/g,"")==="recklessrecords");
  const stream=matches.find(s=>String(s.name||"").toLowerCase().replace(/[^a-z0-9]/g,"")==="recklessrecords")||matches[0];
  if(!stream?.id)throw new Error("Kein aktiver RecklessRecords-Stream im RadioReg-Verzeichnis gefunden.");
  const [history,votes]=await Promise.all([
   fetch("https://api.radioreg.net/stream/"+encodeURIComponent(stream.id)+"/history").then(r=>{if(!r.ok)throw new Error("Song-Historie "+r.status);return r.json();}),
   fetch("https://api.radioreg.net/stream/"+encodeURIComponent(stream.id)+"/votes").then(r=>{if(!r.ok)throw new Error("Votes "+r.status);return r.json();})
  ]);
  const song=stream.song||history.current||{};
  analyticsMetricList("radioRegMetrics",[
   ["STREAM-ID",stream.id],["AKTUELLER TITEL",song.title||"—"],["INTERPRET",song.artist||"—"],
   ["VOTES SCORE",votes.score??"—"],["UPVOTES",votes.upvotes??"—"],["DOWNVOTES",votes.downvotes??"—"]
  ]);
  const songs=history.history||[];
  $("radioRegHistory").innerHTML=songs.map(t=>'<div class="item"><strong>'+esc(t.title||"Unbekannter Titel")+' — '+esc(t.artist||"Unbekannter Interpret")+'</strong><small>'+esc(t.playedAt||"")+'</small></div>').join("")||'<div class="empty">RadioReg hat noch keine Songhistorie geliefert.</div>';
  $("radioRegVotes").innerHTML='<div class="statline"><span>Positive Votes</span><b>'+esc(votes.upvotes??"—")+'</b></div><div class="statline"><span>Negative Votes</span><b>'+esc(votes.downvotes??"—")+'</b></div><div class="statline"><span>Score</span><b>'+esc(votes.score??"—")+'</b></div>';
  if(status)status.textContent="RADIOREG API · "+(stream.organization?.name||stream.name)+" · "+(stream.tags||[]).join(" / ");
 }catch(error){if(status)status.textContent="RADIOREG NICHT VERFÜGBAR · "+error.message;$("radioRegMetrics").innerHTML=analyticsMetric("STATUS","Kein aktiver API-Eintrag");$("radioRegHistory").innerHTML='<div class="empty">Kein Stream oder keine Songhistorie gefunden.</div>';$("radioRegVotes").innerHTML='<div class="empty">Keine Vote-Daten verfügbar.</div>';}
}
async function loadRadioAnalytics(){
 renderRadioStats();
 $("analyticsUpdated").textContent="ANALYTICS · QUELLEN WERDEN AKTUALISIERT …";
 await Promise.all([loadLautAdminAnalytics(),loadLautPublicAnalytics(),loadRadioRegAnalytics()]);
 $("analyticsUpdated").textContent="LETZTE AKTUALISIERUNG · "+new Date().toLocaleString("de-DE");
}
$("analyticsRefresh")?.addEventListener("click",loadRadioAnalytics);

render();
refreshStation();
renderProduction();
renderPromos();
renderMusic();
rrMigrateLegacyAudio().catch(e=>console.warn("Audio-Migration:",e));
if(supabaseSession?.access_token)loadCloudTracks();
// Automatische Blockreihung: behält die Reihenfolge der Einträge und setzt sie lückenlos ab 18:00.

$("exportPlan")?.addEventListener("click",()=>{const blob=new Blob([JSON.stringify({name:"Reckless Records Mix-Kat",exported:new Date().toISOString(),date:selectedDate,blocks:blocksForDay()},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="reckless-sendeplan.json";a.click();URL.revokeObjectURL(a.href);});
const splash=$("splash");window.addEventListener("load",()=>setTimeout(()=>splash?.classList.add("splash-hidden"),2300));
function updateMessage(msg){const el=$("updateStatus");if(el)el.textContent=msg;const login=$("loginUpdateStatus");if(login)login.textContent=msg;}
function updateProgress(percent){const bar=$("loginUpdateProgress");if(bar)bar.style.width=Math.max(0,Math.min(100,Number(percent)||0))+"%";}
if(window.studioInfo?.onUpdaterEvent){
 window.studioInfo.onUpdaterEvent(data=>{
  const labels={checking:"RELEASE-KANAL WIRD GEPRÜFT …",available:"VERSION "+(data.version||"")+" GEFUNDEN · DOWNLOAD WIRD VORBEREITET", "not-available":"DEIN STUDIO IST AUF DEM NEUESTEN STAND",downloaded:"VERSION "+(data.version||"")+" BEREIT · NEUSTART FOLGT …",cancelled:"UPDATE WURDE ABGEBROCHEN",error:"UPDATE NICHT VERFÜGBAR: "+(data.message||"Unbekannter Fehler"),progress:"UPDATE WIRD GELADEN · "+(data.percent||0)+"%"};
  updateMessage(labels[data.event]||"UPDATER BEREIT");
  if(data.event==="progress")updateProgress(data.percent);
  if(data.event==="downloaded"){updateProgress(100);setTimeout(()=>window.studioInfo.installUpdate(),900);}
 });
}
async function checkStudioUpdates(){updateMessage("SUCHE NACH UPDATES …");updateProgress(0);try{const result=await window.studioInfo?.checkForUpdates?.();if(result&&!result.ok)updateMessage(result.message); }catch(error){updateMessage("UPDATE-FEHLER: "+(error.message||"Unbekannt"));}}
$("updateCheck")?.addEventListener("click",checkStudioUpdates);
$("loginUpdateCheck")?.addEventListener("click",checkStudioUpdates);
window.studioInfo?.getVersion?.().then(version=>{const el=$("appVersion");if(el)el.textContent="v"+version;}).catch(()=>{});



// ---- Workspace backup / restore (never includes authentication secrets) ----
const BACKUP_KEYS=["rr_shows","rr_articles","rr_templates","rr_checklist","rr_tasks","rr_run_notes","rr_promos","rr_jingles","rr_briefings","rr_media","rr_settings","rr_station_settings"];
const BACKUP_VERSION=1;
function backupStatus(message,bad=false){const el=$("backupStatus");if(el){el.textContent=message;el.style.color=bad?"#ff7777":"";}}
$("backupExport")?.addEventListener("click",()=>{
 try{
  const data={product:"Reckless Records Studio",format:"rr-workspace-backup",version:BACKUP_VERSION,createdAt:new Date().toISOString(),data:{}};
  for(const key of BACKUP_KEYS){const raw=localStorage.getItem(key);if(raw!==null)data.data[key]=JSON.parse(raw);}
  const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="Reckless-Records-Workspace-Backup-"+todayISO()+".json";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  backupStatus("BACKUP ERSTELLT · "+Object.keys(data.data).length+" DATENBEREICHE");
 }catch(err){backupStatus("BACKUP FEHLGESCHLAGEN · "+err.message,true);}
});
$("backupImport")?.addEventListener("click",()=>{$("backupFile")?.click();});
$("backupFile")?.addEventListener("change",async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  if(file.size>10*1024*1024)throw new Error("Datei ist größer als 10 MB.");
  const backup=JSON.parse(await file.text());
  if(backup?.format!=="rr-workspace-backup"||backup?.version!==BACKUP_VERSION||!backup.data||typeof backup.data!=="object")throw new Error("Keine unterstützte Reckless-Workspace-Backup-Datei.");
  const entries=Object.entries(backup.data).filter(([key])=>BACKUP_KEYS.includes(key));
  if(!entries.length)throw new Error("Das Backup enthält keine unterstützten Datenbereiche.");
  if(!confirm("Das Backup enthält "+entries.length+" Datenbereiche. Vorhandene lokale Daten in diesen Bereichen werden ersetzt. Fortfahren?"))return;
  for(const [key,value] of entries)localStorage.setItem(key,JSON.stringify(value));
  backupStatus("WIEDERHERGESTELLT · "+entries.length+" DATENBEREICHE · APP BITTE NEU LADEN");
  setTimeout(()=>location.reload(),900);
 }catch(err){backupStatus("IMPORT FEHLGESCHLAGEN · "+err.message,true);}
 finally{e.target.value="";}
});
