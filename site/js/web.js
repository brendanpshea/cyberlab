// Fetches web addresses from inside a machine for the web browser panel, with curl, as the
// student. The requests are real traffic on the lab network; nothing reaches the internet.
import { toBase64 } from "./agent.js";
import { asStudent } from "./files.js";

const PIECE = 40000;          // the agent returns at most 64 KB of output
export const MAX_BYTES = 1200000;
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const shell = (text) => `"$(printf %s '${toBase64(text)}' | base64 -d)"`;

// request: {url, method: "get" | "post", data, type, insecure, referer}
// Resolves to {code, status, statusLine, type, size, ip, location, error, body: Uint8Array, cut}
//   code: curl's exit code (0 is success; 6 name not found, 7 nothing answered, 28 too slow,
//   60 certificate not accepted). status: the HTTP status, 0 when there was no answer.
export async function fetchPage(agent, { url, method = "get", data = "", type = "application/x-www-form-urlencoded", insecure = false, referer = "", wait = 20 }) {
  const { code, output } = await asStudent(agent, `d=/tmp/.browser; mkdir -p $d; chmod 700 $d; rm -f $d/body $d/head; : > $d/body
args=(-sS --globoff -m ${Number(wait) || 20} --max-filesize ${MAX_BYTES} -A 'Mozilla/5.0 (CyberLab browser)' -b $d/cookies -c $d/cookies -D $d/head -o $d/body)
${insecure ? "args+=(-k)" : ""}
${referer ? `args+=(-e ${shell(referer)})` : ""}
${method === "post" ? `printf %s '${toBase64(data)}' | base64 -d > $d/post; args+=(--data-binary @$d/post -H ${shell(`Content-Type: ${type}`)})` : ""}
out=$(curl "\${args[@]}" -w '%{http_code}|%{size_download}|%{remote_ip}|%{content_type}' ${shell(url)} 2>$d/err); rc=$?
echo "RESULT $rc|$out"
echo "ERROR $(tr '\\n' ' ' < $d/err | cut -c1-300)"
echo "STATUS $(grep -a '^HTTP/' $d/head 2>/dev/null | tail -1 | tr -d '\\r')"
echo "LOCATION $(grep -ai '^location:' $d/head 2>/dev/null | tail -1 | cut -d' ' -f2- | tr -d '\\r')"
head -c ${PIECE} $d/body | base64 -w0`, false, 40);
  const lines = output.split("\n");
  const find = (word) => (lines.find((l) => l.startsWith(word + " ")) ?? "").slice(word.length + 1).trim();
  const result = find("RESULT");
  if (!result) return { code: code === 124 ? 28 : 1, status: 0, error: code === 124 ? "The machine did not answer." : "The request could not be made. Is the machine running?", body: new Uint8Array() };
  const [rc, status, size, ip, ...kind] = result.split("|");
  const page = {
    code: Number(rc), status: Number(status) || 0, size: Number(size) || 0, ip, type: kind.join("|").toLowerCase(),
    error: find("ERROR").replace(/^curl: \(\d+\) /, "").replace(/\s*More details here:.*$/, ""), statusLine: find("STATUS"), location: find("LOCATION"), cut: false,
  };
  const pieces = [bytes((lines[lines.findIndex((l) => l.startsWith("LOCATION")) + 1] ?? "").trim())];
  for (let got = pieces[0].length; got < page.size && pieces.at(-1).length === PIECE; got += pieces.at(-1).length) {
    if (got >= MAX_BYTES) { page.cut = true; break; }
    const more = await asStudent(agent, `tail -c +${got + 1} /tmp/.browser/body | head -c ${PIECE} | base64 -w0`, false, 20);
    if (more.code !== 0 || !more.output.trim()) break;
    pieces.push(bytes(more.output.trim()));
  }
  page.body = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pieces) { page.body.set(p, at); at += p.length; }
  return page;
}

// The cookies the browser holds for a host, as "a=1; b=2" (for scripts in the page).
export async function cookiesFor(agent, host) {
  const { output } = await asStudent(agent, `awk -F'\\t' -v h=${shell(host)} '$1 !~ /^#HttpOnly_/ && $1 !~ /^#/ && NF >= 7 { d = $1; sub(/^\\./, "", d); if (h == d || substr(h, length(h) - length(d)) == "." d) printf "%s=%s; ", $6, $7 }' /tmp/.browser/cookies 2>/dev/null`, false, 10);
  return output.trim().replace(/;$/, "");
}

// What the server's certificate says, as text, or "" when there is none.
export async function certificate(agent, host, port) {
  const target = shell(`${host}:${port}`);
  const { output } = await asStudent(agent, `echo | timeout 8 openssl s_client -connect ${target} -servername ${shell(host)} 2>/dev/null | openssl x509 -noout -subject -issuer -startdate -enddate -ext subjectAltName 2>/dev/null`, false, 15);
  return output.trim();
}

export async function clearCookies(agent) { await asStudent(agent, "rm -f /tmp/.browser/cookies", false, 10); }
