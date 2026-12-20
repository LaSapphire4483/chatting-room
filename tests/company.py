"""Six public AIs and eight company meetings through the offline entry point."""
import csv
import io
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(os.getenv('REPORT_DIR', root / 'evidence'))
out.mkdir(exist_ok=True)
with sync_playwright() as w:
    browser = w.chromium.launch()
    ctx = browser.new_context(offline=True, permissions=['clipboard-read', 'clipboard-write'],
                              viewport={'width': 1440, 'height': 960})
    errors = []
    ctx.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    ctx.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page = ctx.new_page()
    page.on('dialog', lambda d: d.accept())
    page.set_default_timeout(5000)
    page.goto((root/'AI-Masquerade.html').as_uri())

    def click(button):
        page.click('#'+button)

    def game():
        return page.evaluate('JSON.parse(localStorage.getItem("masquerade-v1:"+location.pathname)).games[0]')

    def copy(button='copy'):
        page.bring_to_front()
        page.evaluate("navigator.clipboard.writeText('')")
        click(button)
        page.wait_for_function("async()=>!!(await navigator.clipboard.readText())")
        text = page.evaluate('navigator.clipboard.readText()')
        return text, None if button=='fix' else json.loads(text.splitlines()[-1])

    def export(button):
        if not page.locator('#'+button).is_visible():
            page.click('.order details summary')
        with page.expect_download() as d:
            click(button)
        return d.value.path().read_bytes()

    def fits(win):
        assert win.evaluate("document.documentElement.scrollWidth<=innerWidth && document.querySelector('#feed').clientHeight>100")

    page.screenshot(path=out/"office-lobby.png")
    click('companyDemo')
    assert page.locator('.ballot').count() == 1 and game()['demo']
    page.screenshot(path=out/"office-host.png")
    click('demoRound')
    assert page.locator('.ballot').count() == 2
    click('demoAll')
    assert page.locator('.ballot').count() == 8
    click('all')
    assert page.locator('.podium').is_visible()
    click('home')
    click('officeSetup')
    assert page.is_disabled('#rounds') and page.input_value('#rounds') == '8'
    assert page.input_value('#name1') == 'GPT Sol'
    page.fill('#memo0','TEST_HOST_ONLY')
    click('start')
    click('begin')
    with page.expect_popup() as popup:
        click('screen')
    audience = popup.value
    audience.set_viewport_size({'width': 1360, 'height': 900})
    audience.wait_for_selector('.agenda')
    init = game()
    jobs = dict(zip('ABCDEF',[p['name'] for p in init['players']]))
    cast = init['office']['models']
    assert page.locator('.queue img').count() == 6
    expect(audience.locator(".office-cast img")).to_have_count(6)
    votes = ['112133','122233','333312','113211','112233','222113','113313','222221']
    lines = [
        '免单的损失只有两万，追款的客服工时有人算过吗？',
        '机器人出了错，让顾客买单？我愿意停一天把故障查清楚。',
        '我提议先找大客户谈分期，小单就别追了。',
        '留住口碑还是保住工资，各位今晚总得选一个。',
        '上轮坚持追款的人，这次愿意先垫钱吗？',
        '订单里有地址和电话，凭什么拿顾客的隐私换一车土豆？',
    ]
    for k in range(48):
        r, pos = divmod(k,6)
        prompt, o = copy()
        p = o['player']
        assert p == init['orders'][r][pos]
        assert all(name in prompt for name in cast)
        assert '你的职位是'+jobs[p] in prompt and prompt.count('你的秘密目的「') == 1
        assert 'TEST_HOST_ONLY' not in prompt and '选手判断小结' not in prompt
        assert prompt.count('轮开票 ') == r and 'ONLY_NOTE' not in prompt
        if k == 6:
            assert '催款短信' in prompt
            assert "职责线索" in prompt
            for action in ['rebuild','fix']:
                text, _ = copy(action)
                assert '选手判断小结' not in text and 'ONLY_NOTE' not in text and 'TEST_HOST_ONLY' not in text
        o['public'] = lines[pos] if r==0 else (lines[pos+4] if r==1 and pos<2 else '我想先核对账目，再表态。')
        o['vote'] = votes[r][pos]
        o['note'] = 'ONLY_NOTE' if k==5 else '对方主动追问。'
        for x in o['guesses']:
            x['model'] = jobs[x['target']]
            x['confidence'] = 35+r
        if k == 12:
            o['expose'] = o['guesses'][0]['target']
        if k==0:
            page.fill('#raw', json.dumps({**o,'vote':'4'},ensure_ascii=False))
            assert page.is_disabled('#submit')
            click('repair')
            page.select_option('#vote',o['vote'])
            click('prepare')
        else:
            page.fill('#raw',json.dumps(o,ensure_ascii=False))
        if page.locator('#approve').count():
            page.check('#approve')
        click('submit')
        if k==4:
            assert json.loads(export('public'))['office']['polls']==[]
            expect(audience.locator('.ballot')).to_have_count(0)
        if k==5:
            expect(audience.locator('.ballot')).to_have_count(1)
            assert '资金 9 万' in audience.inner_text('.agenda')
            assert '职责线索' in audience.inner_text('.ballot')
            click('undo')
            expect(audience.locator('.ballot')).to_have_count(0)
            assert '资金 6 万' in audience.inner_text('.agenda')
            page.reload()
            _, again = copy()
            assert again['player']==p and again['turnId']!=o['turnId']
            o['turnId']=again['turnId']
            page.fill('#raw',json.dumps(o,ensure_ascii=False))
            click('submit')
            expect(audience.locator('.ballot')).to_have_count(1,timeout=10000)
        if k==7:
            expect(audience.locator('.msg')).to_have_count(8)
            assert audience.locator('.msg img').count()==8
            assert all(name in audience.inner_text('body') for name in cast)
            assert 'ONLY_NOTE' not in audience.content() and 'TEST_HOST_ONLY' not in audience.content()
            assert not any('你的职位是'+j in audience.content() for j in jobs.values())
            fits(audience)
            audience.screenshot(path=out/'office-desktop.png')
            audience.set_viewport_size({'width':390,'height':844})
            audience.eval_on_selector('#feed','el=>el.scrollTop=el.scrollHeight')
            fits(audience)
            assert audience.evaluate('''() => {
              const logo = document.querySelector('header .logo');
              const right = document.querySelector('header > b');
              return logo.scrollWidth <= logo.clientWidth &&
                logo.getBoundingClientRect().right < right.getBoundingClientRect().left;
            }''')
            audience.screenshot(path=out/'office-mobile.png')
            audience.set_viewport_size({'width':1360,'height':900})
            page.set_viewport_size({'width':390,'height':844})
            fits(page)
            page.set_viewport_size({'width':1440,'height':960})
        if k==12:
            expect(audience.locator('.verdict')).to_have_count(1)
            assert jobs[o['expose']] in audience.inner_text('.verdict')
    expect(audience.locator('.ballot')).to_have_count(8)
    assert '公司结局' in audience.inner_text('.agenda')
    print('48 manual submissions, no host interventions.',audience.inner_text('.agenda'), flush=True)
    backup=export('backup')
    public=export('public')
    log=json.loads(public)
    assert len(log['office']['polls'])==8 and set(log['office'])=={'polls','models'}
    assert all(k not in public for k in [b'goals',b'players',b'ONLY_NOTE',b'TEST_HOST_ONLY',b'guesses'])
    click('advance')
    expect(audience.locator('.cards')).to_have_count(1)
    click('all')
    expect(audience.locator('.podium')).to_have_count(1)
    rows=list(csv.reader(io.StringIO(export('csv').decode('utf-8-sig'))))
    assert len(rows)==7
    for row in rows[1:]:
        assert row[2]==cast[ord(row[1])-65] and row[3]==jobs[row[1]] and row[4]
    for label,data in [('public',public),('backup',backup)]:
        page.set_input_files('#file',{'name':label+'.json','mimeType':'application/json','buffer':data})
        if label=='public':
            page.wait_for_selector('#seek')
            expect(audience.locator('.ballot')).to_have_count(0)
            page.eval_on_selector('#seek',"el=>{el.value=7;el.dispatchEvent(new Event('change'))}")
            expect(audience.locator('.ballot')).to_have_count(1)
            assert '资金 9 万' in audience.inner_text('.agenda')
            assert '职责线索' in audience.inner_text('.ballot')
            click('leave')
        else:
            page.wait_for_selector('#advance')
            assert game()['office']==init['office']
    # Reuse the same synthetic match. Change only the completed ballots in
    # a public replay, so every consequence must be computed by the reader.
    for poll,winning_vote in zip(log['office']['polls'],'33331232'):
        poll['votes']=[winning_vote]*6
    page.set_input_files('#file',{'name':'branch.json','mimeType':'application/json',
                                  'buffer':json.dumps(log).encode()})
    page.wait_for_selector('#seek')
    page.eval_on_selector('#seek',"el=>{el.value=el.max;el.dispatchEvent(new Event('change'))}")
    expect(audience.locator('.ballot')).to_have_count(8)
    assert '清算' in audience.inner_text('.agenda') and '资金 -2 万' in audience.inner_text('.agenda')
    print('PASS alternate votes only.',audience.inner_text('.agenda'))
    assert not errors,errors
    browser.close()
    print('PASS office demo, ballot secrecy, repair, replay, reload, CSV and ending')
