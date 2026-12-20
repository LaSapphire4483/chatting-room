"""Standard chat, a complete 15-round run through the offline page."""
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
    page.set_default_timeout(6000)
    page.goto((root/'AI-Masquerade.html').as_uri())

    def click(name):
        page.click('#'+name)

    def game():
        return page.evaluate('JSON.parse(localStorage.getItem("masquerade-v1:"+location.pathname)).games[0]')

    def clipboard(button='copy'):
        page.bring_to_front()
        page.evaluate("navigator.clipboard.writeText('')")
        click(button)
        page.wait_for_function("async()=>!!(await navigator.clipboard.readText())")
        return page.evaluate('navigator.clipboard.readText()')

    def export():
        if not page.locator('#public').is_visible():
            page.click('.order details summary')
        with page.expect_download() as download:
            click('public')
        return download.value.path().read_bytes()

    click('example')
    page.fill('#rounds','15')
    assert '3、6、9、12' in page.inner_text('#topicPlan')
    page.select_option('#pace','0')
    assert page.is_hidden('#previewTopics')
    page.select_option('#pace','2')
    assert '2、4、6、8、10、12、14' in page.inner_text('#topicPlan')
    page.select_option('#pace','3')
    click('previewTopics')
    old = page.locator('#modal .topic-card p').all_text_contents()
    click('swapTopics')
    cards = page.locator('#modal .topic-card p').all_text_contents()
    assert len(cards)==4 and all(x!=y for x,y in zip(cards,old))
    page.screenshot(path=out/'topics-plan.png')
    click('close')
    page.fill('#memo0','PRIVATE_HOST')
    click('start')
    click('begin')
    with page.expect_popup() as opened:
        click('screen')
    screen=opened.value
    screen.set_viewport_size({'width':1360,'height':900})
    screen.wait_for_selector('.screen')
    g=game()
    models=dict(zip('ABCDEF',[x['name'] for x in g['players']]))
    for i in range(90):
        r=i//6+1
        text=clipboard()
        o=json.loads(text.splitlines()[-1])
        assert o['player']==g['orders'][r-1][i%6]
        assert 'PRIVATE_' not in text and '选手判断小结' not in text
        assert ('本轮同题「' in text)==(r in (3,6,9,12))
        assert '揭露失误 0 / 2' in text
        assert ('已锁定 1 项' in text)==(r>2 and o['player']=='A')
        if r in (3,6,9,12):
            assert cards[r//3-1] in text
            expect(screen.locator('.topic-live p')).to_have_text(cards[r//3-1])
        else:
            expect(screen.locator('.topic-live')).to_have_count(0)
        if i==12:
            assert len(json.loads(export())['topics'])==3
            click('undo')
            expect(screen.locator('.topic-live')).to_have_count(0)
            page.reload()
            assert game()['topics']==g['topics']
            prior=json.loads(clipboard().splitlines()[-1])
            page.fill('#raw',json.dumps({**g12, 'turnId':prior['turnId']},ensure_ascii=False))
            click('submit')
            expect(screen.locator('.topic-live p')).to_have_text(cards[0],timeout=10000)
            o=json.loads(clipboard().splitlines()[-1])
        if i==18:
            rebuilt=clipboard('rebuild')
            assert cards[0] in rebuilt and cards[1] not in rebuilt and '选手判断小结' not in rebuilt
        o['public']='我想听听其他人的例子。'
        o['note']='PRIVATE_'+o['player']
        for x in o['guesses']:
            x.update(model=models[x['target']],confidence=42)
        if r==2 and o['player']=='A':
            o['lock']='B'
        if i==11:
            g12=o
        page.fill('#raw',json.dumps(o,ensure_ascii=False))
        click('submit')
    assert len(game()['events'])==90
    assert page.locator('#report').count()==0
    wait=export()
    data=json.loads(wait)
    assert data['version']==6 and len(data['messages'])==91 and len(data['recaps'])==15
    assert all(x not in wait.decode()+screen.content() for x in ['PRIVATE_','guesses',*models.values()])
    click('advance')
    assert page.locator('#report').count()==0
    click('all')
    click('report')
    report=clipboard('copyReport')
    assert all(name in report for name in models.values())
    assert 'PRIVATE_' not in report and report.count('轮定稿')==29 and report.count('轮主动')==1
    click('close')
    page.set_input_files('#file',dict(name='replay.json',mimeType='application/json',buffer=wait))
    page.wait_for_selector('#seek')
    for n,active in [(12,False),(13,True),(18,True),(19,False),(13,True)]:
        page.locator('#seek').evaluate("e=>{e.value="+str(n)+";e.dispatchEvent(new Event('change'))}")
        expect(screen.locator('.topic-live')).to_have_count(int(active))
    click('leave')
    click('home')
    click('demo')
    click('demoRound')
    expect(screen.locator('.topic-live')).to_contain_text('失物招领')
    click('demoRound')
    click('play')
    page.locator('#seek').evaluate("e=>{e.value=18;e.dispatchEvent(new Event('change'))}")
    expect(screen.locator('.topic-live')).to_contain_text('失物招领')
    for size,label in [((1360,900),'desktop'),((390,844),'mobile')]:
        screen.set_viewport_size(dict(zip(['width','height'],size)))
        screen.eval_on_selector('#feed','el=>el.scrollTop=el.scrollHeight')
        assert screen.evaluate('document.documentElement.scrollWidth<=innerWidth')
        screen.screenshot(path=out/('topics-'+label+'.png'))
    assert not errors,errors
    browser.close()
    print('PASS standard 90 replies, shared topics, private progress, undo, replay, scoreboard copy and demo')
