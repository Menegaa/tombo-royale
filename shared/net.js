// Codificação binária dos snapshots (servidor → clientes).
// Formato do snapshot: [f64 tempo do servidor][u8 n] + n × 19 bytes: [u32 id][f32 x][f32 y][f32 z][i16 yaw/π*32767][u8 anim (bits 0-4) + agarrado (64) + bandeira (128)]
export function encodeSnap(tn, pl, r) {
  const buf = new ArrayBuffer(9 + pl.length * 19), dv = new DataView(buf);
  dv.setFloat64(0, tn, true); dv.setUint8(8, pl.length);
  let o = 9;
  for (const c of pl) {
    const yaw = Math.atan2(Math.sin(c.yaw || 0), Math.cos(c.yaw || 0));
    dv.setUint32(o, c.id, true); dv.setFloat32(o + 4, c.p[0], true); dv.setFloat32(o + 8, c.p[1], true); dv.setFloat32(o + 12, c.p[2], true);
    dv.setInt16(o + 16, Math.round(yaw / Math.PI * 32767), true);
    // flags vão no byte de anim (bits altos): 64 = agarrado, 128 = bandeira/coroa
    dv.setUint8(o + 18, (c.a & 31) | (c.grabbedBy != null ? 64 : 0) | (r.flags.has(c.id) ? 128 : 0));
    o += 19;
  }
  return buf;
}
export function decodeSnap(buf) {
  const dv = new DataView(buf), n = dv.getUint8(8), pl = new Array(n);
  let o = 9;
  for (let i = 0; i < n; i++, o += 19) {
    const b = dv.getUint8(o + 18);
    pl[i] = [dv.getUint32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true), dv.getFloat32(o + 12, true), dv.getInt16(o + 16, true) / 32767 * Math.PI, b & 31, (b & 64 ? 1 : 0) | (b & 128 ? 2 : 0)];
  }
  return { t: 's', st: dv.getFloat64(0, true), pl };
}

