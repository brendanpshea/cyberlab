# CyberLab

Linux, networking and security labs on real virtual machines that run inside the browser.
There is no server: the site is a folder of static files.

- Each machine is Alpine Linux on [unkernel](https://github.com/pithings/unkernel), Linux compiled
  to WebAssembly, in its own web worker. Debian labs run on it too. Browsers too old for
  unkernel use [v86](https://github.com/copy/v86), an x86 emulator, which is several times slower.
- A virtual Ethernet switch joins the machines. Students can watch its traffic and download it
  as a `.pcap` file. Nothing reaches the internet.
- "Check" runs a script inside the machines, so labs grade the result and not the commands.

## Try it

```
npm install
npm run image      # downloads the machine images, about 600 MB in all
npm start
```

Then open http://127.0.0.1:8000.

## Write a lab

See [docs/writing-labs.md](docs/writing-labs.md). A lab is one YAML file, and
`node tools/test-lab.mjs NAME` tests it without a browser (on unkernel with Node 24.20 or newer,
otherwise on v86).

What is planned next, for which course, is in [docs/plan.md](docs/plan.md).

## Grading

Students press **Download report** and turn in the file. Open `grade.html` on the site (linked at
the bottom of the home page) to read a batch of reports and export a CSV.

The checks run on the student's computer, so reports are evidence and not proof. Edited files and
shared sessions are flagged, and each report lists the commands that were typed, but someone who
studies the code could forge one. For work that counts heavily, watch students finish in class.

## Moving work to another computer

A student's work is kept in the browser it was done in. Two files move it:

- **Export**, in a lab's top bar, downloads one `.cyberlab` file with the progress and the saved
  machines of that lab (about 6 MB for one machine). On the other computer, open the same lab and
  choose **Import the file you exported there** on its first page, then **Continue saved lab**.
- **Back up my progress**, on the home page, downloads a small file with the finished tasks of
  every lab, without machines. **Restore from a backup** reads it; for each lab, the copy with
  more tasks done is kept.

A file only opens under the name it was made with, and a changed file is refused. Saved machines
only open on the same machine image and engine; otherwise the lab page offers **Keep my progress,
start new machines**. A report made after an import says so, and `grade.html` shows it as a note.
The code is `site/js/transfer.js`; a server could later store the same two things.

## Publish on GitHub Pages

Push to a GitHub repository, then choose **Settings > Pages > Source: GitHub Actions**.
`.github/workflows/pages.yml` publishes the `site` folder on every push to `main`.

## Layout

| Folder | Contents |
|---|---|
| `site/` | The website. No build step. |
| `site/labs/` | The labs, and `index.yaml`, which lists the courses and their labs |
| `site/vm/` | The machine image, from a GitHub release: a snapshot (about 24 MB, downloaded at the start of a lab) and disk pieces (loaded when needed) |
| `site/vendor/` | Libraries copied by `npm run vendor` |
| `image/` | Recipe for the machine image |
| `tools/` | Local server, lab tester, image tools |
| `solutions/` | Answer keys for the lab tester. Not in git. |

## Change the machines

Edit `image/packages.txt` or `image/setup.sh`, then rebuild on Windows with WSL:

```
powershell -ExecutionPolicy Bypass -File image/build-all.ps1
```

Then upload the new image to a GitHub release (sign in once with `gh auth login`) and commit
`site/vm/image.json`, which tells the site which image to use:

```
node tools/image.mjs publish
```

Images are never committed. Delete a release only when no published version of the site uses it.

Building takes about five minutes. The first time, it also builds the machines' own Linux kernel
(`image/kernel.sh`), which takes about half an hour. That kernel and its lighter core tools start
programs about twice as fast as the stock ones.

Saved labs from the old image can no longer be opened, so do it between classes.

`node tools/test-files.mjs` checks the file editor's reading and writing on a real machine.

After a rebuild, `node tools/test-disk.mjs` checks the empty second disk and
`node tools/try-packages.mjs` tries the larger programs (OSPF, WireGuard, LVM, Suricata and others)
on real lab machines.

### The Debian machine

Labs with `image: debian` run Debian 12 with systemd and `apt`. Its recipe is in `image/debian/`. It
reuses the kernel from the Alpine image, so build that one first:

```
powershell -ExecutionPolicy Bypass -File image/debian/build-all.ps1
node tools/image.mjs publish debian
```

The second command uploads the image and writes `site/vm/debian.json`, which you commit. On Linux,
run the steps yourself as root (needs `debootstrap`, `extlinux` and `zstd`):

```
node tools/join-disk.mjs build/alpine/disk.img
bash image/debian/build.sh build/debian build/alpine/disk.img
node tools/split-disk.mjs build/debian/disk.img debian
node tools/make-snapshot.mjs debian
```

`node tools/debian-trial.mjs one` then times `systemctl`, `apt` and `ufw` on the new image.
