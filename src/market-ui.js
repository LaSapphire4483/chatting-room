// The market has a separate journal and never reads the identity or role cards.
function mkRoom({ root, modal, toast, click, showScreen, send, home, roster }) {
  const storage = 'amx1:' + location.pathname;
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
      '交易规则 · AMX1',
      '<p>' +
        mkRules +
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
        '</table></div><p>开局承诺使用 SHA-256，输入为 UTF-8 编码的紧凑 JSON 数组 [“AMX1”,轮数,名称数组,是否讨论,是否演示,种子]，请在首轮前保存原承诺。赛后导入公开回放可重算。主持人持有私档，必须可信。仅供虚构游戏。</p>',
    );
  }
  function setup() {
    const active = roster().filter((x) => x.enabled),
      list = active.some((x) => x.name.trim()) ? active.map((x) => x.name.trim()) : officeCast;
    prior = read();
    modal(
      'AI 股神大赛',
      '<p>每人 100 万虚拟资金，6 家虚构公司，按收盘总资产排名。全程离线。使用大厅启用席位，空名单默认六人。每个 AI 请用独立窗口。</p><div class="mk-roster">' +
        list.map((x) => '<span>' + portrait(x) + esc(x || '待填型号') + '</span>').join('') +
        '</div>' +
        '<p>返回大厅可更换参赛者。正式局独立自动保存一局，演示不占存档。</p><label>比赛轮数　<input id="mkRounds" type="number" min="3" max="15" value="12">　3～15 轮</label><label><input type="checkbox" id="mkTalk"> 每轮先讨论再下单，每人两次复制</label><p>默认每人一次，收盘后公布理由。系统自动生成隐蔽种子，赛后公开。不要把主持人备份交给参赛者。</p><div class="mk-actions">' +
        btn('mkStart', '生成开局承诺', 'primary') +
        (prior ? btn('mkResume', '继续上次对局', 'soft') : '') +
        mkImport +
        '</div>',
    );
    imports();
    act('mkResume', resume);
    act('mkStart', async () => {
      if (prior && !confirm('开新局将替换上次股神大赛自动存档。请确保已导出需要的备份。')) return;
      const s = await mkCreate(list, $('mkRounds').valueAsNumber, $('mkTalk').checked);
      if (!$('mkStart')) return;
      modal(
        '开局承诺已生成',
        '<p>请在发放第一条提示前保留这份 SHA-256 承诺。开赛后它也会出现在全部选手提示和观众窗口，完赛时公布种子。</p><code class="mk-code">' +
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
          ? '<p>可离线导出全部已成交订单、结算与种子。请对照原始开局承诺。</p>' +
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
