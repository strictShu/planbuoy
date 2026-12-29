"""Build an instrumented copy of the current desktop app. Run after npm run build on macOS."""
from pathlib import Path
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
import time

root = Path(__file__).resolve().parents[1]


def run(*args):
    return json.loads(subprocess.check_output([exe, *args], env=env, timeout=14))


def observe(name):
    path = temp / (name + '.json')
    for _ in range(120):
        if path.exists():
            data = json.loads(path.read_text())
            print(name, data, flush=True)
            return data
        assert app.poll() is None
        time.sleep(.1)
    raise TimeoutError(name)


def report(status, note):
    before = run('resume')
    return run('report', '--version', str(before['version']), '--task', 'test-B4',
               '--agent', 'Codex', '--status', status, '--note', note,
               '--next', '核对菜单栏的提醒数量，点击主线返回 B4 任务详情。')


with tempfile.TemporaryDirectory(dir='/tmp') as folder:
    temp = Path(folder)
    for pattern in ['*.go', 'go.mod', 'go.sum']:
        for f in root.glob(pattern):
            shutil.copy(f, temp)
    shutil.copytree(root/'dist', temp/'dist')
    shutil.copytree(root/'testdata', temp/'testdata')
    source = (root/'status_darwin.m').read_text()
    probe = (root/'tests/menu_probe.inc').read_text()
    source = source.replace('void pbStart(void)', probe + '\nvoid pbStart(void)')
    for value in ['pending', 'snapshot']:
        key = 'controller.state=' + value + ';'
        assert source.count(key) == 1
        source = source.replace(key, key + ' observeUpdate();')
    (temp/'status_darwin.m').write_text(source)
    exe = temp/'PlanBuoy'
    subprocess.run(['go', 'build', '-tags', 'production', '-trimpath', '-ldflags', '-extldflags=-mmacosx-version-min=13.0', '-o', exe, '.'], cwd=temp, check=True)
    env = {**os.environ, 'PLANBUOY_TEST_DIR': folder}
    task = dict(id='test-B4', title='验证等待人工确认时的菜单栏提示', status='进行中',
                agent='Codex', project='PlanBuoy', deps=[], modules=['菜单栏'], date=1, next='', note='')
    plan = dict(id='dev', project='PlanBuoy', title='首版研发', goal='恢复开发断点', start='B',
                cursor=task['id'], phases=[dict(code='B', title='接续', steps=[
                    dict(code='B4', title=task['title'], priority='P1', taskId=task['id'])])])
    tasks = [task] + [dict(task, id=key, status='待办', agent='未指派', title=title)
                      for key, title in [('C1','独立保存任务与验收证据'),('C2','让 MCP 和 CLI 共享进度')]]
    state = dict(allowCLI=True, tasks=tasks, projects=['PlanBuoy'], modules={'PlanBuoy':['菜单栏']},
                 links={'PlanBuoy':[]}, logs=[], plans=[plan], focus=task['id'], theme='system')
    db = sqlite3.connect(temp/'planbuoy.db')
    db.execute('create table workspace (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL)')
    db.execute('insert into workspace values (1,1,?)', (json.dumps(state),))
    db.commit()
    db.close()
    app = subprocess.Popen([exe], env=env)
    try:
        idle = observe('1')
        report('等我确认', '首次交付')
        first = observe('2')
        report('等我确认', '补充验证结果')
        repeat = observe('3')
        opened = observe('open')
        route = (temp/'route').read_text()
        print('target', route)
        if os.getenv('PB_PREVIEWS'):
            for img in temp.glob('*.png'):
                shutil.copy(img, Path(os.environ['PB_PREVIEWS'])/img.name)
        assert (temp/'single').read_text() == 'review test-B4'
        app.terminate()
        app.wait(timeout=5)
        for name in ['1.json', '2.json']:
            (temp/name).unlink()
        app = subprocess.Popen([exe], env=env)
        restored = observe('1')
        assert restored['title'] == '1' and restored['count'] == 1 and not restored['visible']
        assert run('resume')['note'] == '补充验证结果'
        report('进行中', '继续工作')
        cleared = observe('2')
        for view in [idle, first, repeat]:
            assert not any(view[k] for k in ['visible','panel','active','activated','key']), view
        assert first['count'] == repeat['count'] == 1
        assert first['title'] == repeat['title'] == '1'
        assert '等我确认' in first['tip']
        assert first['width'] == repeat['width'] > idle['width']
        assert route == 'task test-B4'
        assert opened['visible'] and opened['key'] and not opened['panel'] and opened['title']=='1'
        assert idle['title']==cleared['title']=='' and cleared['count']==0
        print('PASS hidden, repeat, no activation, task, restart, clear')
    finally:
        app.terminate()
        app.wait(timeout=5)
