# Builds resources/pmd3/pmd3.exe (PyInstaller onedir) so the app needs no Python on the user's machine.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
python -m pip install -r requirements.txt
if ($LASTEXITCODE) { throw 'pip failed' }
pyinstaller --noconfirm --clean --onedir --name pmd3 --collect-all pymobiledevice3 --collect-all pmd_pytcp --distpath ../resources --workpath ../build-pmd3 --specpath ../build-pmd3 entry.py
if ($LASTEXITCODE) { throw 'pyinstaller failed' }
$out = Join-Path $PSScriptRoot '../resources/pmd3/pmd3.exe'
if (-not (Test-Path $out)) { throw "missing $out" }
& $out usbmux list --simple
if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 1) { throw "pmd3.exe smoke test failed ($LASTEXITCODE)" }
