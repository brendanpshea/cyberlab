// The web browser panel: shows a web page as a user of one machine would see it. The page is
// fetched from inside that machine (web.js) and drawn in a locked frame, so it can run its own
// scripts but cannot reach this site, the student's computer or the internet.
import { h } from "./dom.js";
import * as web from "./web.js";

const decoder = new TextDecoder();
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const base64 = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const RULES = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'";
const PLAIN = "body{font:15px/1.5 system-ui,sans-serif;margin:16px;color:#1c2526;background:#fff}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 ui-monospace,monospace;margin:0}";
const MAX_SCRIPTED = 30; // requests the scripts of one page may make
const MAX_PARTS = 16; // style sheets, pictures and scripts fetched for one page

// Why curl could not show a page, in a browser's words.
function problem(page, url) {
  const host = url.hostname;
  if (page.code === 6) return [`The name ${host} was not found`, "This machine could not turn the name into an address. Check the spelling, the hosts file and the DNS server it uses."];
  if (page.code === 7) return [`${host} refused to connect`, `Nothing answered on port ${url.port || (url.protocol === "https:" ? 443 : 80)}. The web server may be stopped, listening on another port, or blocked by a firewall.`];
  if (page.code === 28) return [`${host} took too long to answer`, "No answer came within 20 seconds. The machine may be off, unreachable, or a firewall may be dropping the packets."];
  if (page.code === 35) return ["A secure connection could not be made", "The server did not complete the TLS handshake. It may not speak HTTPS on this port."];
  if (page.code === 52) return [`${host} sent nothing back`, "The connection was made, but the server closed it without an answer."];
  if (page.code === 56) return ["The connection was cut", "The answer stopped part of the way."];
  if (page.code === 63) return ["This page is too large", "The browser in this lab shows pages of up to about 1 MB."];
  return ["This page cannot be shown", ""];
}
function certificateProblem(message) {
  if (/expired/i.test(message)) return "The server's certificate has expired.";
  if (/not yet valid/i.test(message)) return "The server's certificate is not valid yet.";
  if (/subject name|does not match|hostname/i.test(message)) return "The certificate was issued for a different name than the one in the address.";
  if (/self.signed/i.test(message)) return "The certificate is self-signed: no authority vouches for it.";
  if (/issuer|verify|trust/i.test(message)) return "The certificate was issued by an authority that this machine does not trust.";
  return "The server's certificate was not accepted.";
}

export function createBrowser(session, machine) {
  const agent = () => session.machines.get(machine).agent;
  let queue = Promise.resolve(); // one request at a time: they share files on the machine
  const fetchPage = (request) => (queue = queue.catch(() => {}).then(() => web.fetchPage(agent(), request)));
  const history = [];        // {url, method, data}
  let at = -1;               // position in history
  let busy = false;
  let shown = null;          // {url, page, text, insecure} of what is on screen
  let token = "";            // messages from the frame must carry it
  let loads = 0;             // frame loads we expect; any other load is the page leaving by itself
  const accepted = new Set(); // hosts whose bad certificate the student chose to pass

  const address = h("input", { type: "text", spellcheck: false, autocomplete: "off", placeholder: "http://10.0.0.10/", "aria-label": `Web address, opened from ${machine}` });
  const back = h("button", { type: "button", title: "Back", "aria-label": "Back", disabled: true, onclick: () => step(-1) }, "←");
  const forward = h("button", { type: "button", title: "Forward", "aria-label": "Forward", disabled: true, onclick: () => step(1) }, "→");
  const reload = h("button", { type: "button", title: "Load this page again", disabled: true, onclick: () => step(0) }, "Reload");
  const lock = h("button.lock", { type: "button", hidden: true, onclick: () => showCertificate() });
  const source = h("button", { type: "button", disabled: true, onclick: () => { source.setAttribute("aria-pressed", source.getAttribute("aria-pressed") !== "true"); draw(); } }, "Page source");
  source.setAttribute("aria-pressed", false);
  const status = h("span.note", { role: "status" });
  const frame = h("iframe", { title: `Web page, seen from ${machine}`, sandbox: "allow-scripts allow-forms allow-modals", referrerPolicy: "no-referrer" });
  const notice = h("div.webnotice", { hidden: true });
  const say = (message, bad) => { status.textContent = message; status.classList.toggle("bad", !!bad); };

  function mark() {
    back.disabled = busy || at <= 0;
    forward.disabled = busy || at >= history.length - 1;
    reload.disabled = busy || at < 0;
    source.disabled = !shown?.text;
  }
  function setLock(url, state) {
    lock.hidden = false;
    lock.className = `lock ${state}`;
    lock.textContent = state === "secure" ? "Secure" : state === "broken" ? "Certificate error" : "Not secure";
    lock.title = state === "secure" ? "HTTPS, and this machine trusts the certificate. Click to see the certificate."
      : state === "broken" ? "HTTPS, but the certificate was not accepted. Click to see the certificate."
      : "Plain HTTP: anyone on the network path can read and change this page.";
    lock.dataset.url = url.href;
  }

  // Puts a document we wrote ourselves (not the site's) in the frame.
  function showOwn(html) {
    loads++;
    frame.srcdoc = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>${PLAIN}</style>${html}`;
  }
  function showNotice(title, lines, buttons = []) {
    notice.replaceChildren(h("h2", {}, title), ...lines.filter(Boolean).map((l) => h("p", {}, l)), h("p.actions", {}, buttons));
    notice.hidden = false;
    frame.hidden = true;
  }

  async function fetchPart(url, referer) {
    const page = await fetchPage({ url: url.href, insecure: accepted.has(url.host), referer });
    return page.code === 0 && page.status >= 200 && page.status < 300 ? page : null;
  }

  // The site's page, made safe to draw: its style sheets, pictures and scripts are fetched through
  // the machine and put inside the page, and links and forms are handed to this panel.
  async function prepare(html, url, cookies) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const e of doc.querySelectorAll("base, meta[http-equiv]")) e.remove();
    let parts = 0;
    const resolve = (value) => { try { const u = new URL(value, url); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
    for (const e of doc.querySelectorAll("link[rel~=stylesheet][href], script[src], img[src]")) {
      const target = resolve(e.getAttribute(e.tagName === "LINK" ? "href" : "src"));
      const part = target && parts++ < MAX_PARTS ? await fetchPart(target, url.href) : null;
      if (e.tagName === "LINK") {
        const style = doc.createElement("style");
        style.textContent = part ? decoder.decode(part.body) : "";
        e.replaceWith(style);
      } else if (e.tagName === "SCRIPT") {
        e.removeAttribute("src");
        e.textContent = part ? decoder.decode(part.body) : "";
      } else if (part) e.setAttribute("src", `data:${part.type.split(";")[0] || "image/png"};base64,${base64(part.body)}`);
      else e.removeAttribute("src");
    }
    const rules = doc.createElement("meta");
    rules.setAttribute("http-equiv", "Content-Security-Policy");
    rules.setAttribute("content", RULES);
    const helper = doc.createElement("script");
    helper.textContent = `(() => {
  const tell = (m) => parent.postMessage({ token: ${JSON.stringify(token)}, ...m }, "*");
  try { Object.defineProperty(document, "cookie", { get: () => ${JSON.stringify(cookies)}, set: () => {} }); } catch {}
  // Requests made by the page's scripts go out through the lab machine, like the page itself.
  const waiting = new Map(); let count = 0;
  const ask = (url, method, data, type) => new Promise((done) => { const id = ++count; waiting.set(id, done); tell({ type: "request", id, url: String(url), method: String(method || "get").toLowerCase(), data: data == null ? "" : String(data), content: type || "" }); });
  addEventListener("message", (e) => { const m = e.data; if (e.source === parent && m && m.token === ${JSON.stringify(token)} && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  window.fetch = async (input, init = {}) => {
    const url = typeof input === "string" || input instanceof URL ? input : input.url;
    const type = new Headers(init.headers || {}).get("content-type");
    const r = await ask(url, init.method, init.body, type);
    if (!r.status) throw new TypeError("Failed to fetch");
    return new Response([204, 304].includes(r.status) ? null : r.body, { status: r.status, headers: r.type ? { "content-type": r.type } : {} });
  };
  navigator.sendBeacon = (url, data) => { ask(url, "post", data); return true; };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", { get() { return src.get.call(this); }, set(v) { if (/^data:/i.test(v)) src.set.call(this, v); else ask(v, "get").then((r) => this.dispatchEvent(new Event(r.status ? "load" : "error"))); } });
  window.XMLHttpRequest = class extends EventTarget {
    open(method, url) { this.m = method; this.u = url; this.readyState = 1; this.h = {}; }
    setRequestHeader(k, v) { this.h[k.toLowerCase()] = v; }
    getResponseHeader(k) { return k.toLowerCase() === "content-type" ? this.t || null : null; }
    send(body) { ask(this.u, this.m, body, this.h["content-type"]).then((r) => { this.readyState = 4; this.status = r.status; this.responseText = this.response = r.body; this.t = r.type; const kind = r.status ? "load" : "error"; for (const k of ["readystatechange", kind, "loadend"]) { const e = new Event(k); if (typeof this["on" + k] === "function") this["on" + k](e); this.dispatchEvent(e); } }); }
  };
  addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || a.getAttribute("href").startsWith("#")) return;
    e.preventDefault(); tell({ type: "go", url: a.getAttribute("href") });
  });
  addEventListener("submit", (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    const f = e.target, by = e.submitter;
    tell({ type: "form", url: (by && by.getAttribute("formaction")) || f.getAttribute("action") || "",
      method: ((by && by.getAttribute("formmethod")) || f.getAttribute("method") || "get").toLowerCase(),
      data: new URLSearchParams(new FormData(f, by)).toString() });
  });
})();`;
    doc.head.prepend(rules, helper);
    return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
  }

  async function draw() {
    notice.hidden = true;
    frame.hidden = false;
    const { url, page, text } = shown;
    const kind = page.type.split(";")[0].trim();
    if (source.getAttribute("aria-pressed") === "true" && text !== null) return showOwn(`<pre>${escape(text)}</pre>`);
    if (text !== null && (kind === "text/html" || kind === "application/xhtml+xml" || (!kind && /<html|<body|<!doctype/i.test(text)))) {
      token = crypto.randomUUID();
      scriptedCount = 0;
      const cookies = await web.cookiesFor(agent(), url.hostname).catch(() => "");
      const html = await prepare(text, url, cookies);
      loads++;
      frame.srcdoc = html;
    } else if (text !== null) showOwn(`<pre>${escape(text)}</pre>`);
    else if (kind.startsWith("image/")) showOwn(`<img alt="" style="max-width:100%" src="data:${kind};base64,${base64(page.body)}">`);
    else showOwn(`<p>This address gave a file of type <b>${escape(kind || "unknown")}</b> (${page.size} bytes), which cannot be shown as a page.</p>`);
  }

  // entry: {url, method, data}. keep: an entry already in the history (back, forward, reload).
  async function load(entry, keep = false) {
    if (busy) return;
    if (session.machines.get(machine).status !== "ready") return say("This machine is not ready yet.", true);
    let url;
    try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(entry.url) ? entry.url : `http://${entry.url}`); } catch { return say("That is not a web address.", true); }
    if (!/^https?:$/.test(url.protocol)) return say("Only http:// and https:// addresses can be opened.", true);
    busy = true; mark();
    const hops = [];
    let page, request = { ...entry, url: url.href };
    for (let n = 0; ; n++) {
      say(`Loading ${url.host}…`);
      page = await fetchPage({ ...request, insecure: accepted.has(url.host) });
      if (!(page.code === 0 && page.status >= 300 && page.status < 400 && page.location) || n >= 8) break;
      let next;
      try { next = new URL(page.location, url); } catch { break; }
      hops.push(`${page.status} to ${next.href}`);
      url = next;
      // As browsers do: after 301, 302 and 303 the next request is a plain GET.
      request = [307, 308].includes(page.status) ? { ...request, url: url.href } : { url: url.href, method: "get", data: "" };
    }
    busy = false;
    const final = { url: url.href, method: request.method ?? "get", data: request.data ?? "" };
    if (keep) history[at] = final; else { history.splice(at + 1); history.push(final); at = history.length - 1; }
    address.value = url.href;
    shown = { url, page, text: null };
    const https = url.protocol === "https:";

    if (page.code === 60 || page.code === 51) {
      setLock(url, "broken");
      say(page.error, true);
      showNotice("This connection is not private", [
        certificateProblem(page.error),
        `Someone could be pretending to be ${url.hostname} to read what you send. A real browser stops here too.`,
        `What the machine reported: ${page.error}`,
      ], [
        h("button", { type: "button", onclick: () => showCertificate() }, "Show the certificate"),
        h("button", { type: "button", onclick: () => { accepted.add(url.host); load(final, true); } }, "Go on anyway (not safe)"),
      ]);
    } else if (page.code !== 0) {
      lock.hidden = true;
      const [title, why] = problem(page, url);
      say(page.error || title, true);
      showNotice(title, [why, page.error && `What the machine reported: ${page.error}`]);
    } else {
      setLock(url, !https ? "open" : accepted.has(url.host) ? "broken" : "secure");
      const kind = page.type.split(";")[0].trim();
      if (!kind || /^text\/|json|xml|javascript/.test(kind)) shown.text = decoder.decode(page.body);
      const size = page.size < 1024 ? `${page.size} bytes` : `${(page.size / 1024).toFixed(1)} kB`;
      say([page.statusLine.replace(/^HTTP\/\S+ /, "") || page.status, size, page.ip && `from ${page.ip}`, hops.length && `redirected: ${hops.join(", then ")}`, page.cut && "cut off at 1 MB"].filter(Boolean).join(" · "), page.status >= 400);
      await draw();
    }
    mark();
  }
  const step = (by) => { if (history[at + by]) { at += by; load(history[at], true); } };

  // A request made by a script in the page (fetch, XMLHttpRequest, a picture's address).
  let scriptedCount = 0;
  async function scripted(m, target, to) {
    const reply = (r) => to.postMessage({ token: m.token, id: m.id, ...r }, "*");
    if (!/^https?:$/.test(target.protocol) || ++scriptedCount > MAX_SCRIPTED) return reply({ status: 0 });
    const from = shown.url.href;
    const page = await fetchPage({ url: target.href, method: m.method === "post" ? "post" : "get", data: m.data, type: m.content || undefined, insecure: accepted.has(target.host), referer: from, wait: 6 }).catch(() => null);
    if (shown?.url.href !== from) return;
    say(`A script in this page asked for ${target.href}${page?.code === 0 ? ` (${page.status})` : " (no answer)"}`);
    reply(page?.code === 0 ? { status: page.status, body: decoder.decode(page.body), type: page.type } : { status: 0 });
  }

  async function showCertificate() {
    const url = new URL(lock.dataset.url ?? shown?.url ?? "http://x/");
    if (url.protocol !== "https:") return showNotice("This page has no certificate", ["It came over plain HTTP. Nothing proves which machine sent it, and it was not encrypted on the way."], [h("button", { type: "button", onclick: () => draw() }, "Back to the page")]);
    say("Reading the certificate…");
    const text = await web.certificate(agent(), url.hostname, url.port || 443);
    say("");
    showNotice(`Certificate of ${url.host}`, [text ? "" : "The server sent no certificate that could be read."], [h("button", { type: "button", onclick: () => (shown?.page.code === 0 ? draw() : load(history[at], true)) }, "Back")]);
    if (text) notice.querySelector("h2").after(h("pre", {}, text));
  }

  addEventListener("message", (event) => {
    const m = event.data;
    if (event.source !== frame.contentWindow || !m || m.token !== token || !shown) return;
    let target;
    try { target = new URL(m.url, shown.url); } catch { return; }
    if (m.type === "request") return scripted(m, target, event.source);
    if (m.type === "go") load({ url: target.href, method: "get", data: "" });
    else if (m.type === "form" && m.method === "post") load({ url: target.href, method: "post", data: String(m.data) });
    else if (m.type === "form") { target.search = String(m.data); load({ url: target.href, method: "get", data: "" }); }
  });
  // A page that sends the frame somewhere by script would load from the real network: stop it.
  frame.addEventListener("load", () => {
    if (loads > 0) { loads--; return; }
    showOwn("<p>This page tried to go to another address with a script. The browser in this lab does not follow that. Type the address in the bar above.</p>");
  });

  const element = h("form.webbrowser", { onsubmit: (event) => { event.preventDefault(); load({ url: address.value.trim(), method: "get", data: "" }); } },
    h("div.editbar", {}, h("span.on", { title: "Pages are fetched from this machine" }, machine), back, forward, reload, lock, address, h("button.primary", { type: "submit" }, "Go"), source),
    h("div.webpage", {}, frame, notice),
    h("div.editfoot", {}, status, h("span.space"), h("button", { type: "button", title: "Forget this machine's cookies, as after closing a browser", onclick: async () => { await web.clearCookies(agent()); say("Cookies cleared."); } }, "Clear cookies")));
  showOwn(`<p style="color:#5b6b6d">Type a web address above, for example <code>http://10.0.0.10/</code>. The page is fetched from <b>${escape(machine)}</b>, over the lab network.</p>`);

  return { element, show() { address.focus(); } };
}
