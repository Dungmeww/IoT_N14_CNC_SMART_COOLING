const mqtt = require('mqtt');
const fs = require('fs');
const root = 'n14/cnc/476196575269685249';
const evidence = {started:new Date().toISOString(),source:'real public HiveMQ, read only',connected:false,messages:[],errors:[]};
const client=mqtt.connect('mqtt://broker.hivemq.com:1883',{clientId:'n14-probe-'+require('crypto').randomBytes(6).toString('hex'),clean:true,reconnectPeriod:0,connectTimeout:10000});
client.on('connect',()=>{evidence.connected=true;console.log('HiveMQ connected; observe 20s, no publishes');client.subscribe([root+'/telemetry',root+'/status',root+'/ack'],{qos:1});});
client.on('message',(topic,payload,packet)=>{const r={time:new Date().toISOString(),topic,retain:packet.retain,payload:payload.toString()};evidence.messages.push(r);console.log(JSON.stringify(r));});
client.on('error',e=>{evidence.errors.push(e.message);console.error(e.message);});
setTimeout(()=>{client.end(true);evidence.ended=new Date().toISOString();fs.mkdirSync('evidence',{recursive:true});fs.writeFileSync('evidence/hivemq-probe.json',JSON.stringify(evidence,null,2));console.log('Saved evidence/hivemq-probe.json');},20000);
