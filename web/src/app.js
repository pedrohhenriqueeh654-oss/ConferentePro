import {CATEGORIES,PRIORITIES,STATUSES,RESPONSIBILITIES,localDate,offsetDate,shiftMonth,cdPeriod,isOpen,isLate,emptyState,normalizeState,mergeState,saveTask,sortedTasks,isMonth} from "./model.js?v=__VERSION__";
const KEY="conferente-pro.web.v1";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const date=s=>new Intl.DateTimeFormat("pt-BR").format(new Date(s+"T12:00:00"));
const dateTime=s=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(new Date(s));
const monthName=s=>new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"}).format(new Date(s+"-01T12:00:00"));
const dialog=$("task-dialog"),form=$("task-form"),page=$("page");
let state=emptyState(),storageOK=true,currentPage="home",selectedMonth=shiftMonth(localDate().slice(0,7),-1),search="",statusFilter="OPEN",categoryFilter="",installPrompt=null,registration=null,toastTimer,updatePending=false,cdDirty=false;
function toast(message){$("toast").textContent=message;$("toast").classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("visible"),3500);}
function theme(){const value=state.theme==="auto"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):state.theme;document.documentElement.dataset.theme=value;}
theme();matchMedia("(prefers-color-scheme: dark)").addEventListener("change",theme);
function options(map,value){return Object.entries(map).map(([k,v])=>'<option value="'+esc(k)+'"'+(value===k?" selected":"")+'>'+esc(v)+'</option>').join("");}
function badge(text,kind=""){return '<span class="badge '+kind+'">'+esc(text)+'</span>';}
function header(title,subtitle,action=""){return '<div class="heading"><div><h1>'+esc(title)+'</h1><p>'+esc(subtitle)+'</p></div>'+action+'</div>';}
const createButton='<button class="primary" data-action="new">＋ Nova demanda</button>';
function empty(title,body){return '<div class="empty"><div class="empty-icon" aria-hidden="true">☷</div><strong>'+esc(title)+'</strong><p class="small">'+esc(body)+'</p></div>';}
function taskCard(t){
  const late=isLate(t), done=t.status==="CONCLUIDA", statusKind=done?"success-badge":late?"danger-badge":"";
  const prioKind=["ALTA","URGENTE"].includes(t.prioridade)?"warning-badge":"";
  return '<article class="task '+(late?"late":"")+'"><button class="task-main" data-action="edit" data-id="'+esc(t.id)+'"><span class="task-heading">'+esc(t.titulo)+'</span><span class="task-meta">'+badge(STATUSES[t.status],statusKind)+badge(PRIORITIES[t.prioridade],prioKind)+'<span>'+esc(CATEGORIES[t.categoria])+'</span></span><span class="task-due">'+(late?"Atrasada · ":"Prazo · ")+date(t.prazo)+'</span></button>'+(t.status!=="CANCELADA"?'<button class="task-check" data-action="toggle-task" data-id="'+esc(t.id)+'" aria-label="'+(done?"Reabrir demanda":"Concluir demanda")+'" title="'+(done?"Reabrir":"Concluir")+'">'+(done?"↺":"✓")+'</button>':"")+'</article>';
}
function cards(tasks){return tasks.length?'<div class="task-list">'+sortedTasks(tasks).map(taskCard).join("")+'</div>':empty("Nenhuma demanda","As demandas aparecerão aqui conforme forem registradas.");}
function cdInfo(month){const p=cdPeriod(month),r=state.cd[month]||{},closed=Boolean(r.closedAt);let label=closed?"Encerrado":p.state==="late"?"Prazo encerrado":p.state==="open"?"Em período de envio":"Envio futuro";return {...p,...r,closed,label,kind:closed?"success-badge":p.state==="late"?"danger-badge":p.state==="open"?"warning-badge":""};}
function cdCard(month){const p=cdInfo(month);return '<section class="panel"><div class="cd-head"><h2>Vencidos do CD</h2>'+badge(p.label,p.kind)+'</div><p class="muted small">Competência: '+esc(monthName(month))+'</p><div class="cd-range">'+date(p.start)+' – '+date(p.end)+'</div><p class="small muted">Envie os produtos vencidos dentro deste período.</p><div class="actions cd-actions"><button class="secondary" data-action="open-cd" data-month="'+month+'">Acompanhar período</button></div></section>';}
function stat(label,value,filter,kind=""){return '<button class="stat '+kind+'" data-action="filter-stat" data-filter="'+filter+'"><span class="stat-label">'+label+'</span><span class="stat-value">'+value+'</span></button>';}
function dashboard(){
  const today=localDate(),open=state.tasks.filter(isOpen),late=open.filter(t=>isLate(t,today)),waiting=open.filter(t=>t.status.startsWith("AGUARDANDO")),done=state.tasks.filter(t=>t.status==="CONCLUIDA");
  return header("Visão geral",new Intl.DateTimeFormat("pt-BR",{weekday:"long",day:"numeric",month:"long"}).format(new Date()),createButton)
   +'<div class="stats">'+stat("Pendências",open.length,"OPEN")+stat("Atrasadas",late.length,"LATE","overdue")+stat("Aguardando retorno",waiting.length,"WAIT")+stat("Concluídas",done.length,"CONCLUIDA","complete")+'</div>'
   +(late.length?'<div class="notice error"><div><h3>Atenção aos prazos</h3><p>'+late.length+' demanda(s) com prazo vencido.</p></div><button class="secondary" data-action="filter-stat" data-filter="LATE">Ver atrasadas</button></div>':"")
   +'<div class="dashboard-columns"><section class="panel"><div class="panel-title"><h2>Próximas demandas</h2><button class="text-button" data-action="filter-stat" data-filter="OPEN">Ver todas</button></div>'+cards(open.slice().sort((a,b)=>a.prazo.localeCompare(b.prazo)).slice(0,6))+'</section>'+cdCard(shiftMonth(today.slice(0,7),-1))+'</div>';
}
function filteredTasks(){const q=search.trim().toLocaleLowerCase("pt-BR");return state.tasks.filter(t=>{if(categoryFilter&&t.categoria!==categoryFilter)return false;if(statusFilter==="OPEN"&&!isOpen(t)||statusFilter==="LATE"&&!isLate(t)||statusFilter==="WAIT"&&(!isOpen(t)||!t.status.startsWith("AGUARDANDO"))||!["ALL","OPEN","LATE","WAIT"].includes(statusFilter)&&statusFilter!==t.status)return false;return !q||[t.titulo,t.descricao,t.observacoes,t.setorRelacionado,t.responsavelExterno,CATEGORIES[t.categoria]].join(" ").toLocaleLowerCase("pt-BR").includes(q);});}
function drawTaskResults(){const tasks=filteredTasks();$("task-results").innerHTML='<div class="panel-title"><p class="small muted">'+tasks.length+' demanda(s)</p></div>'+cards(tasks);}
function tasksPage(){return header("Demandas","Acompanhe pendências, responsáveis e prazos.",createButton)+'<section class="panel"><div class="filters"><input id="search" type="search" aria-label="Buscar demanda" placeholder="Buscar demanda..." value="'+esc(search)+'"><select id="status-filter" aria-label="Filtrar por status">'+options({ALL:"Todos os status",OPEN:"Pendências",LATE:"Atrasadas",WAIT:"Aguardando retorno",...STATUSES},statusFilter)+'</select><select id="category-filter" aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>'+options(CATEGORIES,categoryFilter)+'</select></div><div id="task-results"></div></section>';}
function cdPage(){
  const p=cdInfo(selectedMonth), current=shiftMonth(localDate().slice(0,7),-1);
  const months=[...new Set([current,...Object.keys(state.cd)])].filter(m=>m!==selectedMonth).sort().reverse();
  return header("Vencidos do CD","Controle mensal dos produtos enviados ao Centro de Distribuição.")
  +'<section class="panel"><div class="month-controls"><button class="secondary" data-action="prev-month" aria-label="Mês anterior">‹</button><input id="month-select" type="month" aria-label="Competência" value="'+selectedMonth+'"><button class="secondary" data-action="next-month" aria-label="Próximo mês">›</button><button class="text-button" data-action="current-month">Mês atual</button></div><div class="cd-head"><h2>'+esc(monthName(selectedMonth))+'</h2>'+badge(p.label,p.kind)+'</div><p class="muted small">Prazo para envio</p><div class="cd-range">'+date(p.start)+' – '+date(p.end)+'</div><p class="small muted">Os produtos vencidos nesta competência devem ser enviados entre os dias 1º e 15 do mês seguinte.</p>'+(p.closed?'<p class="small muted">Encerrado em '+dateTime(p.closedAt)+'</p>':"")+'<form id="cd-form" class="cd-form"><label>Observações<textarea name="notes" rows="4" maxlength="3000" placeholder="Protocolos, comprovantes, divergências...">'+esc(p.notes||"")+'</textarea></label><div class="actions"><button class="secondary" type="submit">Salvar observações</button><button class="primary" type="button" data-action="toggle-cd">'+(p.closed?"Reabrir período":"Encerrar período")+'</button></div></form></section>'
  +'<section class="panel"><div class="panel-title"><h2>Outras competências</h2></div>'+(months.length?months.map(m=>{const r=cdInfo(m);return '<div class="period-row"><div><strong>'+esc(monthName(m))+'</strong><p>'+date(r.start)+' a '+date(r.end)+'</p></div><div class="actions">'+badge(r.label,r.kind)+'<button class="secondary" data-action="open-cd" data-month="'+m+'">Abrir</button></div></div>';}).join(""):empty("Sem períodos salvos","Selecione um mês para consultar ou registrar observações."))+'</section>';
}
function settingsPage(){return header("Ajustes","Personalize o aplicativo e proteja seus registros.")+'<section class="panel"><div class="panel-title"><h2>Aplicativo</h2></div><div class="settings-row"><div><strong>Tema</strong><p>Escolha a aparência.</p></div><select id="theme-select" aria-label="Tema" class="theme-select">'+options({auto:"Sistema",light:"Claro",dark:"Escuro"},state.theme)+'</select></div><div class="settings-row"><div><strong>Instalar Conferente Pro</strong><p>Adicione o aplicativo à tela inicial para acesso rápido.</p></div><button class="secondary" data-action="install">Instalar</button></div><div class="settings-row"><div><strong>Alertas de prazo</strong><p>Alertas ao abrir o app. Não há notificações agendadas com o app fechado.</p></div><button class="secondary" data-action="notifications">'+(state.notifications?"Desativar":"Ativar")+'</button></div></section><section class="panel"><div class="panel-title"><h2>Backup e privacidade</h2></div><p class="small muted">Os registros são compartilhados na filial. É preciso internet para salvar. A versão Android nativa permanece separada.</p><div class="settings-row"><div><strong>Exportar backup</strong><p>Salve uma cópia dos registros em JSON.</p></div><button class="secondary" data-action="export">Exportar</button></div><div class="settings-row"><div><strong>Importar backup</strong><p>Mescla registros, mantendo a alteração mais recente.</p></div><button class="secondary" data-action="import">Importar</button></div></section><p class="small muted">Versão web • '+esc("__VERSION__")+'</p>';}
function render(){if(!branch)return;cdDirty=false;for(const b of document.querySelectorAll("[data-page]")){const active=b.dataset.page===currentPage;b.classList.toggle("active",active);if(active)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");}page.innerHTML=({home:dashboard,tasks:tasksPage,cd:cdPage,settings:settingsPage}[currentPage]||dashboard)();if(currentPage==="tasks"){drawTaskResults();$("search").addEventListener("input",e=>{search=e.target.value;drawTaskResults();});$("status-filter").addEventListener("change",e=>{statusFilter=e.target.value;drawTaskResults();});$("category-filter").addEventListener("change",e=>{categoryFilter=e.target.value;drawTaskResults();});}if(currentPage==="cd"){$("cd-form")?.elements.notes.addEventListener("input",()=>{cdDirty=true;});$("month-select")?.addEventListener("change",e=>{if(isMonth(e.target.value)){selectedMonth=e.target.value;render();}});$("cd-form")?.addEventListener("submit",e=>{e.preventDefault();saveCd(false);});}if(currentPage==="settings")$("theme-select")?.addEventListener("change",e=>{if(preferences({...state,theme:e.target.value})){theme();toast("Tema atualizado.");}});}
function navigate(to){currentPage=to;render();window.scrollTo(0,0);$("main").focus({preventScroll:true});}
async function saveCd(toggle){const p=cdInfo(selectedMonth);const notes=$("cd-form").elements.notes.value;const now=new Date().toISOString();const closedAt=toggle?(p.closed?null:now):p.closedAt||null;if(toggle&&!p.closed&&!confirm("Encerrar esta competência? Você poderá reabri-la depois."))return;const cd={...state.cd,[selectedMonth]:{notes,closedAt,updatedAt:now}};if(await persist({...state,cd})){render();if(updatePending){location.reload();return;}toast(toggle?(closedAt?"Período encerrado.":"Período reaberto."):"Observações salvas.");}}
function showTask(id){if(!storageOK){toast("Armazenamento indisponível.");return;}const t=state.tasks.find(t=>t.id===id);form.reset();form.elements.id.value=t?.id||"";const template={titulo:"",categoria:"RECEBIMENTO",prioridade:"ALTA",status:"PENDENTE",responsabilidade:"MINHA_RESPONSABILIDADE",prazo:offsetDate(new Date(),1),setorRelacionado:"",responsavelExterno:"",descricao:"",observacoes:""};const v={...template,...t};for(const [name,map] of Object.entries({categoria:CATEGORIES,prioridade:PRIORITIES,status:STATUSES,responsabilidade:RESPONSIBILITIES}))form.elements[name].innerHTML=options(map,v[name]);for(const name of Object.keys(template))form.elements[name].value=v[name]||"";$("dialog-title").textContent=t?"Editar demanda":"Nova demanda";$("delete-task").hidden=!t;$("history-section").hidden=!t;$("history-list").innerHTML=t?.history.map(h=>'<li>'+esc(h.text)+'<small>'+esc(dateTime(h.at))+'</small></li>').join("")||"";dialog.showModal();form.elements.titulo.focus();}
form.addEventListener("submit",async e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(form));try{const id=fields.id,existing=state.tasks.find(t=>t.id===id);if(id&&!existing)throw Error("Esta demanda foi alterada em outra aba.");if(await persist(saveTask(state,fields))){dialog.close();render();toast("Demanda salva.");}}catch(err){toast(err.message||"Confira as informações.");}});
dialog.addEventListener("close",()=>{if(updatePending)location.reload();});
function exportBackup(){const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="conferente-pro-backup-"+localDate()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast("Backup preparado.");}
$("backup-file").addEventListener("change",async e=>{const file=e.target.files[0];e.target.value="";if(!file)return;try{if(file.size>25*1024*1024)throw Error("Arquivo muito grande.");const imported=normalizeState(JSON.parse(await file.text()));if(!confirm("Importar para "+branch+" as "+imported.tasks.length+" demanda(s)? Os registros serão mesclados."))return;if(await persist(mergeState(state,imported))){render();toast("Backup importado.");}}catch(err){toast(err.message||"Backup inválido.");}});
async function install(){if(installPrompt){const prompt=installPrompt;installPrompt=null;$("install-top").hidden=true;await prompt.prompt();return;}toast("No menu do navegador, escolha Instalar app ou Adicionar à tela inicial.");}
async function toggleNotifications(){if(state.notifications){if(preferences({...state,notifications:false}))render();return;}if(!("Notification" in window)){toast("Notificações indisponíveis neste navegador.");return;}const permission=await Notification.requestPermission();if(permission!=="granted"){toast("Permissão não concedida.");return;}if(preferences({...state,notifications:true})){render();notifyOverdue();toast("Alertas ativados.");}}
async function notifyOverdue(){if(!state.notifications||typeof Notification==="undefined"||Notification.permission!=="granted"||state.lastAlert===localDate())return;const count=state.tasks.filter(t=>isLate(t)).length;if(!count)return;try{if(registration)await registration.showNotification("Conferente Pro",{body:"Você possui "+count+" demanda(s) atrasada(s).",icon:"./icon-192.png",tag:"overdue"});else new Notification("Conferente Pro",{body:"Você possui "+count+" demanda(s) atrasada(s)."});preferences({...state,lastAlert:localDate()});}catch{}}
document.addEventListener("click",async e=>{const button=e.target.closest("button");if(!button)return;if(button.dataset.page){navigate(button.dataset.page);return;}const {action,id,filter,month}=button.dataset;switch(action){case "new":showTask();break;case "edit":showTask(id);break;case "close-dialog":dialog.close();break;case "delete-task":{const taskId=form.elements.id.value;if(confirm("Excluir esta demanda e seu histórico?")){if(await persist({...state,tasks:state.tasks.filter(t=>t.id!==taskId)})){dialog.close();render();toast("Demanda excluída.");}}break;}case "toggle-task":{const t=state.tasks.find(t=>t.id===id);if(t&&await persist(saveTask(state,{...t,status:t.status==="CONCLUIDA"?"PENDENTE":"CONCLUIDA"}))){render();toast(t.status==="CONCLUIDA"?"Demanda reaberta.":"Demanda concluída.");}break;}case "filter-stat":statusFilter=filter;search="";categoryFilter="";navigate("tasks");break;case "open-cd":if(isMonth(month)){selectedMonth=month;navigate("cd");}break;case "prev-month":selectedMonth=shiftMonth(selectedMonth,-1);render();break;case "next-month":selectedMonth=shiftMonth(selectedMonth,1);render();break;case "current-month":selectedMonth=shiftMonth(localDate().slice(0,7),-1);render();break;case "toggle-cd":saveCd(true);break;case "export":exportBackup();break;case "import":$("backup-file").click();break;case "install":await install();break;case "notifications":await toggleNotifications();break;case "reload":if(!dialog.open&&!cdDirty||confirm("Atualizar agora? Alterações não salvas serão descartadas."))location.reload();break;}});
$("theme").addEventListener("click",()=>{const next=document.documentElement.dataset.theme==="dark"?"light":"dark";if(preferences({...state,theme:next}))theme();});
$("install-top").addEventListener("click",install);
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("install-top").hidden=false;});window.addEventListener("appinstalled",()=>{$("install-top").hidden=true;installPrompt=null;});
function connection(){$("connection").innerHTML='<span class="dot"></span> '+(navigator.onLine?"Online":"Offline");$("connection").classList.toggle("offline",!navigator.onLine);}
window.addEventListener("online",connection);window.addEventListener("offline",connection);connection();
if("serviceWorker" in navigator){const alreadyControlled=Boolean(navigator.serviceWorker.controller);navigator.serviceWorker.addEventListener("controllerchange",()=>{if(alreadyControlled){if(dialog.open||cdDirty){updatePending=true;$("update-alert").hidden=false;}else location.reload();}});navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(r=>{registration=r;notifyOverdue();}).catch(()=>{});}
navigator.storage?.persist?.().catch(()=>{});
import {accounts} from "./branches.js?v=__VERSION__";
let id="",branch="",version=-1,busy=false,users=[],refreshing=false;
const entry=$("entry"),unit=$("unit"),target=$("target");
const choices=items=>items.map(v=>'<option>'+esc(v)+'</option>').join("");
entry.elements.account.innerHTML='<option value="">Selecione</option>'+choices(accounts);
$("activate").onchange=()=>{
  const on=$("activate").checked;
  $("invitation").hidden=!on;
  entry.elements.code.required=on;
  entry.elements.password.autocomplete=on?"new-password":"current-password";
};
async function api(op,fields={}){
  const response=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({id,branch,op,...fields}),signal:AbortSignal.timeout(18000)});
  const data=await response.json();
  if(!response.ok){
    if(id&&(response.status===401||response.status===403))location.reload();
    throw Error(data.error);
  }
  return data;
}
entry.onsubmit=async e=>{
  e.preventDefault();
  const button=entry.querySelector("button");
  button.disabled=true;
  $("feedback").textContent="Verificando…";
  try{
    const account=entry.elements.account.value,enc=new TextEncoder();
    const key=await crypto.subtle.importKey("raw",enc.encode(entry.elements.password.value),"PBKDF2",false,["deriveBits"]);
    const raw=await crypto.subtle.deriveBits({name:"PBKDF2",salt:enc.encode("conferentepro/v1/"+account),iterations:600000,hash:"SHA-256"},key,256);
    const secret=Array.from(new Uint8Array(raw),x=>x.toString(16).padStart(2,"0")).join("");
    await api("login",{id:account,secret,code:$("activate").checked?entry.elements.code.value.trim():""});
    location.reload();
  }catch(err){$("feedback").textContent=err.message;button.disabled=false}
};
$("leave").onclick=async()=>{
  try{await api("logout");location.reload()}catch{toast("Conecte-se para encerrar a sessão.")}
};
function preferences({theme,notifications,lastAlert}){
  const prefs={theme,notifications,lastAlert};
  Object.assign(state,prefs);
  try{localStorage.setItem(KEY+":"+id+":"+branch,JSON.stringify(prefs))}catch{}
  return true;
}
async function persist(next){
  if(!branch||busy){toast("Aguarde a gravação.");return false}
  busy=true;
  try{
    const data=await api("write",{version,state:next});
    version=data.version;state=next;
    $("sync").textContent="Salvo em "+branch;
    return true;
  }catch(err){$("sync").textContent="Gravação não confirmada. "+err.message;toast($("sync").textContent);return false}
  finally{busy=false}
}
function showUser(){
  const u=users.find(x=>x.id===target.value);
  $("status").textContent=u.blocked?"Bloqueado":u.active?"Ativo":u.until_ms>Date.now()?"Aguardando ativação":"Sem acesso";
  $("period").hidden=u.id==="Ferista";
  $("start").value=u.start||"";$("finish").value=u.finish||"";
}
async function panel(){
  users=(await api("panel")).users.filter(x=>accounts.includes(x.id));
  const prev=target.value;
  target.innerHTML=choices(users.map(x=>x.id));
  if(prev)target.value=prev;
  showUser();$("control").hidden=false;
}
target.onchange=()=>{$("result").textContent="";showUser()};
$("control").onclick=async e=>{
  const action=e.target.dataset.manage,selected=target.value;
  if(!action||target.disabled)return;
  if(["block","invite"].includes(action)&&!confirm("Invalidar a senha e as sessões de "+selected+"? Os registros serão preservados."))return;
  target.disabled=true;
  try{
    const {code}=await api("manage",{action,target:selected,start:$("start").value,finish:$("finish").value});
    $("result").textContent=code?selected+" • Código único por 24 h. Copie agora e envie em particular. "+code:"Permissões atualizadas.";
    await panel();
  }catch(err){toast(err.message)}finally{target.disabled=false}
};
$("legacy").onclick=async()=>{
  try{
    const old=normalizeState(JSON.parse(localStorage.getItem(KEY)));
    if(confirm("Mesclar "+old.tasks.length+" demanda(s) e registros do CD deste aparelho em "+branch+"? A cópia antiga será mantida.")&&await persist(mergeState(state,old))){
      render();$("legacy").hidden=true;toast("Dados importados para "+branch);
    }
  }catch{toast("Não foi possível abrir a cópia local.")}
};
async function refresh(){
  if(refreshing||busy||document.hidden)return;
  refreshing=true;
  try{
    if(!branch){
      if(id==="Ferista"&&(await api("session")).allowed.length)location.reload();
      return;
    }
    const data=await api("read");
    if(busy||data.version<=version||dialog.open||cdDirty)return;
    state=normalizeState(data.state||emptyState());version=data.version;
    try{
      const prefs=JSON.parse(localStorage.getItem(KEY+":"+id+":"+branch)||"{}");
      preferences(normalizeState({...prefs,schema:1,tasks:[]}));
      const old=JSON.parse(localStorage.getItem(KEY));
      $("legacy").hidden=id==="Ferista"||!(old?.tasks?.length||Object.keys(old?.cd||{}).length);
    }catch{}
    theme();render();notifyOverdue();$("sync").textContent="Sincronizado com "+branch;
  }catch{$("sync").textContent="Sem sincronização. Verifique sua conexão.";if(id==="Ferista")location.reload()}
  finally{refreshing=false}
}
unit.onchange=()=>{
  if(busy||cdDirty){unit.value=branch;toast("Salve as alterações antes de trocar.");return}
  sessionStorage.setItem("cp.unit."+id,unit.value);location.reload();
};
async function boot(){
  try{
    const session=await api("session");
    id=session.id;
    const allowed=session.allowed;
    unit.innerHTML=choices(allowed);
    let prev;
    try{prev=sessionStorage.getItem("cp.unit."+id)}catch{}
    branch=allowed.includes(prev)?prev:allowed[0]||"";
    unit.value=branch;
    $("switcher").hidden=allowed.length<2;
    $("who").textContent=id+(branch&&branch!==id?" • "+branch:"");
    if(id==="Admin")await panel();
    if(!branch)$("sync").textContent="Nenhuma cobertura autorizada para hoje.";
    $("gate").hidden=true;$("private").hidden=false;
    await refresh();
    setInterval(refresh,60000);
    window.addEventListener("online",refresh);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden){registration?.update().catch(()=>{});refresh()}});
  }catch(err){
    $("feedback").textContent=err.message==="Entre novamente."?"No primeiro acesso, marque a opção acima e crie sua senha.":err.message;
    entry.hidden=false;
  }
}
boot();
