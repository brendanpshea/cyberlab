# Rebuilds the machine image from Windows, using WSL for the Linux part.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$repo = (wsl wslpath -a ((Get-Location).Path -replace '\\', '/')).Trim()
New-Item -ItemType Directory -Force build | Out-Null
# The kernel takes about half an hour, so it is kept. Delete this folder in WSL to rebuild it.
$kernel = "/var/lib/cyberlab-kernel"
wsl -u root -- bash -c "[ -f $kernel/vmlinuz ] || bash '$repo/image/kernel.sh' $kernel"
if ($LASTEXITCODE) { throw "Kernel build failed" }
wsl -u root -- bash -c "bash '$repo/image/build.sh' /var/tmp/cyberlab-out $kernel && cp --sparse=always /var/tmp/cyberlab-out/disk.img '$repo/build/' && rm -r /var/tmp/cyberlab-out"
if ($LASTEXITCODE) { throw "Image build failed" }
node tools/split-disk.mjs build/disk.img
if ($LASTEXITCODE) { throw "Splitting the disk failed" }
node tools/make-snapshot.mjs
if ($LASTEXITCODE) { throw "Making the snapshot failed" }
Remove-Item build/disk.img
