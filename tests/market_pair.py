"""AMX2 file:// test. Qwen and Gemini are seat labels, using synthetic replies only."""
import hashlib
import json
import os
from pathlib import Path
import re
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
entry = Path(os.getenv('MARKET_HTML', root / 'AI-Masquerade.html')).resolve()
out = Path(os.getenv('REPORT_DIR', root / 'evidence'))
out.mkdir(exist_ok=True)
names = ['Qwen', 'Gemini']
with sync_playwright() as w:
    b = w.chromium.launch()
    ctx = b.new_context(offline=True, permissions=['clipboard-read', 'clipboard-write'],
                        viewport={'width': 1580, 'height': 1020})
    errors = []
    ctx.on('request', lambda req: errors.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
    ctx.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    ctx.add_init_script("""window.framesSeen=[];
        const send=MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage=function(o,...a){
          if(o.frame)framesSeen.push(o.frame);return send.call(this,o,...a)
        }""")
    p = ctx.new_page()
    p.set_default_timeout(8000)
    p.on('dialog', lambda d: d.accept())
    p.goto(entry.as_uri())

    def click(id):
        p.click('#' + id)

    def copy():
        p.bring_to_front()
        p.evaluate('navigator.clipboard.writeText("")')
        click('mkCopy')
        p.wait_for_function('async()=>!!(await navigator.clipboard.readText())')
        return p.evaluate('navigator.clipboard.readText()')

    def save():
        return p.evaluate("JSON.parse(localStorage.getItem('amx1:'+location.pathname))")

    def shot(window, name):
        assert window.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert window.locator('.mk-highlights').bounding_box()['y'] < 125
        window.screenshot(path=out / ('pair-' + name + '.png'))

    click('stockSetup')
    p.click('[aria-label="仅选 Qwen"]')
    p.click('[aria-label="加入 Gemini"]')
    p.check('#mkTalk')
    click('mkStart')
    commit = p.inner_text('.mk-code')
    click('mkLaunch')
    p.wait_for_selector('#mkCopy')
    g = save()
    assert g['names'] == names and g['version'] == 2
    payload = ['AMX2', 12, names, True, False, [40, 50, 75], g['seed']]
    assert hashlib.sha256(json.dumps(payload, separators=(',', ':')).encode()).hexdigest() == commit
    with p.expect_popup() as pop:
        click('mkScreen')
    screen = pop.value
    screen.set_viewport_size({'width': 1390, 'height': 1020})
    screen.wait_for_selector('.mk-hero')
    prompts, refs = [], []
    for r in range(1, 13):
        shared = None
        clues = []
        for phase in ['talk', 'trade']:
            for seat in range(2):
                text = copy()
                prompts.append(text)
                header = [l for l in text.splitlines() if l.startswith(('系统新闻 ', '报价表 ', '已公布的上轮结算 '))]
                if shared is None:
                    shared = header
                assert header == shared and len(header) == 3
                assert g['seed'] not in text
                ref, = re.findall('调查单 ([0-9A-F]{8})', text)
                if phase == 'talk':
                    assert ref not in refs
                    refs.append(ref)
                    clues.append(next(l for l in text.splitlines() if l.startswith('本席私有调查')))
                else:
                    assert clues[seat] in text
                o = json.loads(text.splitlines()[-1])
                assert ('orders' in o) == (phase == 'trade')
                if r == 1 and phase == 'trade' and seat == 0:
                    p.fill('#mkRaw', json.dumps({**o, 'public': '超限测试', 'orders': [{'code':'MT','qty':15385}]}))
                    assert p.is_disabled('#mkSubmit') and '50%' in p.inner_text('#mkStatus')
                if phase == 'talk':
                    o['public'] = ('内需可能回暖，我先看零售。' if not seat else '我更关注上游成本，准备留现金。') + f'〔模拟讨论 {r}〕'
                    assert f'〔模拟讨论 {r}〕' not in text
                else:
                    assert text.count(f'〔模拟讨论 {r}〕') == 2
                    assert f'〔模拟订单 {r}〕' not in text
                    o['public'] = ('小仓位试探，观察现金流。' if not seat else '控制换手，保留下一轮资金。') + f'〔模拟订单 {r}〕'
                    o['orders'] = [{'code': 'SP', 'qty': (1 if r % 2 else -1) * (seat + 1) * 1000}]
                p.fill('#mkRaw', json.dumps(o, ensure_ascii=False))
                click('mkSubmit')
                if r < 12 or phase != 'trade' or not seat:
                    frame = p.evaluate('JSON.stringify(framesSeen.at(-1))')
                    assert ref not in frame and 'research' not in frame and g['seed'] not in frame
                    assert ref not in screen.content()
                if not seat:
                    assert o['public'] not in frame
                    assert o['public'] not in screen.content()
                    if phase == 'trade':
                        assert len(p.evaluate('framesSeen.at(-1).history')) == r-1
                elif phase == 'talk':
                    expect(screen.locator('.mk-close')).to_contain_text(f'〔模拟讨论 {r}〕')
                elif phase == 'trade':
                    expect(screen.locator('.mk-highlights article')).to_have_count(2)
                    expect(screen.locator('.mk-highlights')).to_contain_text(f'〔模拟订单 {r}〕')
                    assert '模拟订单' not in screen.inner_text('.mk-wire')
        if r == 6:
            shot(screen, 'audience')
            shot(p, 'host')
            screen.set_viewport_size({'width': 390, 'height': 844})
            shot(screen, 'mobile')
            screen.set_viewport_size({'width': 1390, 'height': 1020})
        print('PASS Qwen + Gemini synthetic pair', r, flush=True)
    for k, text in enumerate(prompts):
        assert [ref for ref in refs if '调查单 ' + ref in text] == [refs[(k//4)*2 + k%2]]
    assert p.evaluate("framesSeen.filter(f=>!f.seed).every(f=>!f.research&&!JSON.stringify(f).includes('调查单'))")
    expect(screen.locator('.mk-surveys')).to_contain_text(refs[0])
    with p.expect_download() as dl:
        click('mkExport')
    data = dl.value.path().read_bytes()
    obj = json.loads(data)
    assert refs == [h['ref'] for row in obj['research'] for h in row['reports']]
    for d in obj['ledger']:
        f, h = [t['fills'][0] for t in d['trades']]
        assert f['price'] == h['price'] and f['fee'] == 4 * f['price']
    (out / 'pair-replay.json').write_bytes(data)
    p.set_input_files('#mkFile', dict(name='pair.json', mimeType='application/json', buffer=data))
    expect(p.locator('#toast')).to_contain_text('重算一致')
    click('mkPrev')
    expect(screen.locator('.mk-surveys')).to_have_count(0)
    assert refs[0] not in screen.content() and g['seed'] not in screen.content()
    assert not errors, errors
    print('PASS 48 prompts, 24 surveys, equal prices, disclosure only at finish and verified replay')
    b.close()
