# Rebuilds the Debian machine image from Windows, using WSL for the Linux part.
# Build the Alpine image first (image/build-all.ps1) or download it (npm run image):
# the Debian image copies its kernel from the Alpine one.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "../..")
$repo = (wsl wslpath -a ((Get-Location).Path -replace '\\', '/')).Trim()
New-Item -ItemType Directory -Force build | Out-Null
node tools/join-disk.mjs build/alpine.img
if ($LASTEXITCODE) { throw "Putting the Alpine disk together failed" }
wsl -u root -- bash -c "command -v debootstrap extlinux >/dev/null || (apt-get update -q && apt-get install -y -q debootstrap debian-archive-keyring extlinux)"
if ($LASTEXITCODE) { throw "Installing the build tools failed" }
wsl -u root -- bash -c "cp --sparse=always '$repo/build/alpine.img' /var/tmp/cyberlab-alpine.img && bash '$repo/image/debian/build.sh' /var/tmp/cyberlab-debian /var/tmp/cyberlab-alpine.img && cp --sparse=always /var/tmp/cyberlab-debian/disk.img '$repo/build/debian.img' && rm -r /var/tmp/cyberlab-debian /var/tmp/cyberlab-alpine.img"
if ($LASTEXITCODE) { throw "Image build failed" }
node tools/split-disk.mjs build/debian.img debian
if ($LASTEXITCODE) { throw "Splitting the disk failed" }
node tools/make-snapshot.mjs debian
if ($LASTEXITCODE) { throw "Making the snapshot failed" }
Remove-Item build/debian.img, build/alpine.img
