from pathlib import Path
import re
import subprocess

root = Path(__file__).parent / 'thread-review-20270101'
for name in (
    'docs/superpowers/plans/2026-12-31-workspace-consistency-revamp.md',
    'docs/superpowers/specs/2026-12-31-workspace-consistency-design.md',
):
    (root / name).write_bytes(subprocess.check_output(['git', 'show', f'HEAD:{name}'], cwd=root))

conflict = re.compile(r'^<<<<<<< HEAD\n(.*?)^=======\n(.*?)^>>>>>>> [^\n]+\n', re.M | re.S)
for name in ('MEMORY/CHANGELOG.md', 'MEMORY/MEMORY-INDEX.md', 'TASKS/PROGRESS.md'):
    path = root / name
    def resolve(match):
        current, incoming = match.groups()
        if name == 'MEMORY/MEMORY-INDEX.md':
            incoming = incoming.split('\n- [Workspace consistency revamp plan')[0].rstrip() + '\n'
        if name == 'TASKS/PROGRESS.md':
            incoming = incoming.split('### Workspace consistency revamp')[0].rstrip() + '\n'
        return incoming.rstrip() + '\n\n' + current.rstrip() + '\n'
    content, count = conflict.subn(resolve, path.read_text(encoding='utf-8'))
    if count != 1 or re.search(r'^(?:<<<<<<<|=======|>>>>>>>)', content, re.M):
        raise RuntimeError(f'Unexpected conflicts in {name}: {count}')
    path.write_text(content, encoding='utf-8', newline='\n')
print('Resolved five documentation conflicts, preserving current workspace state and PDF history.')
