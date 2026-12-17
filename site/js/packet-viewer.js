// A Wireshark-style packet list for switch tap events. All packet text is set with textContent.
import { decode, matches, toPcap } from "./packets.js";

const MAX_PACKETS = 5000;
const ROW = 20;
const OVERSCAN = 6;
const ALL = "";
const COLUMNS = ["No.", "Time", "Source", "Destination", "Protocol", "Length", "Info"];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const button = (label, onClick) => {
  const b = el("button", "pv-btn", label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
};

export function createPacketViewer(element, { onDownload } = {}) {
  element.classList.add("pv-root");

  const select = el("select", "pv-select");
  select.setAttribute("aria-label", "Network");
  const filter = el("input", "pv-filter");
  filter.type = "text";
  filter.placeholder = "Filter: tcp, http, ip:10.0.0.5, port:80, text";
  filter.setAttribute("aria-label", "Display filter");
  filter.spellcheck = false;
  const pauseBtn = button("Pause", () => setPaused(!paused));
  const clearBtn = button("Clear", () => clear());
  const downloadBtn = button("Download .pcap", () => download());
  const count = el("span", "pv-count");
  const toolbar = el("div", "pv-toolbar");
  toolbar.append(select, filter, pauseBtn, clearBtn, downloadBtn, count);

  const head = el("div", "pv-row pv-head");
  for (const c of COLUMNS) head.append(el("span", `pv-c pv-c-${c.toLowerCase().replace(".", "")}`, c));
  const rows = el("div", "pv-rows");
  const body = el("div", "pv-body");
  body.append(rows);
  const empty = el("div", "pv-empty");
  const list = el("div", "pv-list");
  list.tabIndex = 0;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Packets");
  list.append(head, body, empty);

  const tree = el("div", "pv-tree");
  const hexPane = el("div", "pv-hex");
  const detail = el("div", "pv-detail");
  detail.append(tree, hexPane);

  element.replaceChildren(toolbar, list, detail);

  let packets = [];
  let view = [];
  let pending = [];
  let selected = null;
  let counter = 0;
  let firstTime = null;
  let paused = false;
  let hidden = false;
  let rebuild = false;
  let raf = 0;
  let hexCells = [];
  let lit = [0, 0];

  const visible = (p) =>
    (select.value === ALL || p.network === select.value) && matches(p, filter.value);

  const schedule = () => {
    if (raf || hidden) return;
    raf = requestAnimationFrame(frame);
  };

  function frame() {
    raf = 0;
    if (hidden) return;
    if (!paused && pending.length) ingest();
    if (rebuild) {
      view = packets.filter(visible);
      rebuild = false;
    }
    layout();
  }

  function ingest() {
    const batch = pending;
    pending = [];
    for (const e of batch) {
      const p = Object.assign(decode(e.frame), { no: e.no, time: e.time, network: e.network, from: e.from, nic: e.nic, frame: e.frame });
      packets.push(p);
      if (!rebuild && visible(p)) view.push(p);
    }
    if (packets.length > MAX_PACKETS) {
      packets = packets.slice(packets.length - MAX_PACKETS);
      const oldest = packets[0].no;
      let drop = 0;
      while (drop < view.length && view[drop].no < oldest) drop++;
      if (drop) view = view.slice(drop);
    }
  }

  function layout() {
    const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - ROW * 1.5;
    body.style.height = `${view.length * ROW}px`;
    empty.hidden = view.length > 0;
    empty.textContent = packets.length || pending.length
      ? (view.length ? "" : "No packets match the filter.")
      : "No packets yet. Try ping on one of the machines.";
    if (atBottom) list.scrollTop = list.scrollHeight;
    renderRows();
    const shown = view.length === packets.length ? `${packets.length}` : `${view.length} of ${packets.length}`;
    count.textContent = `${shown} packets`;
    pauseBtn.textContent = paused ? `Resume${pending.length ? ` (${pending.length})` : ""}` : "Pause";
    pauseBtn.classList.toggle("pv-on", paused);
  }

  function renderRows() {
    const top = Math.max(0, list.scrollTop - head.offsetHeight);
    const first = Math.max(0, Math.floor(top / ROW) - OVERSCAN);
    const last = Math.min(view.length, Math.ceil((top + list.clientHeight) / ROW) + OVERSCAN);
    rows.style.top = `${first * ROW}px`;
    const frag = document.createDocumentFragment();
    for (let i = first; i < last; i++) frag.append(rowFor(view[i]));
    rows.replaceChildren(frag);
  }

  function rowFor(p) {
    const row = el("div", `pv-row pv-p-${p.protocol.toLowerCase()}${p === selected ? " pv-sel" : ""}`);
    row.dataset.no = p.no;
    row.title = `${p.network} (${p.from})`;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", p === selected);
    const cells = [p.no, ((p.time - firstTime) / 1000).toFixed(3), p.source, p.destination, p.protocol, p.frame.length, p.info];
    cells.forEach((v, i) => row.append(el("span", `pv-c pv-c-${COLUMNS[i].toLowerCase().replace(".", "")}`, String(v))));
    return row;
  }

  const indexOf = (p) => {
    let lo = 0, hi = view.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (view[mid].no === p.no) return mid;
      if (view[mid].no < p.no) lo = mid + 1; else hi = mid - 1;
    }
    return -1;
  };

  function select_(p) {
    selected = p;
    showDetail(p);
    renderRows();
  }

  function reveal(i) {
    const y = head.offsetHeight + i * ROW;
    if (y < list.scrollTop + head.offsetHeight) list.scrollTop = y - head.offsetHeight;
    else if (y + ROW > list.scrollTop + list.clientHeight) list.scrollTop = y + ROW - list.clientHeight;
  }

  function showDetail(p) {
    hexCells = [];
    lit = [0, 0];
    if (!p) {
      tree.replaceChildren(el("div", "pv-hint", "Select a packet to see its layers."));
      hexPane.replaceChildren();
      return;
    }
    const layers = p.layers.map((layer, i) => {
      const box = el("details", "pv-layer");
      box.open = i === p.layers.length - 1;
      const summary = el("summary", "pv-layer-name");
      summary.append(el("span", "", layer.name), el("span", "pv-dim", ` ${layer.end - layer.start} bytes`));
      summary.addEventListener("click", () => {
        tree.querySelector(".pv-layer-sel")?.classList.remove("pv-layer-sel");
        summary.classList.add("pv-layer-sel");
        highlight(layer.start, layer.end);
      });
      box.append(summary);
      for (const [label, value] of layer.fields) {
        const line = el("div", "pv-field");
        line.append(el("span", "pv-label", `${label}: `), el("span", "pv-value", value));
        box.append(line);
      }
      return box;
    });
    tree.replaceChildren(...layers);
    hexPane.replaceChildren(hexDump(p.frame));
    detail.scrollTop = 0;
  }

  function hexDump(frame) {
    const frag = document.createDocumentFragment();
    for (let o = 0; o < frame.length; o += 16) {
      const line = el("div", "pv-hexrow");
      const hexes = el("span", "pv-hexbytes");
      const chars = el("span", "pv-ascii");
      for (let i = o; i < Math.min(o + 16, frame.length); i++) {
        const b = frame[i];
        const h = el("span", "pv-byte", b.toString(16).padStart(2, "0") + (i % 8 === 7 ? "  " : " "));
        const c = el("span", "pv-byte", b >= 32 && b < 127 ? String.fromCharCode(b) : ".");
        hexCells[i] = [h, c];
        hexes.append(h);
        chars.append(c);
      }
      line.append(el("span", "pv-off", o.toString(16).padStart(4, "0")), hexes, chars);
      frag.append(line);
    }
    return frag;
  }

  function highlight(start, end) {
    for (let i = lit[0]; i < lit[1]; i++) hexCells[i]?.forEach((c) => c.classList.remove("pv-hl"));
    for (let i = start; i < end; i++) hexCells[i]?.forEach((c) => c.classList.add("pv-hl"));
    lit = [start, end];
  }

  function setPaused(value) {
    paused = value;
    schedule();
    if (!hidden) layout();
  }

  function download() {
    const out = toPcap(view.map((p) => ({ time: p.time, frame: p.frame })));
    const name = "cyberlab-capture.pcap";
    if (onDownload) return onDownload(out, name);
    const url = URL.createObjectURL(new Blob([out], { type: "application/vnd.tcpdump.pcap" }));
    const a = el("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function clear() {
    packets = [];
    view = [];
    pending = [];
    selected = null;
    firstTime = null;
    rebuild = false;
    showDetail(null);
    if (!hidden) layout();
  }

  const refilter = () => {
    rebuild = true;
    if (selected && !visible(selected)) selected = null;
    schedule();
  };

  const onScroll = () => renderRows();
  const onKey = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
    if (step === undefined && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    if (!view.length) return;
    const at = selected ? indexOf(selected) : -1;
    const next = e.key === "Home" ? 0 : e.key === "End" ? view.length - 1
      : Math.min(view.length - 1, Math.max(0, at < 0 ? (step > 0 ? 0 : view.length - 1) : at + step));
    reveal(next);
    select_(view[next]);
  };
  const onClick = (e) => {
    const row = e.target.closest(".pv-rows .pv-row");
    if (!row) return;
    const p = view[indexOf({ no: Number(row.dataset.no) })];
    if (p) select_(p);
  };

  select.addEventListener("change", refilter);
  filter.addEventListener("input", refilter);
  list.addEventListener("scroll", onScroll);
  list.addEventListener("keydown", onKey);
  list.addEventListener("click", onClick);
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (!hidden) renderRows(); }) : null;
  observer?.observe(list);

  showDetail(null);
  setNetworks([]);
  layout();

  function setNetworks(names) {
    const keep = select.value;
    const options = names.length > 1 ? [[ALL, "All networks"]] : [];
    options.push(...names.map((n) => [n, n]));
    select.replaceChildren(...options.map(([value, label]) => Object.assign(el("option", "", label), { value })));
    select.value = options.some(([v]) => v === keep) ? keep : options[0]?.[0] ?? ALL;
    select.hidden = names.length === 0;
    select.disabled = names.length < 2;
    refilter();
  }

  return {
    add(event) {
      if (firstTime === null) firstTime = event.time;
      pending.push({ ...event, no: ++counter, frame: event.frame.slice() });
      if (pending.length > MAX_PACKETS * 2) pending = pending.slice(-MAX_PACKETS);
      if (!paused) schedule();
    },
    clear,
    setNetworks,
    show() {
      hidden = false;
      frame();
    },
    hide() {
      hidden = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    destroy() {
      hidden = true;
      if (raf) cancelAnimationFrame(raf);
      observer?.disconnect();
      element.classList.remove("pv-root");
      element.replaceChildren();
    },
  };
}
