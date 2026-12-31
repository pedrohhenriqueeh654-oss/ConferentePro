export const branches = Array.from({length:28},(_,i)=>i+1)
  .filter(n=>![7,13,15,17,20].includes(n)).map(n=>"PVH"+String(n).padStart(2,"0"));
export const accounts = [...branches,"Ferista","Admin"];
