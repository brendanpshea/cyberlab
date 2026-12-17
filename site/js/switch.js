// A virtual Ethernet switch that joins the machines. Each lab network is separate.
// Machines with several cards send VLAN-tagged frames (see image/files/usr/local/sbin/labnet).

const key = (frame, at) => {
  let s = "";
  for (let i = at; i < at + 6; i++) s += frame[i].toString(16).padStart(2, "0");
  return s;
};

export class Switch {
  #ports = []; #taps = new Set();

  // port: {machine, nic, network, vlan, send(frame)}; hubs: networks that flood everything
  constructor(hubs = []) { this.hubs = new Set(hubs); }
  connect(port) { this.#ports.push({ ...port, macs: new Set(), up: true }); }

  // listener({time, network, from, nic, frame}) sees every untagged frame once
  tap(listener) { this.#taps.add(listener); return () => this.#taps.delete(listener); }

  // Unplug or plug in a cable.
  setLink(machine, nic, up) {
    for (const p of this.#ports) if (p.machine === machine && p.nic === nic) { p.up = up; p.macs.clear(); }
  }

  receive(machine, raw) {
    if (raw.length < 14) return;
    let vlan = 0;
    let frame = raw;
    const mine = this.#ports.filter((p) => p.machine === machine);
    if (mine.some((p) => p.vlan)) {
      if (raw[12] !== 0x81 || raw[13] !== 0x00) return; // stray frame from the hidden trunk card
      vlan = ((raw[14] & 0x0f) << 8) | raw[15];
      frame = new Uint8Array(raw.length - 4);
      frame.set(raw.subarray(0, 12));
      frame.set(raw.subarray(16), 12);
    }
    const from = mine.find((p) => p.vlan === vlan);
    if (!from?.up) return;

    const source = key(frame, 6);
    for (const p of this.#ports) if (p.network === from.network) p.macs.delete(source);
    from.macs.add(source);

    const event = { time: Date.now(), network: from.network, from: machine, nic: from.nic, frame };
    for (const listener of this.#taps) listener(event);

    const others = this.#ports.filter((p) => p !== from && p.network === from.network && p.up);
    const target = key(frame, 0);
    const known = !this.hubs.has(from.network) && others.find((p) => p.macs.has(target));
    for (const port of known ? [known] : others) port.send(port.vlan ? addTag(frame, port.vlan) : frame.slice());
  }
}

function addTag(frame, vlan) {
  const out = new Uint8Array(frame.length + 4);
  out.set(frame.subarray(0, 12));
  out.set([0x81, 0x00, vlan >> 8, vlan & 0xff], 12);
  out.set(frame.subarray(12), 16);
  return out;
}
