<template>
  <main class="cnc-panel" v-if="msg && msg.payload">
    <header><div><small>N14 · GIÁM SÁT & LÀM MÁT</small><h1>Máy CNC <span>01</span></h1></div><span class="cnc-badge" :class="{good:live}">{{ live ? 'ONLINE' : statusText }}</span></header>
    <p v-if="!live" class="cnc-warning">Chưa có dữ liệu mới đáng tin cậy. Các giá trị hiện tại được ẩn.</p>
    <section class="cnc-metrics">
      <article><small>NHIỆT ĐỘ</small><strong data-testid="temperature">{{ live && v.temperature !== null ? v.temperature.toFixed(1) : '—' }} <em>°C</em></strong><p>Cảm biến: <b data-testid="sensor">{{ live ? v.sensor : 'UNKNOWN' }}</b></p></article>
      <article><small>QUẠT LÀM MÁT</small><strong data-testid="pwm">{{ live && v.pwm !== null ? v.pwm.toFixed(1) : '—' }} <em>% PWM</em></strong><p>PWM raw: {{ live ? v.pwm_raw : '—' }} / 255</p></article>
      <article><small>CHẾ ĐỘ / TRẠNG THÁI</small><strong class="cnc-mode">{{ live ? v.mode : '—' }}</strong><p data-testid="state">{{ live ? v.state : 'UNKNOWN' }}</p></article>
    </section>
    <section class="cnc-control"><div><h2>Điều khiển làm mát</h2><p>BOOST tối đa 10 giây · AUTO theo bộ điều khiển thiết bị</p></div><div class="cnc-actions"><v-btn data-testid="boost" color="#f97316" :disabled="!live" @click="send({payload:'BOOST'})">BOOST 10 giây</v-btn><v-btn data-testid="auto" variant="outlined" :disabled="!live" @click="send({payload:'AUTO'})">Về AUTO</v-btn></div></section>
    <section class="cnc-meta"><p>MQTT broker: <b>{{ v.broker ? 'Đã kết nối' : 'Mất kết nối' }}</b> · {{ v.device_id }}</p><p>Bản tin nhận cuối: {{ fmt(v.last_received) }}<br>Telemetry hợp lệ cuối: {{ fmt(v.last_valid) }} · {{ v.age_ms === null ? 'chưa có mẫu' : (v.age_ms/1000).toFixed(1)+' giây trước' }}</p><p>Rule ≥60°C → BOOST · Chốt: <b>{{ v.alarm_latched ? 'ĐÃ KÍCH HOẠT · chờ ≤57°C' : 'SẴN SÀNG' }}</b></p></section>
    <h2>Lệnh & phản hồi</h2><div class="cnc-scroll"><table><thead><tr><th>Thời gian</th><th>Lệnh / nguồn</th><th>ID</th><th>ACK</th></tr></thead><tbody><tr v-for="c in v.commands" :key="c.id"><td>{{ fmt(c.sentAt) }}</td><td>{{ c.action }} · {{ c.source }}</td><td class="cnc-id">{{ c.id }}</td><td>{{ ackLabel(c.status) }}{{ c.lateAck ? ' · ACK muộn' : '' }}</td></tr><tr v-if="!v.commands.length"><td colspan="4">Chưa gửi lệnh.</td></tr></tbody></table></div>
    <h2>Lịch sử hoạt động</h2><div class="cnc-scroll cnc-history"><table><thead><tr><th>Thời gian</th><th>Loại</th><th>Nội dung</th></tr></thead><tbody><tr v-for="(h,i) in v.history" :key="i"><td>{{ fmt(h.time) }}</td><td>{{ h.kind }}</td><td>{{ h.detail }} <small v-if="h.id">{{ h.id }}</small></td></tr></tbody></table></div>
  </main>
  <p v-else>Đang chờ trạng thái Node-RED…</p>
</template>
<script>
export default {
  data() { return { browserNow: Date.now(), receivedAt: 0, clock: null } },
  computed: {
    v() { return this.msg?.payload || {} },
    // Local watchdog also hides cached values when the browser loses Node-RED.
    live() { return this.v.online === true && this.browserNow - this.receivedAt < 5000 },
    statusText() { return this.v.online && !this.live ? 'MẤT KẾT NỐI DASHBOARD' : ({BROKER_OFFLINE:'BROKER OFFLINE',DEVICE_OFFLINE:'THIẾT BỊ OFFLINE',STALE:'MẤT DỮ LIỆU',INVALID_DATA:'DỮ LIỆU LỖI',WAITING_DATA:'CHỜ DỮ LIỆU'}[this.v.connection] || 'CHỜ DỮ LIỆU') }
  },
  watch: { msg: { handler() { this.receivedAt = Date.now() }, immediate: true } },
  mounted() { this.clock = setInterval(() => { this.browserNow = Date.now() }, 500) },
  unmounted() { clearInterval(this.clock) },
  methods: {
    fmt(t) { return t === null || t === undefined ? 'Chưa nhận' : new Date(t).toLocaleString('vi-VN', {hour12:false}) },
    ackLabel(s) { return {WAITING:'ĐANG CHỜ',ACCEPTED:'ĐƯỢC CHẤP NHẬN',DUPLICATE:'TRÙNG LỆNH',TIMEOUT:'HẾT THỜI GIAN CHỜ',REJECTED:'BỊ TỪ CHỐI'}[s] || s }
  }
}
</script>
<style>
.cnc-panel{font-family:Segoe UI,sans-serif;color:#143047;padding:12px;max-width:1200px;margin:auto}.cnc-panel header{display:flex;justify-content:space-between;align-items:center;gap:15px;border-bottom:1px solid #d6e2e9;padding-bottom:20px}.cnc-panel h1{font-size:34px;margin:4px 0}.cnc-panel h1 span{color:#168889}.cnc-panel small{font-size:12px;letter-spacing:.07em}.cnc-badge{background:#fee2e2;color:#991b1b;border-radius:20px;padding:8px 16px;font-size:12px;font-weight:700}.cnc-badge.good{background:#dcfce7;color:#166534}.cnc-warning{padding:12px;background:#fff7ed;border-left:4px solid #f97316}.cnc-metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin:24px 0}.cnc-metrics article{background:#eef5f8;border:1px solid #d8e5eb;border-radius:14px;padding:22px}.cnc-metrics strong{display:block;font-size:38px;line-height:1.8}.cnc-metrics em{font-size:15px;font-style:normal;font-weight:400}.cnc-metrics .cnc-mode{font-size:28px}.cnc-metrics p,.cnc-control p{font-size:13px;margin:0}.cnc-control{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 0;border-bottom:1px solid #d6e2e9}.cnc-actions{display:flex;gap:12px;flex-wrap:wrap}.cnc-panel h2{font-size:18px;margin:18px 0 12px}.cnc-meta{font-size:13px;line-height:1.7;margin:20px 0}.cnc-scroll{overflow:auto}.cnc-panel table{border-collapse:collapse;width:100%;font-size:12px;text-align:left}.cnc-panel td,.cnc-panel th{padding:10px;border-bottom:1px solid #dde6ec;vertical-align:top}.cnc-panel th{background:#eef5f8;white-space:nowrap}.cnc-id{font-family:Consolas,monospace}.cnc-history{max-height:340px}.cnc-history small{display:block;letter-spacing:0}@media(max-width:720px){.cnc-metrics{grid-template-columns:1fr}.cnc-control{align-items:flex-start;flex-direction:column}.cnc-panel h1{font-size:26px}}
</style>
