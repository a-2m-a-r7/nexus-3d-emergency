"""Create a reproducible allowlisted hand-in package without local credentials/data."""
from pathlib import Path
import hashlib
import json
import re
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'output/submission'
STAGE = DEST / 'NEXUS-3.0-Submission'
ARCHIVE = DEST / 'NEXUS-3.0-Submission.zip'
STAGE.mkdir(parents=True, exist_ok=True)
SKIP_DIRS = {'node_modules', 'build', 'data', 'test-results', 'playwright-report', '.git', '__pycache__'}
SKIP_SUFFIXES = {'.log', '.tsbuildinfo', '.db', '.db-wal', '.db-shm', '.pyc'}

def allowed(relative):
    return not any(part in SKIP_DIRS for part in relative.parts) and relative.suffix not in SKIP_SUFFIXES and not relative.name.startswith('.env')

for folder in ['backend', 'frontend', 'ai', 'scripts', 'docs']:
    for item in sorted((ROOT / folder).rglob('*')):
        relative = item.relative_to(ROOT)
        if item.is_file() and allowed(relative):
            target = STAGE / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(item, target)
for filename in ['README.md', 'SUBMISSION-README-AR.md', 'Start-NEXUS.cmd', '.env.example', '.gitignore', '.clang-format']:
    shutil.copy2(ROOT / filename, STAGE / filename)
(STAGE / 'runtime').mkdir(exist_ok=True)
shutil.copy2(ROOT / 'backend/build/Release/nexus_server.exe', STAGE / 'runtime/nexus_server.exe')
for name in ['NEXUS-3.0-Complete-Guide-AR.pdf', 'NEXUS-3.0-Complete-Guide-AR.html']:
    shutil.copy2(ROOT / 'output/pdf' / name, STAGE / name)
(STAGE / 'GitHub-Link.txt').write_text(
    'Public GitHub repository: https://github.com/a-2m-a-r7/nexus-3d-emergency\n'
    'Live demo: https://nexus-3d-emergency.vercel.app\n', encoding='utf-8')

# Never incorporate stale/foreign material into the ZIP: enumerate this same allowlist.
approved = []
for item in sorted(STAGE.rglob('*')):
    if not item.is_file() or item.name == 'MANIFEST-SHA256.json':
        continue
    relative = item.relative_to(STAGE)
    if relative.parts[0] == 'runtime' and relative.as_posix() != 'runtime/nexus_server.exe':
        continue
    if relative.name == '.env.example' or allowed(relative):
        if relative.name == '.env' or relative.suffix in SKIP_SUFFIXES:
            raise RuntimeError('Private/runtime file reached packaging: ' + str(relative))
        if item.suffix in {'.mjs', '.js', '.ts', '.tsx', '.json', '.md', '.txt', '.html', '.ps1', '.cmd'}:
            text = item.read_text(encoding='utf-8', errors='replace')
            if re.search(r'sk-(?:proj-)?[A-Za-z0-9_-]{40,}', text):
                raise RuntimeError('Credential-shaped value found in ' + str(relative))
        approved.append(item)
manifest = {'version': '3.0.0', 'preparedDate': '2026-11-19', 'platform': 'Windows x64',
            'files': {item.relative_to(STAGE).as_posix(): hashlib.sha256(item.read_bytes()).hexdigest() for item in approved}}
manifest_path = STAGE / 'MANIFEST-SHA256.json'
manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
with zipfile.ZipFile(ARCHIVE, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as bundle:
    for item in approved + [manifest_path]:
        bundle.write(item, 'NEXUS-3.0-Submission/' + item.relative_to(STAGE).as_posix())
with zipfile.ZipFile(ARCHIVE) as bundle:
    assert bundle.testzip() is None
    for filename, checksum in manifest['files'].items():
        assert hashlib.sha256(bundle.read('NEXUS-3.0-Submission/' + filename)).hexdigest() == checksum
    names = bundle.namelist()
    assert not any(name.endswith('/.env') or '/node_modules/' in name or name.endswith('.db') for name in names)
digest = hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()
(DEST / 'SHA256.txt').write_text(digest + '  ' + ARCHIVE.name + '\n', encoding='utf-8')
print(json.dumps({'archive': str(ARCHIVE), 'files': len(approved) + 1, 'bytes': ARCHIVE.stat().st_size,
                  'sha256': digest, 'credentialsExcluded': True, 'privateDatabaseExcluded': True}))
