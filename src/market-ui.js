// The market has a separate journal and never reads the identity or role cards.
function mkRoom({ root, modal, toast, click, showScreen, send, home, roster }) {
  const storage = 'amx3:' + location.pathname;
  let session,
    at = null,
    prior = null,
    warning = '',
    busy = false;
  const read = () => {
    try {
      return localStorage.getItem(storage);
    } catch {
      return null;
    }
  };
  function persist() {
    if (session.g.demo || session.replay) return;
    try {
      check(read() === prior, '其他窗口已更新，请导出后刷新');
      const raw = JSON.stringify(session.g);
      localStorage.setItem(storage, raw);
      prior = raw;
      warning = '';
    } catch (e) {
      warning = '未保存，请导出备份。' + e.message;
    }
  }
  function act(id, fn) {
    click(id, async () => {
      if (busy) return;
      busy = true;
      try {
        await fn();
      } catch (e) {
        toast(e.message);
      } finally {
        busy = false;
      }
    });
  }
  function enter(s) {
    $('modal')?.remove();
    session = s;
    at = s.replay ? s.history.length : null;
    if (!s.g.demo && !s.replay) {
      persist();
      history.replaceState(null, '', '#market');
    }
    draw();
    window.scrollTo(0, 0);
  }
  const mkImport =
    '<label class="mk-file">导入备份或回放<input hidden id="mkFile" type="file" accept=".json"></label>';
  function imports() {
    $('mkFile').onchange = async (e) => {
      const input = e.target,
        file = input.files[0];
      if (!file || busy) return;
      busy = true;
      try {
        check(file.size < 6 * 1024 * 1024, '文件过大');
        const data = parseJSON(await file.text());
        const next = await mkRestore(data);
        if (
          !next.replay &&
          !next.g.demo &&
          !confirm('将恢复这个主持人存档并更新当前股神自动存档，确定继续？')
        )
          return;
        if (next.replay && session && session.phase !== 'end' && session.g.commit === next.g.commit)
          throw Error('当前对局尚未结束，请勿提前查看种子');
        enter(next);
        toast(next.replay ? '种子承诺与逐轮账本重算一致。请对照开局时留存的承诺。' : '已恢复股神大赛');
      } catch (e) {
        toast('导入失败 · ' + e.message);
      } finally {
        input.value = '';
        busy = false;
      }
    };
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('已复制');
      $('mkRaw')?.focus({ preventScroll: true });
    } catch {
      if ($('mkLaunch')) {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('.mk-code'));
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        toast('已选中承诺，请手动复制');
        return;
      }
      modal('请手动复制', '<textarea id="mkManual" readonly rows="12"></textarea>');
      $('mkManual').value = text;
      $('mkManual').select();
    }
  }
  function rulesPanel() {
    modal(
      '交易规则 · AMX' + session.g.version + (session.g.version < 3 ? ' 旧规则' : ''),
      '<p>' +
        mkRuleText(session.g.version) +
        '</p><p>盘前讨论和下单分别同时公布。每一阶段交齐前，后提交者看不到本阶段其他人的提交。可以不交易。末轮持股按收盘价计值，清算持股注销。净流是模拟现金流指数。涨跌颜色为绿涨、橙跌。</p><div class="table"><table><tr><th>公司</th><th>降息敞口</th><th>金属涨价</th><th>传导来源</th></tr>' +
        mkFirms
          .map(
            (f, j) =>
              '<tr><td>' +
              f.code +
              ' ' +
              f.name +
              '</td><td>' +
              mkSign(f.credit) +
              '</td><td>' +
              mkSign(f.metal) +
              '</td><td>' +
              mkFirms[mkLinks[j]].code +
              '</td></tr>',
          )
          .join('') +
        '</table></div><p>开局承诺使用 SHA-256，输入为 UTF-8 编码的紧凑 JSON 数组 ' +
        (session.g.version === 1
          ? '["AMX1",轮数,名称数组,是否讨论,是否演示,种子]'
          : session.g.version === 3
            ? '["AMX3",轮数,名称数组,是否讨论,是否演示,[40,50,75,4,6],种子]'
            : '["AMX2",轮数,名称数组,是否讨论,是否演示,[40,50,75],种子]') +
        '，请在首轮前保存原承诺。赛后导入公开回放可重算。主持人持有私档，必须可信。仅供虚构游戏。</p>',
    );
  }
  function setup() {
    const slots = roster();
    const defaults = [...new Set([...officeCast, ...artSource.images.map((x) => x.name)])];
    // An untouched draft has six enabled but unnamed seats. Respect each
    // checkbox individually, including when all of them have been cleared.
    const blank = !slots.some((x) => x.name.trim());
    const initial = slots
      .map((x, i) => (x.enabled ? x.name.trim() || (blank ? defaults[i] : '') : ''))
      .filter(Boolean);
    const options = new Map();
    for (const name of [...initial, ...defaults, ...slots.map((x) => x.name.trim())]) {
      if (name && !options.has(clean(name))) options.set(clean(name), name);
    }
    const picked = new Set(initial.map(clean));
    prior = read();
    modal(
      'AI 股神大赛',
      `
      <p>AMX3 · 每轮 4～6 条报道，真伪混合，收盘核查。100 万起步，费率 0.4%，单股上限 50%。</p>
      <div class="mk-picker-head"><h3>参赛选手　<span id="mkSeats" aria-live="polite"></span></h3>
      ${btn('mkDefaults', '默认 6 人', 'soft')}${btn('mkEmpty', '清空')}</div>
      <p>点头像加入或移除，点「仅选」直接单人试玩。只调整本局。</p>
      <div id="mkRoster" class="mk-roster"></div>
      <div class="mk-custom"><input id="mkName" maxlength="36" aria-label="自定义选手名称" placeholder="输入其他型号或自定义名称">${btn('mkAdd', '＋ 添加选手')}</div>
      <div id="mkNotice" role="status"></div>
      <label>比赛轮数　<input id="mkRounds" type="number" min="3" max="15" value="12">　3～15 轮</label>
      <label><input type="checkbox" id="mkTalk"> 每轮先讨论再下单 <small id="mkTalkHint"></small></label>
      <p>每席每轮一份私有调查，赛后统一公开。请用独立会话，勿分享私档。</p>
      <div class="mk-actions">${btn('mkStart', '生成开局承诺', 'primary')}${prior ? btn('mkResume', '继续上次对局', 'soft') : ''}${mkImport}</div>`,
    );
    $('modal').classList.add('mk-setup');
    const list = () => [...options].filter(([key]) => picked.has(key)).map(([, name]) => name);
    function update(message = '') {
      const n = picked.size;
      const error = !n
        ? '请至少选择 1 位选手。'
        : n > 12
          ? '最多选择 12 人，请移除多余选手。'
          : list().some((name) => name.length > 36)
            ? '请移除超过 36 字的名称并重新添加。'
            : '';
      $('mkSeats').textContent = n + ' / 12 人';
      $('mkStart').disabled = !!error;
      $('mkNotice').textContent = message || error || (n === 12 ? '已满 12 人，移除一位后可更换。' : '');
      $('mkTalk').disabled = n < 2;
      if (n < 2) $('mkTalk').checked = false;
      $('mkTalkHint').textContent = n === 1 ? '单人直接下单，每轮一次复制' : '至少 2 人，每人两次复制';
      $('mkAdd').disabled = n >= 12;
      const cards = $('mkRoster').children;
      [...options.keys()].forEach((key, i) => {
        const on = picked.has(key);
        const button = cards[i].firstElementChild;
        button.setAttribute('aria-pressed', on);
        button.disabled = !on && n >= 12;
        button.lastElementChild.textContent = on ? '−' : '＋';
        button.setAttribute('aria-label', (on ? '移除 ' : '加入 ') + options.get(key));
      });
    }
    function renderOptions() {
      $('mkRoster').innerHTML = [...options]
        .map(
          ([, name], i) =>
            `<div><button type="button" data-pick="${i}">${portrait(name)}<b>${esc(name)}</b><span></span></button><button type="button" data-only="${i}" aria-label="仅选 ${esc(name)}">仅选</button></div>`,
        )
        .join('');
    }
    renderOptions();
    update(picked.size < initial.length ? '已合并重复名称。' : '');
    $('mkRoster').onclick = (e) => {
      const target = e.target.closest('button');
      if (!target || target.disabled) return;
      const { pick, only } = target.dataset;
      const key = [...options.keys()][Number(pick ?? only)];
      if (only !== undefined) picked.clear();
      if (picked.has(key)) picked.delete(key);
      else picked.add(key);
      update();
    };
    click('mkEmpty', () => {
      picked.clear();
      update();
    });
    click('mkDefaults', () => {
      picked.clear();
      officeCast.forEach((name) => picked.add(clean(name)));
      update();
    });
    click('mkAdd', () => {
      const input = $('mkName'),
        name = input.value.trim(),
        key = clean(name);
      if (!line(name, 36)) return update('请输入 1～36 字的选手名称。');
      if (picked.has(key)) return update('该选手已在本局，无需重复添加。');
      if (!options.has(key)) {
        options.set(key, name);
        renderOptions();
      }
      picked.add(key);
      input.value = '';
      update();
    });
    $('mkName').onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        $('mkAdd').click();
      }
    };
    imports();
    act('mkResume', resume);
    act('mkStart', async () => {
      if (prior && !confirm('开新局将替换上次股神大赛自动存档。请确保已导出需要的备份。')) return;
      const s = await mkCreate(list(), $('mkRounds').valueAsNumber, $('mkTalk').checked);
      if (!$('mkStart')) return;
      modal(
        '开局承诺已生成 · AMX3',
        '<p><b>' +
          s.g.names.length +
          ' 人 · ' +
          s.g.rounds +
          ' 轮</b>　' +
          esc(s.g.names.join('、')) +
          '</p><p>请在发放第一条提示前保留这份 SHA-256 承诺。开赛后它也会出现在全部选手提示和观众窗口，完赛时公布种子。</p><code class="mk-code">' +
          s.g.commit +
          '</code><div class="mk-actions">' +
          btn('mkCommitCopy', '复制承诺') +
          btn('mkLaunch', '进入第 1 轮', 'primary') +
          '</div>',
      );
      act('mkCommitCopy', () => copyText(s.g.commit));
      act('mkLaunch', () => enter(s));
    });
  }
  async function resume() {
    prior = read();
    check(prior, '没有股神存档，请导入备份');
    const saved = await mkRestore(parseJSON(prior));
    enter(saved);
  }
  function demoTo(n) {
    while (session.history.length < n) mkSubmit(session, mkBot(session));
  }
  async function demo() {
    prior = read();
    session = await mkCreate(officeCast, 12, false, true);
    demoTo(5);
    enter(session);
  }
  function desk(d) {
    const s = session,
      n = s.pending.length;
    if (at !== null || s.phase === 'end') {
      const k = at ?? s.history.length;
      return (
        '<h3>逐轮回放</h3><p>0 为开局，之后按收盘轮次回看。</p><input type="range" id="mkSeek" min="0" max="' +
        s.history.length +
        '" value="' +
        k +
        '" aria-label="按轮回放"><div class="mk-actions">' +
        btn('mkPrev', '上一轮', '', k ? '' : 'disabled') +
        '<b>' +
        k +
        ' / ' +
        s.history.length +
        '</b>' +
        btn('mkNext', '下一轮', '', k === s.history.length ? 'disabled' : '') +
        '</div>' +
        (!s.replay && s.phase !== 'end' ? btn('mkReturn', '返回当前交易', 'primary full') : '') +
        (s.phase === 'end'
          ? '<p>可离线导出全部已成交订单、结算、种子及本局调查记录。请对照原始开局承诺。</p>' +
            btn('mkExport', '导出公开回放', 'primary full') +
            btn('mkVerify', '重新核算整场', 'soft full')
          : '')
      );
    }
    const w = d.wallets[n];
    return `<div class="mk-person">${portrait(d.names[n])}<div><small>当前窗口 · 第 ${n + 1} / ${d.names.length} 席</small><h3>${esc(d.names[n])}</h3></div></div>
  <div class="mk-meter"><b style="width:${(n / d.names.length) * 100}%"></b></div>
  <div class="mk-cash">可用现金　<b>${mkFmt(w.cash)} 元</b><p>${
    w.shares
      .map((qty, j) => (qty ? mkFirms[j].code + ' ' + qty + ' 股' : ''))
      .filter(Boolean)
      .join('　') || '暂未持股'
  }</p></div>
  ${btn('mkCopy', s.phase === 'talk' ? '复制盘前讨论提示' : '复制下单提示', 'primary full')}
  ${s.g.version >= 2 ? '<small>提示含本席专属调查，请核对窗口后粘贴。赛后公开核对。</small>' : ''}
  <label>粘贴本席 JSON<textarea id="mkRaw" rows="4" placeholder="自动校验编号、现金、持股和订单…" spellcheck="false"></textarea></label>
  <div id="mkStatus" role="status">已收 ${n} 份，交齐后统一${s.phase === 'trade' ? '成交' : '公开讨论'}。</div>
  ${btn('mkSubmit', s.phase === 'talk' ? '确认发言' : '确认密封提交', 'primary full', 'disabled')}
  <div class="mk-actions">${btn('mkHold', s.phase === 'talk' ? '缺席' : '缺席 · 不交易')}${btn('mkUndo', '撤销上一份', '', n ? '' : 'disabled')}</div>
  ${s.g.demo ? '<div class="mk-actions">' + btn('mkSim', '模拟本轮', 'soft') + btn('mkAll', '模拟到完赛', 'soft') + '</div>' : ''}
  ${s.history.length ? btn('mkHistory', '查看已结算轮次', 'full') : ''}`;
  }
  function draw() {
    const s = session,
      d = mkFrame(s, at ?? s.history.length, at !== null || s.replay);
    send(d);
    root.innerHTML = `<div class="mk"><div class="mk-nav">${mkLogo}<small class="grow">${s.replay ? '只读回放 · 已核算' : s.g.demo ? '合成演示 · 不存档' : esc(warning || '已自动保存')}　仅限虚拟交易</small>
  ${btn('mkRules', '交易规则')}${btn('mkScreen', '观众窗口', 'soft')}${btn('mkHome', '大厅')}</div>
  <div class="mk-wrap">${mkBoard(d)}<aside class="mk-desk mk-panel">${desk(d)}
  <details class="mk-save"><summary>存档与验证</summary><div class="mk-actions">${!s.replay ? btn('mkBackup', '私有备份 · 含种子') : ''}${mkImport}</div>
  <p>私档包含全部密封订单和未来行情种子，切勿录屏或分享。回放在完赛后生成。</p></details></aside></div></div>`;
    imports();
    click('mkRules', rulesPanel);
    click('mkScreen', showScreen);
    click('mkHome', () => {
      session = null;
      history.replaceState(null, '', location.href.split('#')[0]);
      home();
      window.scrollTo(0, 0);
    });
    click('mkBackup', () => download('股神大赛-主持人私档-勿分享.json', JSON.stringify(s.g)));
    click('mkExport', () => download('股神大赛-公开回放.json', JSON.stringify(mkReplay(s))));
    act('mkVerify', async () => {
      await mkRestore(mkReplay(s));
      toast('核算通过 · SHA-256 承诺、逐笔成交和所有收盘结果一致');
    });
    function seek(k) {
      at = k;
      draw();
    }
    click('mkHistory', () => seek(s.history.length));
    click('mkReturn', () => seek(null));
    click('mkPrev', () => seek((at ?? s.history.length) - 1));
    click('mkNext', () => seek((at ?? s.history.length) + 1));
    if ($('mkSeek')) $('mkSeek').onchange = (e) => seek(+e.target.value);
    if (!$('mkRaw')) return;
    act('mkCopy', () => copyText(mkPrompt(s)));
    const raw = $('mkRaw');
    raw.oninput = () => {
      $('mkSubmit').disabled = true;
      try {
        const { reply, preview } = mkParse(s, raw.value);
        $('mkStatus').textContent =
          '将公开 · ' +
          reply.public +
          (preview ? '\n密封 · ' + mkFills(preview.fills) + '\n成交后现金 ' + mkFmt(preview.cash) : '');
        $('mkSubmit').disabled = false;
      } catch (e) {
        $('mkStatus').textContent = e instanceof SyntaxError ? '请粘贴完整 JSON' : e.message;
      }
    };
    const update = () => {
      persist();
      draw();
    };
    click('mkSubmit', () => {
      mkSubmit(s, mkParse(s, raw.value).reply);
      update();
    });
    click('mkHold', () => {
      if (confirm('确认该席缺席？不会产生交易。')) {
        mkSubmit(s, { ...mkTemplate(s), public: '本次缺席。' });
        update();
      }
    });
    click('mkUndo', () => {
      mkUndo(s);
      update();
    });
    click('mkSim', () => {
      demoTo(s.history.length + 1);
      update();
    });
    click('mkAll', () => {
      demoTo(s.g.rounds);
      update();
    });
  }
  return { setup, resume, demo };
}
