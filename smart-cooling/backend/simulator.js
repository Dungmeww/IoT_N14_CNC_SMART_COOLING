import mqtt from 'mqtt';
import { randomUUID } from 'node:crypto';
import { Controller } from './controller.js';
import { ThermalPlant } from './thermal.js';
export class Simulator {
  constructor(cfg, onEvent = () => {}) {
    this.cfg=cfg; this.plant=new ThermalPlant(); this.controller=new Controller(); this.boot=randomUUID(); this.seq=0;
    this.started=Date.now(); this.last=Date.now(); this.lastSensor=0;this.lastPublish=0;this.enabled=cfg.mode==='SIMULATION'; this.onEvent=onEvent;
    this.client=mqtt.connect(cfg.mqttUrl,{username:cfg.username,password:cfg.password,clientId:`cooling-sim-${randomUUID()}`,reconnectPeriod:1000,queueQoSZero:false,clean:true});
    this.client.on('error',e=>onEvent('simulator_network',e.message));
    this.client.on('connect',()=>this.client.subscribe([`${cfg.simRoot}/cmd/boost`,`${cfg.simRoot}/cmd/mode`,`${cfg.simRoot}/cmd/simulation`],{qos:1}));
    this.client.on('message',(topic,bytes,packet)=>{
      if (!this.enabled || packet.retain || bytes.length>4096) return;
      try {
        const d=JSON.parse(bytes); if(d.device_id!=='smart-cooling-sim') throw Error('Sai thiết bị mô phỏng');
        if(topic.endsWith('/simulation')) {
          if(d.reset===true) this.reset();
          else this.plant.configure(d.settings);
          onEvent('simulation_config','Cấu hình mô hình nhận qua MQTT');this.publish();return;
        }
        const action=topic.endsWith('/boost')&&d.command==='BOOST'?'BOOST':topic.endsWith('/mode')&&d.mode==='AUTO'?'AUTO':null;
        const result=this.controller.command(d,action,Date.now());
        this.client.publish(`${cfg.simRoot}/ack`,JSON.stringify({id:d.id,device_id:d.device_id,boot_id:this.boot,...result,...this.controller.snapshot(Date.now()),source:'SIMULATION'}),{qos:1,retain:false});
        this.publish();
      } catch(e) { onEvent('simulator_rejected',e.message); }
    });
    this.timer=setInterval(()=>this.tick(),250);
  }
  setEnabled(enabled) { this.enabled=enabled; this.last=Date.now(); this.controller.boostUntil=0; }
  reset() {this.plant=new ThermalPlant();this.controller=new Controller();this.boot=randomUUID();this.seq=0;this.started=this.last=Date.now();this.lastSensor=this.lastPublish=0;}
  tick() {
    const now=Date.now(), dt=Math.min(1,(now-this.last)/1000); this.last=now;
    if(!this.enabled) return;
    const raw=this.controller.snapshot(now).pwm_raw;
    const t=this.plant.step(raw,dt*this.plant.settings.speed);
    if(now-this.lastSensor>=1000){this.controller.sample(this.plant.settings.sensorFault?-127:t,now);this.lastSensor=now;}
    if(now-this.lastPublish>=1000){this.publish();this.lastPublish=now;}
  }
  publish() {
    if(!this.enabled || !this.client.connected) return;
    const now=Date.now();
    this.client.publish(`${this.cfg.simRoot}/telemetry`,JSON.stringify({schema:1,device_id:'smart-cooling-sim',boot_id:this.boot,seq:++this.seq,uptime_ms:now-this.started,source:'SIMULATION',...this.controller.snapshot(now)}),{qos:0,retain:false});
  }
  async close() { clearInterval(this.timer); await this.client.endAsync(true); }
}
