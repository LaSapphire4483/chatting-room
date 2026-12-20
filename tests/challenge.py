"""Eight-player public reveal match through the offline UI."""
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
    ctx = browser.new_context(offline=True,permissions=['clipboard-read','clipboard-write'],
                              viewport={'width':1440,'height':900})
    errors = []
    ctx.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    ctx.on('request',lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page = ctx.new_page()
    page.on('dialog', lambda d: d.accept())
    page.set_default_timeout(5500)
    page.goto((root/'AI-Masquerade.html').as_uri())

    def click(id):
        page.click('#'+id)

    def game():
        return page.evaluate('JSON.parse(localStorage.getItem("masquerade-v1:"+location.pathname)).games[0]')

    def copy():
        click('copy')
        page.wait_for_selector('#raw:focus')
        text=page.evaluate('navigator.clipboard.readText()')
        return text,json.loads(text.splitlines()[-1])

    def export(id):
        if not page.locator('#'+id).is_visible():
            page.click('.order details summary')
        with page.expect_download() as download:
            click(id)
        return download.value.path().read_bytes()

    click('example')
    click('choose0')
    assert page.locator('#modelMenu img').count()==13
    page.screenshot(path=out/'18-model-menu.png')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Escape')
    page.fill('#name0','自定义模型')
    assert page.locator('#face0 svg').count()==1
    page.press('#name0','ArrowDown')
    page.click('#modelMenu [data-model="0"]')
    assert page.input_value('#name0')=='GPT Astra'
    page.click('#reserve summary')
    for j in [6,7]:
        if j==7:
            page.set_viewport_size({'width':390,'height':844})
        click('choose'+str(j))
        box=page.locator('#modelMenu').bounding_box()
        assert box['x']>=0 and box['x']+box['width']<=page.viewport_size['width']
        page.locator('#modelMenu [data-model="'+str(j)+'"]').scroll_into_view_if_needed()
        if j==7:
            page.screenshot(path=out/'19-model-mobile.png')
        page.click('#modelMenu [data-model="'+str(j)+'"]')
        assert not page.is_checked('#on'+str(j))
        page.check('#on'+str(j))
    page.set_viewport_size({'width':1440,'height':900})
    page.fill('#rounds','3')
    page.fill('#title','明牌挑战 · 八人模拟局')
    page.reload()
    assert page.input_value('#name7')=='Grok'
    print('PASS 13 portrait dropdown, keyboard, narrow screen, custom names and saved seats',flush=True)
    click('start')
    click('begin')
    g=game()
    assert g['challenge']
    names={chr(65+i):x['name'] for i,x in enumerate(g['players'])}
    a,b,_,_,_,_,h,k=g['orders'][0]
    def announcement(by,target):
        return f'选手 {by} 成功揭露了选手 {target} 的身份，他是 {names[target]}。选手 {by} 加 10 分。'

    c=next(p for p in g['orders'][0][2:6] if p!=g['orders'][1][-1])
    first=g['orders'][0].index(c)
    second=8+g['orders'][1].index(c)
    with page.expect_popup() as popup:
        click('screen')
    screen=popup.value
    screen.set_viewport_size({'width':1440,'height':810})
    screen.wait_for_selector('.screen')
    page.bring_to_front()
    assert not screen.locator('.exposed').count()
    for i in range(24):
        text,o=copy()
        by=o['player']
        assert 'PRIVATE_' not in text and '选手判断小结' not in text
        if i:
            assert announcement(a,k) in text
        if i>=2:
            assert announcement(b,h) in text
        assert '选手 '+c+' 猜错了一次' not in text
        assert ('选手 '+c+' 第二次猜错，立即出局。他是 '+names[c] in text)==(i>second)
        if i==second: assert '已错 1 次' in text
        o['public']=['我有一个大胆的猜测。','我也想试试！','轮到我来揭面了。','先给大家递杯茶。','这局的节奏好快。','今晚谁还藏得住？','我先听听大家的看法。','明牌也能继续聊天呀。'][i%8]
        o['note']='语气比较轻松。PRIVATE_'+by
        for x in o['guesses']:
            x.update(model=names[x['target']],confidence=70)
        if i==0:
            o['expose']=k
        if i==1:
            o['expose']=h
        if by==c and i<16:
            x,y=o['guesses'][:2]
            x['model'],y['model']=y['model'],x['model']
            o['expose']=x['target']
        if by in (k,h) or (by==c and i>=16):
            assert '你已出局' in text and o['guesses']==[]
        if i==first+1:
            assert c in [x['target'] for x in o['guesses']]
            page.fill('#raw',json.dumps(dict(o,expose=k),ensure_ascii=False))
            assert page.is_disabled('#submit')
        page.fill('#raw',json.dumps(o,ensure_ascii=False))
        if o['expose']:
            assert page.is_disabled('#submit') and '主动揭露' in page.inner_text('#status')
            if i==0:
                click('repair')
                assert page.input_value('#expose')==k
                click('prepare')
            page.check('#approve')
        assert page.is_enabled('#submit'),page.inner_text('#status')
        click('submit')
        if i==0:
            expect(screen.locator('.exposed img')).to_have_count(1)
            assert '第 8 名' in screen.inner_text('.exposed')
            for tab in (page,screen):
                assert announcement(a,k) in tab.inner_text('.verdict')
                assert tab.inner_text('.call-score')==k+' 第 8 名'
                assert names[a] not in tab.inner_text('.verdict')
            click('undo')
            expect(screen.locator('.exposed')).to_have_count(0)
            assert not screen.locator('img').count()
            o['turnId']=copy()[1]['turnId']
            page.fill('#raw',json.dumps(o,ensure_ascii=False))
            page.check('#approve')
            click('submit')
        if i==first:
            expect(screen.locator('.exposed img')).to_have_count(2)
            assert '第 7 名' in screen.inner_text('.exposed') and names[c] not in screen.content()
            assert not screen.locator('.round-warning').count()
            assert screen.locator('.verdict').count()==2
            pending=json.loads(export('public'))
            assert pending['warnings']==[] and len(pending['calls'])==2
            assert 'PRIVATE_' not in screen.content()
            screen.screenshot(path=out/'20-challenge.png')
            screen.set_viewport_size({'width':390,'height':844})
            for n,(actor,target) in enumerate([(a,k),(b,h)]):
                assert announcement(actor,target) in screen.locator('.verdict').nth(n).text_content()
            screen.screenshot(path=out/'21-challenge-mobile.png')
            assert screen.evaluate('document.documentElement.scrollWidth<=innerWidth')
            screen.set_viewport_size({'width':1440,'height':810})
            page.reload()
            screen.reload()
            screen.wait_for_selector('.exposed')
            assert '第 8 名' in screen.inner_text('.exposed')
        if i==7:
            warning=screen.locator('.round-warning')
            expect(warning).to_contain_text('选手 '+c+' 猜错了一次。')
            assert names[c] not in screen.content()
            assert screen.locator('.recap li').nth(ord(c)-65).locator('bdi').inner_text()=='本轮判断保密。'
            screen.screenshot(path=out/'22-first-miss.png')
            click('undo')
            expect(warning).to_have_count(0)
            o['turnId']=copy()[1]['turnId']
            page.fill('#raw',json.dumps(o,ensure_ascii=False))
            click('submit')
            expect(warning).to_have_count(1)
            page.reload()
            screen.reload()
            expect(warning).to_have_count(1)
            assert names[c] not in screen.content()
        if i==second:
            expect(screen.locator('.exposed')).to_contain_text('第 6 名')
            assert '选手 '+c+' 第二次猜错，立即出局。他是 '+names[c] in screen.locator('.verdict').last.inner_text()
            assert screen.locator('.recap').count()==1
            screen.screenshot(path=out/'23-second-miss.png')
            click('undo')
            expect(screen.locator('.exposed img')).to_have_count(2)
            assert names[c] not in screen.content()
            o['turnId']=copy()[1]['turnId']
            page.fill('#raw',json.dumps(o,ensure_ascii=False))
            page.check('#approve')
            click('submit')
            expect(screen.locator('.exposed img')).to_have_count(3)
    assert len(game()['events'])==24
    assert screen.locator('.msg img').count()>=7
    assert 'PRIVATE_' not in screen.content()
    public=export('public')
    payload=json.loads(public)
    assert [x['rank'] for x in payload['calls']]==[8,7,6]
    assert payload['warnings']==[dict(after=9,by=c)]
    assert [x['cost'] for x in payload['calls']]==[10,10,-5]
    assert 'target' not in payload['calls'][-1] and 'guess' not in payload['calls'][-1]
    assert all(token not in public.decode() for token in ['PRIVATE_','guesses','memo','orderSeed'])
    click('all')
    data=list(csv.reader(io.StringIO(export('csv').decode('utf-8-sig'))))
    assert [(row[1],int(row[0])) for row in data[-3:]]==[(c,6),(h,7),(k,8)]
    assert int(data[-3][-3])==-10 and int(data[-3][-1])==-10
    assert all(int(row[-4])==10 for row in data[1:] if row[1] in (a,b))
    assert all(int(row[-1])==sum(map(int,row[3:8])) for row in data[1:])
    print('PASS +10 on each hit, first miss anonymous until round end, immediate second exit, CSV totals')
    print('PASS 8th, 7th, first miss, 6th on second miss, -10, 24 turns, revealed players still chatting',flush=True)
    page.set_input_files('#file',dict(name='public.json',mimeType='application/json',buffer=public))
    page.wait_for_selector('#seek')
    for index,count in [(1,0),(2,1),(3,2),(8,2),(9,2),(second+1,2),(second+2,3),(25,3),(8,2),(1,0)]:
        page.locator('#seek').evaluate("e=>{e.value="+str(index)+";e.dispatchEvent(new Event('change'))}")
        expect(screen.locator('.exposed img')).to_have_count(count)
        expect(screen.locator('.round-warning')).to_have_count(int(index>=9))
        for n,(actor,target) in enumerate([(a,k),(b,h)]):
            assert (announcement(actor,target) in screen.inner_text('#feed'))==(index>=n+2)
        if count<3: assert names[c] not in screen.content()
        if count==0:
            assert not screen.locator('img').count() and all(name not in screen.content() for name in names.values())
    print('PASS named reveal, identity and points on host, live desktop/mobile, clipboard and replay')
    print('PASS public replay seek, turn-bounded identity disclosure, no network or page errors',flush=True)
    assert not errors,errors
    browser.close()
