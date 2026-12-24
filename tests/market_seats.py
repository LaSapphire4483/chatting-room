"""Exercise seat selection, real starts and Qwen-only play with synthetic orders."""
import hashlib
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
out = Path(os.getenv('REPORT_DIR', root / 'evidence'))
out.mkdir(exist_ok=True)
entry = Path(os.getenv('MARKET_HTML', root / 'AI-Masquerade.html')).resolve()
defaults = ['GPT Astra', 'GPT Sol', 'Claude Opus', 'DeepSeek', 'Qwen', 'Gemini']
remove = ['GPT Astra', 'GPT Sol', 'Claude Opus', 'DeepSeek', 'Gemini']
add = ['GLM', 'Kimi', 'Grok', 'MiMo', '文心 ERNIE']
with sync_playwright() as w:
    b = w.chromium.launch()
    ctx = b.new_context(offline=True, permissions=['clipboard-read', 'clipboard-write'],
                        viewport={'width': 1260, 'height': 860})
    p = ctx.new_page()
    errors = []
    p.set_default_timeout(7500)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('dialog', lambda d: d.accept())
    p.on('request', lambda r: errors.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    p.goto(entry.as_uri())

    def click(name):
        p.click('#' + name)

    def roster(expected):
        actual = p.locator('[data-pick][aria-pressed=true] b').all_text_contents()
        assert actual == expected, (actual, expected)
        assert p.inner_text('#mkSeats') == f'{len(expected)} / 12 人'
        assert p.is_disabled('#mkStart') == (not expected)
        assert p.is_disabled('#mkTalk') == (len(expected) < 2)

    def toggle(action, name):
        p.get_by_role('button', name=action + ' ' + name, exact=True).click()

    def stored():
        return p.evaluate("JSON.parse(localStorage.getItem('amx3:'+location.pathname))")

    def prompt():
        p.evaluate("navigator.clipboard.writeText('')")
        click('mkCopy')
        p.wait_for_function('async()=>!!(await navigator.clipboard.readText())')
        return p.evaluate('navigator.clipboard.readText()')

    def launch(expected):
        roster(expected)
        click('mkStart')
        code = p.inner_text('.mk-code')
        assert '、'.join(expected) in p.inner_text('#modal')
        click('mkLaunch')
        p.wait_for_selector('#mkCopy')
        g = stored()
        assert g['names'] == expected and g['commit'] == code and not g['talk']
        raw = json.dumps(['AMX3', 12, expected, False, False, [40, 50, 75, 4, 6], g['seed']],
                         separators=(',', ':'), ensure_ascii=False)
        assert hashlib.sha256(raw.encode()).hexdigest() == code
        assert p.locator('.mk-investor').count() == len(expected)
        text = prompt()
        assert '公开席位 ' + json.dumps(expected, ensure_ascii=False, separators=(',', ':')) in text
        assert '系统新闻 ' in text and g['seed'] not in text
        print('PASS official start', expected, flush=True)
        return g

    def download(name):
        if not p.is_visible('#' + name):
            p.click('.mk-save summary')
        with p.expect_download() as d:
            click(name)
        return d.value.path().read_bytes()

    def upload(data):
        p.set_input_files('#mkFile', dict(name='market.json', mimeType='application/json', buffer=data))

    # First launch from the unchanged default lobby, then toggle seats in the modal.
    click('stockSetup')
    roster(defaults)
    p.check('#mkTalk')
    toggle('仅选', 'Qwen')
    roster(['Qwen'])
    assert not p.is_checked('#mkTalk')
    p.screenshot(path=out / 'solo-setup.png')
    p.set_viewport_size({'width': 390, 'height': 844})
    toggle('加入', 'Kimi')
    roster(['Qwen', 'Kimi'])
    toggle('移除', 'Kimi')
    roster(['Qwen'])
    assert p.locator('#modal').evaluate('x=>x.scrollWidth<=x.clientWidth')
    p.screenshot(path=out / 'solo-mobile.png')
    p.set_viewport_size({'width': 1260, 'height': 860})
    click('mkEmpty')
    roster([])
    expect(p.locator('#mkNotice')).to_contain_text('至少选择')
    p.fill('#mkName', '测试席')
    click('mkAdd')
    roster(['测试席'])
    p.fill('#mkName', '  测试席  ')
    click('mkAdd')
    roster(['测试席'])
    expect(p.locator('#mkNotice')).to_contain_text('重复')
    click('mkDefaults')
    for name in add + ['Claude Fable']:
        toggle('加入', name)
    roster(defaults + add + ['Claude Fable'])
    assert p.is_disabled('#mkAdd') and p.is_disabled('button[aria-label="加入 Gemini 4 Hydrogen"]')
    click('close')

    for goal in [3, 2, 6, 1]:
        click('stockSetup')
        current = defaults.copy()
        roster(current)
        for name in remove[:5 if goal == 6 else 6 - goal]:
            toggle('移除', name)
            current.remove(name)
            roster(current)
        if goal == 6:
            for name in add:
                toggle('加入', name)
                current.append(name)
                roster(current)
        g = launch(current)
        if goal != 1:
            click('mkHome')

    for r in range(1, 13):
        text = prompt()
        assert '第 ' + str(r) + '/12 轮' in text and '系统新闻 ' in text
        o = json.loads(text.splitlines()[-1])
        assert '-trade-1-' in o['ticket'] and o['orders'] == []
        o['public'] = '观察本期零售业的预期差。'
        if r in [1, 2]:
            o['orders'] = [{'code': 'SP', 'qty': 100 if r == 1 else -100}]
        p.fill('#mkRaw', json.dumps(o, ensure_ascii=False))
        click('mkSubmit')
        assert len(stored()['events']) == r
        expect(p.locator('.mk-summary')).to_contain_text('第 ' + str(r) + ' 轮')
        if r == 1:
            before = prompt()
            assert '"SP":100' in before
            backup = download('mkBackup')
            p.reload()
            p.wait_for_selector('#mkCopy')
            assert before == prompt()
            upload(backup)
            expect(p.locator('#toast')).to_contain_text('已恢复')
            assert before == prompt()
        if r == 6:
            p.screenshot(path=out / 'solo-trade.png')
    expect(p.locator('.mk-final')).to_contain_text(g['seed'])
    click('mkVerify')
    expect(p.locator('#toast')).to_contain_text('核算通过')
    replay = download('mkExport')
    data = json.loads(replay)
    assert data['names'] == ['Qwen'] and data['commit'] == g['commit']
    assert len(data['ledger']) == 12
    assert data['ledger'][1]['trades'][0]['wallet']['shares'] == [0] * 6
    upload(replay)
    expect(p.locator('#toast')).to_contain_text('重算一致')
    click('mkPrev')
    assert g['seed'] not in p.content()
    click('mkHome')
    print('PASS solo 12 rounds, prompts, backup, reload, replay and verification', flush=True)

    # Empty names must respect lobby checkboxes, even if every seat is off.
    for i in [0, 1, 2, 3, 5]:
        p.uncheck('#on' + str(i))
    click('stockSetup')
    roster(['Qwen'])
    click('close')
    p.uncheck('#on4')
    click('stockSetup')
    roster([])
    click('close')
    click('more')
    p.fill('#name12', '候补测试')
    p.check('#on12')
    click('stockSetup')
    roster(['候补测试'])
    click('close')
    click('clear12')
    click('stockSetup')
    roster([])
    assert not errors, errors
    print('PASS lobby checkboxes, add, remove and zero seats', flush=True)
    b.close()
