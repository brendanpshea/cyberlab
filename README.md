# CyberLab

Linux, networking and security labs on real virtual machines that run inside the browser.
There is no server: the site is a folder of static files.

Created and maintained by Brendan Shea.

- Each machine is Alpine Linux on [unkernel](https://github.com/pithings/unkernel), Linux compiled
  to WebAssembly, in its own web worker. Debian labs run on it too.
  It needs Chrome or Edge 137, Firefox 153, Safari 27, or newer. An older browser shows a note
  that says so.
- A virtual Ethernet switch joins the machines. Students can watch its traffic and download it
  as a `.pcap` file. Nothing reaches the internet.
- "Check" runs a script inside the machines, so labs grade the result and not the commands.

## Try it

```
npm install
npm run image      # downloads the machine images, about 370 MB in all
npm start
```

Then open http://127.0.0.1:8000.

## Write a lab

See [docs/writing-labs.md](docs/writing-labs.md). A lab is one YAML file, and
`node tools/test-lab.mjs NAME` tests it without a browser (this needs Node 24.20 or newer).

What is planned next, for which course, is in [docs/plan.md](docs/plan.md).

## Grading

Students press **Download report** and turn in the file. Open `grade.html` on the site (linked at
the bottom of the home page) to read a batch of reports and export a CSV.

The checks run on the student's computer, so reports are evidence and not proof. Edited files and
shared sessions are flagged, and each report lists the commands that were typed, but someone who
studies the code could forge one. For work that counts heavily, watch students finish in class.

## Accounts

Students may sign in with Google to have their finished tasks and answers on every computer. The setup,
the database rules and what is stored are in [docs/accounts.md](docs/accounts.md).

## Moving work to another computer

Without an account, a student's work is kept in the browser it was done in. The machines always
are. Two files move it:

- **Export**, in a lab's top bar, downloads one `.cyberlab` file with the progress and the saved
  machines of that lab (about 6 MB for one machine). On the other computer, open the same lab and
  choose **Import the file you exported there** on its first page, then **Continue saved lab**.
- **Back up my progress**, on the home page, downloads a small file with the finished tasks of
  every lab, without machines. **Restore from a backup** reads it; for each lab, the copy with
  more tasks done is kept.

A file only opens under the name it was made with, and a changed file is refused. Saved machines
only open on the same machine image and engine; otherwise the lab page offers **Keep my progress,
start new machines**. A report made after an import says so, and `grade.html` shows it as a note.
The code is `site/js/transfer.js`.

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
| `solutions/` | Answer keys. The lab tester and **Catch me up** run them. Public, like the checks. |

## Change the machines

The programs are listed in `image/packages.txt` (Alpine) and `image/debian/packages.txt` (Debian).
How to build, test and publish both images is in [tools/unkernel/README.md](tools/unkernel/README.md).
In short, after a build:

```
node tools/image.mjs publish unkernel          # or unkernel-debian; needs: gh auth login
node tools/first-pieces.mjs                    # which pieces the page fetches early
```

Then commit `site/vm/unkernel.json` or `site/vm/unkernel-debian.json`, which tell the site which
images to use. Images are never committed. Delete a release only when no published version of the
site uses it.

Saved labs from the old image can no longer be opened, so do it between classes.

`node tools/test-files.mjs` checks the file editor's reading and writing on a real machine.

After a rebuild,
`node tools/try-packages.mjs` tries the larger programs (OSPF, WireGuard, LVM, Suricata and others)
on real lab machines.

### The older v86 machines

Until December 2026 the site ran on [v86](https://github.com/copy/v86), an x86 emulator. The site no
longer contains it. The tools can still use it, to compare the engines: `node tools/image.mjs get v86`
downloads its images to `build/v86` (about 530 MB), and `--engine v86` makes the lab tester use
them. The recipes are `image/build-all.ps1` and `image/debian/build-all.ps1`, which write
`tools/v86/alpine.json` and `tools/v86/debian.json`. `node tools/test-disk.mjs` checks their second disk.
