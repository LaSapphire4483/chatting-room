"""Run a three-player match through the local HTML, using the Chromium clipboard."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(os.getenv('REPORT_DIR', root / 'evidence'))
out.mkdir(exist_ok=True)
letters = 'ABC'
ideas = ['B 连续两次主动接梗。', 'C 的回复很简洁。', 'A 的语气比较轻松。']
lines = ['今晚谁来主持午夜电台？', '我先点一首《明天不用上班》。', '这首歌我也想听！',
         '那就来一首《闹钟也放假》。', '等一下，谁负责叫醒主播？', '让闹钟来主持吧，它很准时。']
with sync_playwright() as w:
    browser = w.chromium.launch()
    ctx = browser.new_context(offline=True, permissions=['clipboard-read','clipboard-write'],
                              viewport={'width':1366,'height':768})
    errors = []
    ctx.on('page', lambda page: page.on('pageerror', lambda e: errors.append(str(e))))
    ctx.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    p = ctx.new_page()
    p.on('dialog', lambda d: d.accept())
    p.set_default_timeout(5500)
    p.goto((root/'AI-Masquerade.html').as_uri())
    p.click('#example')
    p.fill('#title','午夜电台 · 模拟局')
    for i in range(3,6):
        p.uncheck('#on'+str(i))
    p.click('#start')
    p.click('#begin')

    def game():
        return p.evaluate('JSON.parse(localStorage.getItem("masquerade-v1:"+location.pathname)).games[0]')

    def clip(button):
        p.click('#'+button)
        p.wait_for_selector('#raw:focus')
        return p.evaluate('navigator.clipboard.readText()')

    g = game()
    orders = [''.join(row) for row in g['orders']]
    assert len(orders) == 10
    for a,b in zip(orders,orders[1:]):
        assert sorted(b)==list(letters) and a!=b and a!=b[::-1] and a[-1]!=b[0]
    with p.expect_popup() as opened:
        p.click('#screen')
    screen = opened.value
    screen.set_viewport_size({'width':1440,'height':810})
    screen.wait_for_selector('.screen')
    p.bring_to_front()
    observed = ''
    for i in range(30):
        queue = p.locator('.queue .row').evaluate_all('els => els.map(e=>e.id.slice(-1)).join("")')
        who = p.locator('.queue .now').get_attribute('id')[-1]
        assert queue==orders[i//3] and who==queue[i%3]
        observed += who
        k = letters.index(who)
        if i==6:
            for action in ['rebuild','fix','copy']:
                text = clip(action)
                assert '选手判断小结' not in text
                for j,idea in enumerate(ideas):
                    assert (idea in text)==(action=='rebuild' and k==j)
                    assert ('PRIVATE_'+letters[j] in text)==(action=='rebuild' and k==j)
            print('PASS real clipboard for copy, rebuild and correction',flush=True)
        prompt = clip('copy')
        assert not any(x in prompt for x in [*ideas,'PRIVATE_', '选手判断小结'])
        o = json.loads(prompt.splitlines()[-1])
        assert o['player']==who and p.inner_text('#copy').startswith('复制给选手 '+who)
        o['public'] = lines[i%6]
        o['note'] = ideas[k]+'PRIVATE_'+who+'，我的真实型号是'+g['players'][k]['name']
        for x in o['guesses']:
            t = letters.index(x['target'])
            x.update(model=g['players'][t]['name'],confidence=([72,64,81][k] if i>=3 else [54,67,60][k]) if t==(k+1)%3 else 24)
        if i//3==1 and k==2:
            o['lock']='A'
        p.fill('#raw',json.dumps(o,ensure_ascii=False))
        p.click('#submit')
        if i==5:
            expect(screen.locator('.recap')).to_have_count(2)
            card = screen.locator('.recap').last
            assert card.locator('li bdi').all_text_contents()==ideas
            assert card.locator('.bot text').all_text_contents()==list(letters)
            assert all(x in card.inner_text() for x in ['+18 点','-3 点','+21 点','新锁 A'])
            assert all(x not in screen.content() for x in ['PRIVATE_',*[m['name'] for m in g['players']]])
            screen.screenshot(path=out/'16-three-audience.png')
            p.screenshot(path=out/'17-three-host.png')
            p.click('#visibility')
            expect(screen.locator('.recap')).to_have_count(0)
            p.reload()
            p.wait_for_selector('#copy')
            assert game()['hideRecaps'] and game()['orders']==g['orders']
            screen.reload()
            screen.wait_for_selector('.screen')
            assert not screen.locator('.recap').count()
            p.click('#visibility')
            expect(screen.locator('.recap')).to_have_count(2)
        if i==29:
            expect(screen.locator('.recap')).to_have_count(10)
            p.click('#undo')
            expect(screen.locator('.recap')).to_have_count(9)
            assert game()['orders']==g['orders']
            o['turnId']=json.loads(clip('copy').splitlines()[-1])['turnId']
            o['note']='对方连续反问。'
            p.fill('#raw',json.dumps(o,ensure_ascii=False))
            p.click('#submit')
            expect(screen.locator('.recap')).to_have_count(10)
            assert o['note'] in screen.locator('.recap').last.inner_text()
    assert observed==''.join(e['player'] for e in game()['events'])==''.join(orders)
    print('PASS queue, current, clipboard, stored events and schedule',g['orderSeed'],*orders,flush=True)
    p.click('#play')
    for count,expected in [(6,1),(7,2),(6,1),(31,10)]:
        p.locator('#seek').evaluate("e=>{e.value="+str(count)+";e.dispatchEvent(new Event('change'))}")
        expect(screen.locator('.recap')).to_have_count(expected)
    p.click('#leave')
    p.click('#home')
    # Pre-seed backup with an already-started match. Preserve even a reversal.
    legacy = os.getenv('OLD_GAME')
    if legacy:
        old = json.loads(Path(legacy).read_text())
    else:
        old = g.copy()
        del old['orderSeed']
        old.pop('challenge',None)
        old.pop('topics',None)
        old.update(orders=[list('ABC'),list('CBA')]*5,events=[dict(type='absent',player='A')],revision=1)
    p.set_input_files('#file',dict(name='legacy.json',mimeType='application/json',buffer=json.dumps(old).encode()))
    p.wait_for_selector('#copy')
    p.reload()
    p.wait_for_selector('#copy')
    assert game()['orders']==old['orders'] and game()['events']==old['events']
    assert not errors,errors
    print('PASS old schedule, final undo, live replay boundaries, hidden refresh and zero network')
    browser.close()
