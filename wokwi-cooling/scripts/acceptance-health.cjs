// Bridge echoes use two sample frames (write/readback). Wokwi simulation time
// can run slower than wall time. Do not confuse the telemetry stale threshold
// with the duration of that pipeline. The actual bridge deadline stays 4s.
function readbackBudget(frames,boot){
 const same=frames.filter(d=>d.boot_id===boot).slice(-9),periods=[];
 for(let i=1;i<same.length;i++){const gap=same[i].seq-same[i-1].seq,dt=same[i].received_at-same[i-1].received_at;if(gap>0&&dt>0)periods.push(dt/gap);}
 periods.sort((a,b)=>a-b);const period=periods.length?periods[Math.floor(periods.length/2)]:1000;
 return 4000+2*period;
}
function hasRecentReadback(events,boot,now,budget){
 const echo=events.filter(e=>e.type==='readback'&&e.boot===boot).at(-1);const age=echo?now-Date.parse(echo.at):Infinity;
 return age>=0&&age<budget;
}
module.exports={readbackBudget,hasRecentReadback};
