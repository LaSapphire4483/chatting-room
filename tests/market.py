"""Offline AMX3 acceptance using only synthetic entries. No model connections."""
import hashlib
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
out=Path(os.getenv('REPORT_DIR',root/'evidence'))
out.mkdir(exist_ok=True)
with sync_playwright() as w:
    browser=w.chromium.launch()
    ctx=browser.new_context(offline=True,permissions=['clipboard-read','clipboard-write'],
                            viewport={'width':1550,'height':1020})
    errors=[]
    ctx.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    ctx.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    ctx.add_init_script("""window.framesSeen=[];
      const send=MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage=function(o,...a){if(o.frame)framesSeen.push(o.frame);return send.call(this,o,...a)}""")
    page=ctx.new_page()
    page.set_default_timeout(6200)
    page.on('dialog',lambda d:d.accept())
    page.goto((root/'AI-Masquerade.html').as_uri())

    def click(name):
        page.click('#'+name)

    def copy(name='mkCopy'):
        page.bring_to_front()
        page.evaluate("navigator.clipboard.writeText('')")
        click(name)
        page.wait_for_function("async()=>!!(await navigator.clipboard.readText())")
        return page.evaluate("navigator.clipboard.readText()")

    def game():
        return page.evaluate("JSON.parse(localStorage.getItem('amx3:'+location.pathname))")

    def export(name):
        if not page.locator('#'+name).is_visible():
            page.click('.mk-save summary')
        with page.expect_download() as d:
            click(name)
        return d.value.path().read_bytes()

    def image(win,label):
        assert win.evaluate('document.documentElement.scrollWidth<=innerWidth')
        win.screenshot(path=out/('market-'+label+'.png'))

    def paste(o):
        page.fill('#mkRaw',json.dumps(o,ensure_ascii=False))

    def upload(data):
        page.set_input_files('#mkFile',dict(name='amx.json',mimeType='application/json',buffer=data))

    click('stockDemo')
    page.wait_for_selector('#mkSim')
    assert game() is None
    click('mkSim')
    image(page,'host')
    with page.expect_popup() as pop:
        click('mkScreen')
    screen=pop.value
    screen.set_viewport_size({'width':1390,'height':1080})
    screen.wait_for_selector('.mk-hero')
    expect(screen.locator('.mk-card')).to_have_count(6)
    assert screen.locator('.mk-league img').count()==6
    image(screen,'desktop')
    screen.set_viewport_size({'width':390,'height':844})
    image(screen,'mobile')
    screen.set_viewport_size({'width':1390,'height':1080})
    click('mkAll')
    expect(screen.locator('.mk-final')).to_have_count(1)
    demo=export('mkExport')
    (out/'market-demo.json').write_bytes(demo)
    click('mkHome')

    click('stockSetup')
    assert page.input_value('#mkRounds')=='12'
    page.check('#mkTalk')
    click('mkStart')
    commitment=copy('mkCommitCopy')
    assert len(commitment)==64
    click('mkLaunch')
    page.wait_for_selector('#mkCopy')
    g=game()
    assert g['commit']==commitment
    encoded=json.dumps(['AMX3',12,g['names'],True,False,[40,50,75,4,6],g['seed']],ensure_ascii=False,separators=(',',':'))
    assert hashlib.sha256(encoded.encode()).hexdigest()==commitment
    expect(screen.locator('.mk-proof')).to_contain_text(commitment)
    assert screen.locator('.mk-final').count()==0
    for r in range(1,13):
        common=None
        for phase in ['talk','trade']:
            for i in range(6):
                text=copy()
                o=json.loads(text.splitlines()[-1])
                assert commitment in text and g['seed'] not in text
                assert ('orders' in o)==(phase=='trade')
                shared=[line for line in text.splitlines() if line.startswith(('系统新闻 ','已公布的上轮结算 ','报价表 '))]
                if common is None:
                    common=shared
                assert common==shared and len(shared)==3
                assert 'SEALED-'+str(r)+'-' not in text
                assert ('TALK-'+str(r)+'-' in text)==(phase=='trade')
                if phase=='talk':
                    o['public']='TALK-'+str(r)+'-'+str(i)+' 系统新闻只是我的说法 <img src=x>'
                else:
                    o['public']='SEALED-'+str(r)+'-'+str(i)+' 留意矿价与电芯成本的反向变化。'
                    if i<5:
                        o['orders']=[{'code':'SP','qty':(1 if r%2 else -1)*(i+1)*100}]
                    if r==1 and i==0:
                        for illegal in [[{'code':'MT','qty':-1}],[{'code':'MT','qty':200000}],
                                        [{'code':'SP','qty':1},{'code':'SP','qty':1}]]:
                            paste({**o,'orders':illegal})
                            assert page.is_disabled('#mkSubmit')
                paste(o)
                assert page.is_enabled('#mkSubmit'),page.inner_text('#mkStatus')
                click('mkSubmit')
                if i<5:
                    marker=('TALK-' if phase=='talk' else 'SEALED-')+str(r)+'-'
                    assert marker not in screen.content()
                    last=page.evaluate('JSON.stringify(framesSeen.at(-1))')
                    assert marker not in last and g['seed'] not in last
                    assert g['seed'] not in screen.content() and 'ticket' not in last
                if r==1 and phase=='trade' and i==0:
                    click('mkUndo')
                    paste(o)
                    assert page.is_disabled('#mkSubmit')
                    o['ticket']=json.loads(copy().splitlines()[-1])['ticket']
                    paste(o)
                    click('mkSubmit')
                    paste(o)
                    assert page.is_disabled('#mkSubmit')
                    before=copy()
                    page.reload()
                    assert copy()==before
                    expect(screen.locator('.mk-hero')).to_have_count(1,timeout=10000)
                    backup=export('mkBackup')
                    assert json.loads(backup)['seed']==g['seed']
                    upload(backup)
                    expect(page.locator('#toast')).to_contain_text('已恢复')
                    assert copy()==before
                if r==1 and phase=='talk' and i==5:
                    expect(screen.locator('.mk-opinion')).to_have_count(6)
                    assert 'TALK-1-' not in screen.inner_text('.mk-wire')
                    assert screen.locator('img[src=x]').count()==0
        expect(screen.locator('.mk-summary')).to_contain_text('第 '+str(r)+' 轮')
        if r==1:
            click('mkHistory')
            expect(screen.locator('.mk-hero')).to_contain_text('收盘回看')
            assert '第 01' in screen.inner_text('.mk-hero')
            assert '已核财报' not in screen.inner_text('.mk-bulletin') and 'R2-' not in screen.content()
            click('mkReturn')
            expect(screen.locator('.mk-hero')).to_contain_text('盘前讨论')
            assert '第 02' in screen.inner_text('.mk-hero')
        assert page.locator('#mkExport').count()==int(r==12)
        print('PASS 6 × discussion and trade, round',r,flush=True)
    assert len(game()['events'])==144
    expect(screen.locator('.mk-final')).to_contain_text(g['seed'])
    click('mkVerify')
    expect(page.locator('#toast')).to_contain_text('核算通过')
    data=export('mkExport')
    complete=json.loads(data)
    assert complete['kind']=='amx-replay'
    for day in complete['ledger']:
        fills=[t['fills'] for t in day['trades']]
        assert not fills[-1] and len(set(f[0]['price'] for f in fills[:-1]))==1
    bad=json.loads(data)
    bad['ledger'][0]['trades'][0]['wallet']['cash']+=1
    upload(json.dumps(bad).encode())
    expect(page.locator('#toast')).to_contain_text('导入失败')
    upload(data)
    expect(page.locator('#toast')).to_contain_text('重算一致')
    click('mkPrev')
    expect(screen.locator('.mk-final')).to_have_count(0)
    assert g['seed'] not in screen.content() and 'SEALED-12-' not in screen.content()
    page.locator('#mkSeek').evaluate("e=>{e.value=0;e.dispatchEvent(new Event('change'))}")
    expect(screen.locator('.mk-summary')).to_have_count(0)
    assert 'TALK-1-' not in screen.content()
    click('mkHome')
    click('stockSetup')
    click('mkResume')
    expect(page.locator('.mk-final')).to_have_count(1)
    assert game()['commit']==commitment
    assert not errors,errors
    print('PASS offline file, demo, private backup, restore, verified replay, time boundaries and no network')
    browser.close()
