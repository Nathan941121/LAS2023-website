export const plan={"A":"000000","B":"000000","C":"000000","D":"000000","E":"00","F":"112222","G":"112222","H":"222222","I":"-222","J":"3333"},types=[["쿠션 의자",35000,"#255d50"],["쉘 의자",33000,"#c45323"],["일반 의자",30000,"#647281"],["가죽 쿠션 의자",40000,"#75432f"]];
export const seatsById = Object.fromEntries(Object.entries(plan).flatMap(([row,s])=>Array.from(s,(t,i)=>[row+(i+1),Number(t)]).filter(([,t])=>Number.isInteger(t))));
export const price=ids=>ids.reduce((n,id)=>n+types[seatsById[id]][1],0);
