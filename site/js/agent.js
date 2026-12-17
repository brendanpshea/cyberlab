// Talks to the labagent script inside a machine over serial port 1.
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64(text) {
  let binary = "";
  for (const byte of encoder.encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export function fromBase64(b64) {
  return decoder.decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
}

export class Agent {
  #send; #buffer = ""; #waiting = new Map(); #next = 1; #queue = Promise.resolve();

  constructor(send) { this.#send = send; }

  receive(bytes) {
    this.#buffer += decoder.decode(bytes);
    let end;
    while ((end = this.#buffer.indexOf("\n")) >= 0) {
      const line = this.#buffer.slice(0, end);
      this.#buffer = this.#buffer.slice(end + 1);
      const start = line.lastIndexOf("\x1e");
      if (start < 0) continue;
      const [id, code, output = ""] = line.slice(start + 1).trim().split(" ");
      const resolve = this.#waiting.get(id);
      this.#waiting.delete(id);
      resolve?.({ code: Number(code), output: fromBase64(output) });
    }
  }

  // Runs a bash script as root. Resolves to {code, output}; code 124 means it timed out.
  run(script, timeout = 20) {
    const job = this.#queue.then(() => new Promise((resolve) => {
      const id = String(this.#next++);
      // The machine may be powered off or rebooting, so never wait forever.
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        resolve({ code: 124, output: "The machine did not answer. It may be rebooting or powered off.", noReply: true });
      }, (timeout + 10) * 1000);
      this.#waiting.set(id, (result) => { clearTimeout(timer); resolve(result); });
      this.#send(encoder.encode(`\n${id} ${timeout} ${toBase64(script)}\n`));
    }));
    this.#queue = job;
    return job;
  }
}
