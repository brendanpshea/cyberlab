# Writing labs

A lab is one file, `site/labs/NAME.yaml`. To show it to students, add `NAME` to a course's
`labs` list in `site/labs/index.yaml`. The list is in teaching order, and a lab may appear in more
than one course. Write `{ lab: NAME, week: 3 }` instead of `NAME` to show a week number.
`site/labs/first-network.yaml` is a good one to copy.

```yaml
title: Short title
course: Networking            # the subject: Linux, Networking or Security
level: Beginner               # Beginner, Intermediate or Advanced
minutes: 30
summary: One sentence for the home page.

vars:                         # values that differ between students, used as {{name}} anywhere below
  port: { min: 8000, max: 8999 }
  user: { pick: [alice, bob, carol] }
  flag: { token: 8 }          # 8 random hex digits
                              # numbers also work as {{port+1}} and {{port-1}}
                              # put quotes around one-line values that contain {{ }}

image: debian                 # optional: the system every machine runs; Alpine if missing

machines:                     # 1 to 4 machines, shown as tabs in this order
  server: { ip: 10.0.0.10/24 }
  client:
    ip: none                  # an address, none (student sets it up) or dhcp
    gateway: 10.0.0.1
    dns: 10.0.0.10
    setup: |                  # bash, runs as root before the student starts; any error is reported
      echo secret > /root/notes.txt
  router:
    networks: { lan: 10.0.1.1/24, wan: 10.0.2.1/24 }   # several cards: eth0, then eth1
    forward: true             # turn on IP forwarding

hosts: false                  # optional: do not put the machines' names in /etc/hosts
hubs: [lan]                   # optional: this network shows every frame to every machine
traffic: true                 # optional: Network traffic gets its own button at the top (otherwise it is in the More menu)
cables: true                  # optional: a Cables button lets the student unplug any network card
browser: true                 # optional: a Web browser button (see "Web browser" below)
# a machine may have  windows: true  for Windows-style network commands (see "Windows commands")

intro: |                      # Markdown, shown above the tasks
tasks:
  - title: Short name
    text: |                   # Markdown: what to achieve
    hint: Optional Markdown, hidden until the student asks.
    points: 2                 # optional, 1 if missing
    check:                    # one check, or a list that must all pass
      on: client              # the machine that runs the check, as root, with bash
      run: |
        ping -c1 -W3 10.0.0.10 >/dev/null || { echo "The client cannot reach the server."; exit 1; }
      timeout: 20             # optional, seconds
  - title: Explain it
    text: Markdown
    questions:                # written questions, instead of a check or as well as one
      - ask: Which port did the scan find open?      # Markdown; {{name}} values work
        answer: "{{port}}"    # short answer, checked automatically (case and spaces ignored);
                              # a list accepts any of its values; match: REGEX checks a pattern
      - ask: Which layer does ARP belong to?
        choices: [Physical, Data link, Network]      # multiple choice, checked automatically
        answer: Data link     # a list here means "choose all that apply"
      - ask: Why did the second rule never match?    # no answer: written, read by the teacher
        lines: 4              # size of the box
```

**When setup runs:** often before the student presses **Start lab**. If the browser knows the
student's name and has no saved machines for the lab, the page sets up new machines while its form is
still open, and keeps them for up to 10 minutes. So do not count time from the setup: something that
must happen once, soon after the student starts, does not work. Repeat it instead (`while sleep 20`).
Setup is also most of the waiting: `bash` loops and starting `python3` are slow here (0.1 ms for one
step of a loop, 0.2 to 0.4 s for Python), while `awk` and `ip -batch` are quick.

A task with questions passes when its checks pass, every checked answer is right, and every written
answer is filled in. Answers go into the report, and the report reader marks written ones "read
this", so the teacher can take points back. The answers are in the public lab file, like the checks.

**Devices:** a lab can show the screens of devices, such as a pump or a door lock, in a panel above
the terminals. Give the device a machine with `terminal: false`, so students cannot type on it, and
list its screen. A normal machine can have a screen too.

```yaml
machines:
  lock:
    ip: 10.0.0.20/24
    terminal: false           # no tab: a device, not a computer the student sits at
    setup: |                  # starts a program that keeps /run/screen.json up to date
panel:
  - on: lock
    title: Front door
    read: cat /run/screen.json    # runs as root about once a second and prints the screen
    buttons:                      # optional; each runs a command as root on that machine
      - { label: Press the bell, run: echo bell > /run/button }
```

A screen is one JSON object: `{"level": "ok", "headline": "Locked", "fields": [["Battery", "80%"]],
"note": "Last opened 09:14"}`. `level` is `ok`, `warning`, `alarm` or `off` and sets the colour, so
say the same in the headline. `"quiet": true` stops the sound of an alarm that was silenced. Write the file elsewhere and `mv` it into place, so that it is never
read half written. The page does not use the lab network for this, so it never shows in a capture. Do
not redraw what has not changed: a screen reader reads out each new headline.

**Windows commands:** a machine with `windows: true` (Alpine machines only) gives the student
the Windows network commands, which print this machine's real state in the Windows layout:

| Command | Forms that work |
|---|---|
| `ipconfig` | plain, `/all`, `/release`, `/renew` (uses the DHCP client), `/flushdns`, `/displaydns` (shows the hosts file) |
| `ping` | `-n COUNT`, `-t` (until Ctrl+C), `-l SIZE`, `-w MILLISECONDS`; four pings by default; `-c` gives a message that points to `-n` |
| `tracert` | `-d`, `-h HOPS` |
| `nslookup` | `NAME` or `ADDRESS`, with an optional server; no interactive mode |
| `arp` | `-a`, `-d [ADDRESS]`, `-s ADDRESS MAC` |
| `netstat` | `-a`, `-n`, `-o` in any mix, and `-r` |
| `route` | `print`, `add NET mask MASK GATEWAY`, `delete NET` |
| `getmac`, `cls` | |
| `netsh` | `interface show interface`; `interface ip show config` and `show dns`; `interface ip set address "Ethernet" static ADDRESS MASK [GATEWAY]` or `dhcp`; `interface ip set dns "Ethernet" static ADDRESS` |

Cards are called "Ethernet", "Ethernet 2" and so on (`eth0`, `eth1`). Names work in capitals too
(`IPCONFIG`), and an unknown command gives the Windows "is not recognized" message. It is still a
Linux machine: the prompt, the folders and every other command are Linux, so say so in the intro.
The commands are on the student's path only (`/opt/windows/bin`), so **setup scripts and checks,
which run as root, keep the Linux `ping`, `arp`, `route`, `netstat` and `nslookup`**; a check that
must run a Windows command uses `su - student -c 'bash -l -c "ipconfig"'`. On such a machine the
student reaches the Linux form with the full path, for example `/bin/ping`. The code is
`site/js/windows-tools.js`.

**Web browser:** with `browser: true` the lab shows a **Web browser** button. It opens a small
browser beside the terminal, one per machine, for that terminal's machine. Each
page is fetched with `curl` as `student` **inside that machine**, so the request is real lab
traffic: it uses the machine's routes, DNS, hosts file and trusted certificates, and it shows up
in Network traffic and in the server's log. The panel has an address bar, Back, Forward and Reload, a badge ("Not
secure", "Secure" or "Certificate error"; a click shows the certificate), a **Page source** button
and a status line (status code, size, server address, redirects). Links and forms (GET and POST)
work, cookies are kept in `/tmp/.browser/cookies` on the machine until **Clear cookies**, and
style sheets, scripts and up to 16 images of a page are loaded the same way. Certificate faults
give a warning page that names the fault, with "Show the certificate" and "Go on anyway (not
safe)"; a refused port, an unknown name or a timeout gives a plain notice.

Scripts in a page run, so a cross-site scripting attack shows. `document.cookie` gives the
machine's cookies for that site, except HttpOnly ones (scripts cannot set cookies). A request a
script makes with `fetch`, `XMLHttpRequest`, `navigator.sendBeacon` or `new Image().src` goes out
through the machine as real lab traffic, with the cookies, so a script can send a stolen cookie
to a listener on another machine; the status line then names the address the script asked for
(at most 30 such requests per page).

Limits to know when you write a lab for it: a script cannot move the page to another address;
only clicks on links and form sends load a new page. Headers that real browsers enforce (a
Content-Security-Policy, CORS, SameSite) are not enforced. A page is cut after about 1.2 MB.
There are no file uploads, frames inside
pages, or HTTP sign-in boxes. Checks cannot see what the student did in the browser, except
through what it leaves behind (the server's log, the cookie file), so keep asking for a command
or a saved file where you need proof. Teach the button in the intro, as you would **Edit file**.

**Cables:** with `cables: true` the lab shows a **Cables** button with one box per network card.
Unticking one cuts that card off the switch: the machine still thinks its link is up, as with a
cable cut further along, so routing protocols notice only when their timers run out. Which cables
are unplugged is kept with the student's progress.

**Catch-up steps** (for long labs): with `catchup` on every task, a student can go on at the next
task on new machines, for example on another computer or after breaking one. The site then does the
tasks that the student has already passed, before the terminals open.

```yaml
tasks:
  - title: Trust the CA
    text: ...
    check: ...
    catchup:                 # [] when the task leaves nothing on the machines
      - on: client           # runs as student, like a step of an answer key; may have as: root, timeout: 120
        run: curl -sS -o ca.crt http://ca/ca.crt
```

- The steps of a task may only need earlier tasks that its check also needs. Students can pass
  tasks out of order.
- The student gets example answers, not their own files, and the page says so. Reports name the
  tasks that the site did again.
- The answer key can use the same steps: `- { catchup: 3 }`. The lab tester starts new machines after
  each number of finished tasks, and checks that these pass and that the next task still works.
- `https-certificates` is the first lab with them.

## The lab page

Name the buttons as they are on the page. The code is `site/js/workspace.js`.

- One terminal, with a tab for each machine above it. Each machine has its own colour.
- **Second view** shows two terminals side by side, with a list above each to choose the machine.
  With the same machine on both sides they are called **Terminal 1** and **Terminal 2**. Name
  machines, not terminal numbers, when the two are different machines.
- **Edit file** and **Web browser** open beside the terminal, for its machine. **Close editor**
  brings back what was there.
- The **More** menu has Network traffic, a restart for each machine, Export, **Catch me up** (labs with catch-up steps) and Start over. Set
  `traffic: true` when the lab text sends students to the traffic viewer.
- Each command box has a **Copy** button. Nothing on the page types or runs a command.
  Start a block with ```` ```text ```` when it is a drawing or what a program prints: no button then.
- Windows up to 860 pixels wide (phones, or a laptop zoomed to 200%) show one part at a time, with
  the tabs Instructions and Terminal. There is no Second view there: **Terminal 1** and
  **Terminal 2** are buttons above the terminal.
- A yellow dot marks a machine or terminal that is out of sight and still runs a program.
- Keys: F6 and Shift+F6 go around the parts of the page, F8 goes to the next machine.

## What the directions must do

**A lab teaches everything it asks the student to do.** Something counts as taught only if this
lab's `intro` or a task's `text` explains it, or an earlier lab in the same course did. Students in
Networking and Security have not taken the Linux course.

- **Hints are not teaching.** A student must be able to finish every task without opening a hint.
  The hint is a second nudge for someone who is still stuck.
- **Task text says what and why, then how.** Name the command, say what it does, and give one
  example that is not the answer (another file, another value). Explain each option you use. Leave
  the thinking (which value, which file, which rule) to the student.
- **The first lab of each course has a "Before you start" part** in its intro: the terminal and its
  prompt, that you click in it before typing, the machine tabs and **Second view**, `sudo`, the home folder, `cd`, `ls`,
  `cat`, `echo TEXT > FILE` and `>>`, the **Edit file** button, `Ctrl+C`, and placeholders. Later labs
  give a one-clause reminder at first use.
- **Editing files:** point to the **Edit file** button (with "Use sudo" for system files). If you
  mention `nano`, give its keys (`Ctrl+O` then Enter saves, `Ctrl+X` leaves). Never leave a student
  in `vi`: for cron, use `sudo EDITOR=nano crontab -e`.
- **Define each technical term** in one plain sentence at first use in the course.
- **Placeholders are in CAPITALS**, and never look like a value the student could take for their own.
- **Lockout risks** (a firewall, turning off password logins): the task text itself says to test a
  new login from another machine (with **Second view**) while the one that works stays open.
- **Say exactly** which machine, which folder, which file name, and the format of an answer file.
- Use short, plain sentences. Many readers use English as a second language.
- **Use layout, not dense paragraphs.** Start a task with one or two sentences that say what to
  achieve, as one plain paragraph: the page puts that first paragraph in a tinted box, apart from
  the explanation below it. Steps done in order are a numbered list. Several commands or options are a bullet list
  or a small table. A command the student types or adapts gets its own code block. A warning is
  its own paragraph that starts with **Warning:** or **Careful:**. What to hand in is a last line
  that starts with **Save your answer:**. Keep short paragraphs for ideas, and do not over-format:
  no headings inside a task, no table for two items.

Simulated learners at three levels read all the labs in December 2026; these rules come from what
threw them off.

## What a check should do

- **Exit code 0 means passed.** On failure the last line of output is shown to the student, so
  print one sentence that says what is still wrong without giving away the answer.
- **Check the result, not the commands.** Any correct solution should pass.
- **Check from where it matters.** Test a firewall rule from another machine, and test that the
  traffic that should still work does work.
- **A task must not pass before the student has done anything.**
- Earlier tasks must still pass when the lab is finished.
- Checks must not change anything on the machine.
- Give network commands a time limit (`curl -m 8`, `ping -W3`, `nc -w3`).

## What the machines have

Alpine Linux for 64-bit ARM on the unkernel engine, with a custom kernel, 128 MB of memory, OpenRC services (`rc-service`, `rc-update`), no internet.
The student signs in as `student` (password `student`) with passwordless `sudo`. The installed
programs are in `image/packages.txt`. `apk add` can install the ones in `image/repo-packages.txt`.

A lab with `image: debian` gets Debian 13 instead: systemd (`systemctl`, `journalctl`), `apt`, `ufw`
and the same `student` account. Its programs are in `image/debian/packages.txt`, and `apt install`
can install the ones in `image/debian/repo-packages.txt` from a repository on the disk.
All machines in one lab run the same system. Use Debian only when the lab is about `apt`, systemd
or other things Alpine does not have.

Every machine also has an empty 128 MB second disk, `/dev/sdb`, for labs about partitions, file
systems, LVM, RAID and encryption. What a student puts on it is kept in saved work. Tools for it:
`parted`, `sfdisk`, `lvm2`, `mdadm`, `cryptsetup`, `quota-tools`. Other programs added for planned
labs: `git`, `frr` (OSPF), `rsyslog`, `net-snmp`, `iperf3`, `wireguard-tools`, `php84` with SQLite,
`suricata`, `nping`, `sleuthkit` and `testdisk`. `docs/plan.md` lists how long each takes and what
to avoid, and `tools/try-packages.mjs` has a working example of each.

Images built after December 18 also have `podman` for real containers. It is slow to start and has
no container network of its own, so read the Podman section of `docs/plan.md` before using it.

Students can edit files in a terminal (`nano`, `vim`) or with the **Edit file** button on the lab
page, which opens a file on that machine in a text box beside the terminal. It acts as `student` and has a
"Use sudo" switch, so tasks about permissions still mean something. Write tasks so that either way
works: say which file to change, not which editor to use.

The machines are slower than a real computer. Avoid RSA keys, large
hashes and full `nmap -p-` scans, and use `httpd`, `nginx`, `nc` or `socat` for servers, and
`bash` or `awk` in checks. Also
give a service a moment after a reload before a check reads from it.

## Testing

Write `solutions/NAME.yaml`, one list of steps per task. Steps run as `student` (or `as: root`),
and `{{name}}` values work there too:

```yaml
- - { on: client, run: "sudo ip addr add 10.0.0.5/24 dev eth0" }
- []                          # nothing more to do for task 2
- - { unplug: "router1 eth1" }                 # or plug: ... (labs with cables: true)
  - { answers: ["{{port}}", Data link, "Because ..."] }   # one per question, in order
```

Then run the lab without a browser. Every task must fail at first and pass once it is solved:

```
node tools/test-lab.mjs NAME
node tools/test-lab.mjs NAME --seed "another student"
node tools/test-lab.mjs NAME --shell client "ip addr"     # look inside a machine after setup
node tools/test-lab.mjs --all                             # every lab in index.yaml
```

The test needs Node 24.20 or newer.

Students can have a lab half done when you change it. Their finished tasks are matched to the new
version by task title, so keep the title of a task that did not really change.

Everything in the repository is public, including the checks and the answer keys in `solutions/`.
This is on purpose: a student who wants to cheat has easier ways, and public keys let anyone test
the labs. Commit a lab's key together with the lab.
