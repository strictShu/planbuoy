"""End-to-end report/resume checks against an isolated desktop process (macOS)."""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path

binary = Path(sys.argv[1]).resolve()
assert binary.is_file()


def run(*args, error=None):
    r = subprocess.run([binary, *args], capture_output=True, text=True, timeout=14, env=env)
    if error:
        assert r.returncode and error in r.stderr, r
        return
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def launch():
    process = subprocess.Popen([binary], env=env)
    try:
        for _ in range(50):
            assert process.poll() is None
            time.sleep(.1)
            if (Path(folder)/'agent.sock').exists():
                try:
                    return process, run('resume')
                except AssertionError:
                    continue
        raise RuntimeError('Client did not become ready')
    except BaseException:
        process.terminate()
        process.wait(timeout=5)
        raise


def report(base, *args, error=None):
    return run('report', '--version', str(base['version']), '--task', base['task'],
               '--status', '等我确认', '--agent', 'Test', '--note', '断点测试', '--next', '核对版本',
               '--module', '任务与断点', *args, error=error)


with tempfile.TemporaryDirectory(dir='/tmp') as folder:
    env = {**os.environ, 'PLANBUOY_TEST_DIR': folder}
    task = dict(id='test-B3', title='验证版本证据', status='进行中', project='Test',
                modules=['任务与断点'], deps=[], date=1, note='', next='', agent='Test')
    plan = dict(id='p', project='Test', title='Test', goal='恢复验证状态', start='B',
                cursor=task['id'], phases=[dict(code='B', title='验证', steps=[
                    dict(code='B3', title=task['title'], priority='P0', taskId=task['id'])])])
    data = dict(allowCLI=True, tasks=[task], projects=['Test'], modules={'Test':task['modules']},
                links={'Test':[]}, logs=[], plans=[plan], focus=task['id'], theme='system')
    db = sqlite3.connect(folder+'/planbuoy.db')
    db.execute('create table workspace (id INTEGER PRIMARY KEY,version INTEGER NOT NULL,data TEXT NOT NULL)')
    db.execute('insert into workspace values (1,1,?)',(json.dumps(data),))
    db.commit()
    app, first = launch()
    try:
        assert not first['checks'] and first['step']=='B3'
        a = report(first, '--revision', 'A')
        assert a['checks'][0]['state']=='已实现'
        verified = report(a, '--revision','A','--environment','模拟','--proof','A 用例通过')
        assert verified['checks'][0]['state']=='已验证'
        b = report(verified,'--revision','B')
        assert b['checks'][0]['state']=='待复验' and 'A 用例通过' in b['summary']
        report(verified,'--revision','A',error='进度已变更')
        report(b,'--revision','A','--environment','模拟','--proof','迟到',error='历史版本')
        report(b,'--revision','B','--proof','缺少环境',error='验证环境')
        assert run('resume') == b
    finally:
        app.terminate()
        app.wait(timeout=5)
    app, resumed = launch()
    try:
        assert resumed == b
        verified_b = report(resumed,'--revision','B','--environment','模拟','--proof','B 复验通过')
        assert verified_b['checks'][0]['state']=='已验证' and verified_b['status']=='等我确认'
        saved=json.loads(db.execute('select data from workspace').fetchone()[0])
        assert [x['revision'] for x in saved['tasks'][0]['evidence']]==['A','A','B','B']
        print('PASS native CLI + SQLite, legacy task, A/B, stale and invalid reports, restart and revalidation')
    finally:
        app.terminate()
        app.wait(timeout=5)
        db.close()
