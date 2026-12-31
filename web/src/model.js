export const CATEGORIES = {RECEBIMENTO:"Recebimento",CONFERENCIA:"Conferência",ESTOQUE:"Estoque",CD:"Centro de Distribuição",FORNECEDOR:"Fornecedor",TROCAS:"Trocas",AVARIAS:"Avarias",NOTAS_FISCAIS:"Notas fiscais",DIVERGENCIAS:"Divergências",DEVOLUCOES:"Devoluções",FALTAS_SOBRAS:"Faltas e sobras",OUTROS:"Outros"};
export const PRIORITIES = {BAIXA:"Baixa",MEDIA:"Média",ALTA:"Alta",URGENTE:"Urgente"};
export const STATUSES = {PENDENTE:"Pendente",EM_ANDAMENTO:"Em andamento",AGUARDANDO_CD:"Aguardando CD",AGUARDANDO_FORNECEDOR:"Aguardando fornecedor",AGUARDANDO_TERCEIROS:"Aguardando terceiros",CONCLUIDA:"Concluída",CANCELADA:"Cancelada"};
export const RESPONSIBILITIES = {MINHA_RESPONSABILIDADE:"Minha responsabilidade",TERCEIROS:"Terceiros",AGUARDANDO_RETORNO:"Aguardando retorno"};
export const TERMINAL = new Set(["CONCLUIDA","CANCELADA"]);
const pad=n=>String(n).padStart(2,"0");
export function localDate(d=new Date()){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
export function offsetDate(d,days){const x=new Date(d);x.setDate(x.getDate()+days);return localDate(x);}
export function isDate(s){if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+"T12:00:00");return !isNaN(d)&&localDate(d)===s;}
export function isMonth(s){return typeof s==="string"&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s);}
export function shiftMonth(month,delta){if(!isMonth(month))throw Error("Mês inválido");const [y,m]=month.split("-").map(Number);return localDate(new Date(y,m-1+delta,1,12)).slice(0,7);}
export function cdPeriod(month,today=localDate()){const following=shiftMonth(month,1);const start=following+"-01",end=following+"-15";return {month,start,end,state: today<start?"future":today>end?"late":"open"};}
export function isOpen(task){return !TERMINAL.has(task.status);}
export function isLate(task,today=localDate()){return isOpen(task)&&task.prazo<today;}
export function emptyState(){return {schema:1,tasks:[],cd:{},theme:"auto",notifications:false,lastAlert:""};}
const clean=(v,n)=>typeof v==="string"?v.slice(0,n):"";
const enumValue=(map,v,fallback)=>typeof v==="string"&&Object.hasOwn(map,v)?v:fallback;
const validId=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const validTimestamp=v=>typeof v==="string"&&v.length<=32&&!Number.isNaN(Date.parse(v));
function normalizeTask(t){
  if(!t||!validId(t.id)||typeof t.titulo!=="string"||!t.titulo.trim()||!isDate(t.prazo))throw Error("Demanda inválida no backup.");
  const history=Array.isArray(t.history)?t.history.slice(0,3000).filter(h=>h&&validTimestamp(h.at)&&typeof h.text==="string").map(h=>({at:h.at,text:clean(h.text,500)})):[];
  return {id:t.id,titulo:clean(t.titulo.trim(),160),categoria:enumValue(CATEGORIES,t.categoria,"OUTROS"),prioridade:enumValue(PRIORITIES,t.prioridade,"MEDIA"),status:enumValue(STATUSES,t.status,"PENDENTE"),responsabilidade:enumValue(RESPONSIBILITIES,t.responsabilidade,"MINHA_RESPONSABILIDADE"),prazo:t.prazo,descricao:clean(t.descricao,2000),setorRelacionado:clean(t.setorRelacionado,100),responsavelExterno:clean(t.responsavelExterno,100),observacoes:clean(t.observacoes,2000),createdAt:validTimestamp(t.createdAt)?t.createdAt:new Date().toISOString(),updatedAt:validTimestamp(t.updatedAt)?t.updatedAt:new Date().toISOString(),history};
}
export function normalizeState(raw){
  if(!raw||raw.schema!==1||!Array.isArray(raw.tasks)||raw.tasks.length>10000)throw Error("Arquivo incompatível com o Conferente Pro.");
  const tasks=raw.tasks.map(normalizeTask);
  if(new Set(tasks.map(t=>t.id)).size!==tasks.length)throw Error("O backup contém demandas duplicadas.");
  const cd={};
  if(raw.cd&&typeof raw.cd==="object")for(const [month,value] of Object.entries(raw.cd)){if(!isMonth(month)||!value||typeof value!=="object")continue;cd[month]={notes:clean(value.notes,3000),closedAt:validTimestamp(value.closedAt)?value.closedAt:null,updatedAt:validTimestamp(value.updatedAt)?value.updatedAt:"1970-01-01T00:00:00.000Z"};}
  return {schema:1,tasks,cd,theme:["auto","light","dark"].includes(raw.theme)?raw.theme:"auto",notifications:raw.notifications===true,lastAlert:isDate(raw.lastAlert)?raw.lastAlert:""};
}
export function mergeState(current,incoming){const next=normalizeState(incoming),byId=new Map(current.tasks.map(t=>[t.id,t]));for(const t of next.tasks){const old=byId.get(t.id);if(!old||Date.parse(t.updatedAt)>Date.parse(old.updatedAt))byId.set(t.id,t);}const cd={...current.cd};for(const [m,record] of Object.entries(next.cd)){if(!cd[m]||Date.parse(record.updatedAt)>Date.parse(cd[m].updatedAt))cd[m]=record;}return {...current,tasks:[...byId.values()],cd};}
export function saveTask(state,fields,now=new Date().toISOString(),id=globalThis.crypto?.randomUUID?.()){
  const previous=state.tasks.find(t=>t.id===fields.id);
  if(!previous&&!id)throw Error("Não foi possível gerar o identificador.");
  const task=normalizeTask({...previous,...fields,id:previous?.id||id,createdAt:previous?.createdAt||now,updatedAt:now,history:[]});
  let event="Demanda criada";
  if(previous){const changes=[];if(previous.status!==task.status)changes.push("Status: "+STATUSES[previous.status]+" → "+STATUSES[task.status]);if(previous.prazo!==task.prazo)changes.push("Prazo alterado");if(previous.prioridade!==task.prioridade)changes.push("Prioridade: "+PRIORITIES[task.prioridade]);if(["titulo","descricao","categoria","responsabilidade","setorRelacionado","responsavelExterno","observacoes"].some(k=>previous[k]!==task[k]))changes.push("Detalhes atualizados");event=changes.join(" · ")||"Demanda revisada";}
  task.history=[{at:now,text:event},...(previous?.history||[])].slice(0,3000);
  return {...state,tasks:previous?state.tasks.map(t=>t.id===task.id?task:t):[...state.tasks,task]};
}
export function sortedTasks(tasks){const priority={URGENTE:0,ALTA:1,MEDIA:2,BAIXA:3};return [...tasks].sort((a,b)=>Number(!isOpen(a))-Number(!isOpen(b))||a.prazo.localeCompare(b.prazo)||priority[a.prioridade]-priority[b.prioridade]||b.updatedAt.localeCompare(a.updatedAt));}
