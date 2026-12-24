// The spectator entry returns before any storage access or host initialization.
const root = $('app');
if (location.hash === '#clean') {
  root.innerHTML = '<div class="empty">纯净画面已暂停 · 双击返回主持台</div>';
  root.ondblclick = () => {
    location.hash = '';
    location.reload();
  };
} else if (location.hash.startsWith('#screen-')) {
  document.title = 'AI 假面聊天室 · 观众';
  const token = location.hash.slice(8);
  let stamp = 0;
  function empty() {
    root.innerHTML = '<div class="empty">等待主持台同步…</div>';
  }
  empty();
  let port;
  function receive(e) {
    if (e.data?.token !== token) return;
    stamp = Date.now();
    if (e.data.frame) paintScreen(e.data.frame);
    else if (!e.data.ping) empty();
  }
  function request() {
    if (!window.opener) return;
    port?.close();
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = receive;
    window.opener.postMessage({ ready: token }, '*', [channel.port2]);
  }
  request();
  setInterval(() => {
    if (Date.now() - stamp > 3500) {
      empty();
      request();
    }
  }, 1200);
  root.ondblclick = () => document.documentElement.requestFullscreen().catch(() => {});
} else host();

function host() {
  const fresh = () => ({
    label: '我的名单',
    slots: Array.from({ length: 12 }, (_, i) => ({ enabled: i < 6, name: '', memo: '' })),
    title: '假面之夜',
    company: false,
    pace: 3,
    duel: false,
    rounds: 10,
    extras: '',
    draw: false,
  });
  let db = { games: [], draft: fresh(), templates: [], current: null },
    g,
    s,
    mode = 'lobby',
    screen,
    token,
    cleanView = false,
    analysis = false,
    broadcast = false,
    frame = null,
    manual = false,
    parsed = null,
    saveIssue = '',
    reserve = false,
    timer,
    toastTimer,
    play,
    filter = '';
  try {
    const saved = loadDB();
    if (saved) db = saved;
    else saveIssue = '此路径无存档。若移动过文件，请导入完整备份。';
  } catch {
    saveIssue = '无法读取存档，请导入备份并手动导出。';
  }
  const click = (id, fn) => {
    if ($(id))
      $(id).onclick = () => {
        try {
          fn();
        } catch (err) {
          toast(err.message);
        }
      };
  };
  const set = (id, html) => {
    if ($(id)) $(id).innerHTML = html;
  };
  const val = (id) => $(id).value;
  function toast(msg) {
    clearTimeout(toastTimer);
    $('toast')?.remove();
    const el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    ($('modal')?.open ? $('modal') : document.body).append(el);
    toastTimer = setTimeout(() => el.remove(), 4300);
  }
  function save() {
    try {
      saveDB(db);
      saveIssue = '';
    } catch (err) {
      saveIssue =
        '未保存 · ' + (err.message.includes('其他窗口') ? err.message : '存储不可用或已满，请手动导出');
    }
    set('saved', saveStatus());
  }
  const saveStatus = () =>
    saveIssue
      ? '<span class="bad">' + esc(saveIssue) + '</span>'
      : '<span class="ok">● 已自动保存</span>';
  function modal(title, content) {
    $('toast')?.remove();
    $('modal')?.remove();
    const el = document.createElement('dialog');
    el.id = 'modal';
    el.innerHTML =
      '<div class="row"><h2 class="grow">' +
      esc(title) +
      '</h2>' +
      btn('close', '关闭') +
      '</div>' +
      content;
    document.body.append(el);
    el.onclose = () => el.remove();
    el.showModal();
    click('close', () => el.remove());
  }
  function header(actions) {
    return `<header>${logo}<span class="grow" id="saved">${saveStatus()}</span>${actions}
 <input hidden type="file" id="file" accept=".json">${btn('import', '导入')}</header>`;
  }
  function bindImport() {
    click('import', () => $('file').click());
    $('file').onchange = async () => {
      const file = $('file').files[0];
      if (!file) return;
      try {
        check(file.size < 32 * 1024 * 1024, '文件过大');
        const x = parseJSON(await file.text());
        if (x.kind === 'public') {
          startReplay(readPublic(x), true);
          return;
        }
        restore(x);
        const conflict = db.games.some((a) => a.id === x.id);
        if (conflict) {
          x.id = uid();
          x.title = x.title.slice(0, 54) + ' · 副本';
        }
        openGame(x, true);
        toast(conflict ? '同 ID，已作为副本导入' : '完整存档已恢复');
      } catch (err) {
        toast('导入失败，原局已保留 · ' + err.message);
      } finally {
        if ($('file')) $('file').value = '';
      }
    };
  }
  function openGame(game, insert = false) {
    g = game;
    s = restore(g);
    if (insert) db.games.unshift(g);
    $('toast')?.remove();
    db.current = g.id;
    analysis = broadcast = false;
    mode = 'game';
    filter = '';
    save();
    render(false);
  }
  function seatIcon(name) {
    const badge = portraitMatch(name).badge;
    return name.trim() ? portrait(name) + (badge ? '<small>' + badge + '</small>' : '') : '';
  }
  function modelMenu(i, slots) {
    const input = $('name' + i),
      trigger = $('choose' + i);
    const menu = document.createElement('div');
    menu.id = 'modelMenu';
    menu.setAttribute('popover', 'auto');
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', '选择参赛型号');
    const names = artSource.images.map((x) => x.name);
    menu.innerHTML = names
      .map((name, j) => {
        const used = slots.findIndex((x, k) => k !== i && x.enabled && clean(x.name) === clean(name));
        return (
          '<button role="option" aria-selected="' +
          (clean(input.value) === clean(name)) +
          '" type="button" data-model="' +
          j +
          '">' +
          portrait(name) +
          modelLabel(name) +
          (used < 0 ? '' : '<small>席位 ' + (used + 1) + '</small>') +
          '</button>'
        );
      })
      .join('');
    root.append(menu);
    trigger.setAttribute('aria-expanded', 'true');
    const close = () => {
      if (menu.matches(':popover-open')) menu.hidePopover();
      menu.remove();
      trigger.setAttribute('aria-expanded', 'false');
    };
    menu.ontoggle = (e) => {
      if (e.newState === 'closed' && menu.isConnected) close();
    };
    const bounds = input.closest('.seat-model').getBoundingClientRect();
    const below = innerHeight - bounds.bottom - 10,
      above = bounds.top - 10,
      up = below < 258 && above > below;
    const width = Math.min(innerWidth - 20, Math.max(285, bounds.width));
    Object.assign(menu.style, {
      width: width + 'px',
      left: Math.max(10, Math.min(bounds.left, innerWidth - width - 10)) + 'px',
      maxHeight: Math.min(346, Math.max(96, up ? above : below)) + 'px',
      [up ? 'bottom' : 'top']: (up ? innerHeight - bounds.top + 4 : bounds.bottom + 4) + 'px',
    });
    const buttons = [...menu.querySelectorAll('button')];
    buttons.forEach(
      (b, j) =>
        (b.onclick = () => {
          input.value = names[j];
          input.dispatchEvent(new Event('input'));
          close();
          input.focus();
        }),
    );
    menu.onkeydown = (e) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        close();
        trigger.focus();
        return;
      }
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        buttons[
          (buttons.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
            buttons.length
        ].focus();
      }
    };
    menu.showPopover();
    const selected = menu.querySelector('[aria-selected=true]') || buttons[0];
    selected.focus({ preventScroll: true });
    menu.scrollTop = Math.max(0, selected.offsetTop - menu.clientHeight / 2);
  }
  function lobby() {
    $('toast')?.remove();
    mode = 'lobby';
    db.current = null;
    g = s = null;
    broadcast = analysis = false;
    frame = null;
    sync();
    const d = db.draft;
    d.pace ??= 3;
    const standard = !d.duel && !d.company;
    const newDeck = () => shuffledDeck((cards) => shuffle(cards));
    d.topicDeck ??= newDeck();
    const seat = (x, i) => `<div class="seat ${x.enabled ? 'enabled' : ''}">
 <label><input type="checkbox" id="on${i}" ${x.enabled ? 'checked' : ''}> ${String(i + 1).padStart(2, '0')}</label>
 <div class="seat-model"><span class="mini-face" id="face${i}">${seatIcon(x.name)}</span><input id="name${i}" aria-label="席位 ${i + 1} 型号" placeholder="选择或输入型号" maxlength="100" value="${esc(x.name)}">${btn('choose' + i, '⌄', 'choose-model', 'aria-label="席位 ' + (i + 1) + ' 选择头像与型号" aria-haspopup="listbox" aria-expanded="false"')}</div>
 <input id="memo${i}" aria-label="席位 ${i + 1} 备注" placeholder="窗口备注 · 仅主持人" maxlength="160" value="${esc(x.memo)}">
 ${btn('clear' + i, '×', 'icon', 'aria-label="清空席位 ' + (i + 1) + '"')}</div>`;
    root.innerHTML =
      header(
        btn('gallery', '头像图鉴') +
          btn('demo', '体验演示局', 'soft') +
          btn('history', '我的对局 · ' + db.games.length),
      ) +
      `<div class="lobby"><section class="hero"><div><small>AI MASQUERADE　/　游戏大厅</small><h1>谁藏在面具后？</h1><p>你来主持，AI 来猜。复制发言，开启一场匿名群聊。</p></div><div class="art">${[1, 4, 0, 2, 3].map((x) => bot(x)).join('')}</div></section>
 <section class="office-banner mk-banner"><div class="mk-emblem">${mkIcon(6)}</div><div class="grow"><strong>AI 股神大赛</strong><div>100 万虚拟资金 · 6 家虚构公司 · 密封下单，同价成交</div></div>${btn('stockDemo', '试玩股神大赛', 'trial')}${btn('stockSetup', '开局与存档', 'office-select')}</section>
 <section class="office-banner"><div class="cast">${officeCast.slice(0, 3).map(portrait).join('')}</div><div class="grow"><strong>AI 身份迷局　·　今天谁被裁员？</strong><div>6 个 AI 公开亮相，暗中争取各自的利益。8 次表决决定公司的命运。</div></div>${btn('companyDemo', '试玩公司局', 'trial')}${btn('officeSetup', d.company ? '已选择公司局 ↓' : '设置正式局', 'office-select')}</section>
 <div class="setup"><section class="panel"><div class="row wrap"><h2 class="grow">参赛席位</h2>${btn('example', '示例名单', 'soft')}${btn('bulk', '批量粘贴')}${btn('templates', '名单模板')}</div>
 <p id="summary"></p>
 <div class="seat labels"><b>启用</b><b>真实型号</b><b>窗口备注</b></div>
 ${d.slots.slice(0, 6).map(seat).join('')}
 <details id="reserve" ${reserve ? 'open' : ''}><summary>备用席位 · ${d.slots.length - 6}</summary>${d.slots
   .slice(6)
   .map((x, i) => seat(x, i + 6))
   .join('')}</details>
 ${d.slots.length < 26 ? btn('more', '＋ 添加席位', 'link') : ''}</section>
 <section class="panel settings"><h2>本局设置</h2><label>公开局名<input id="title" maxlength="60" value="${esc(d.title)}"></label>
 <label>比赛模式</label><div class="switch">${btn('multi', '标准群聊', d.duel || d.company ? '' : 'active')}${btn('company', '公司局', d.company ? 'active' : '')}${btn('duel', '双人对决', d.duel ? 'active' : '')}</div>
 ${d.duel ? `<label><input type="checkbox" id="draw" ${d.draw ? 'checked' : ''}> 从启用席随机抽两名</label><p>未抽中的已启用型号也进入候选池。指定出场时只启用两位。</p><label>仅干扰型号 · 每行一个<textarea id="extras" rows="4" placeholder="合计至少 6 个不同型号">${esc(d.extras)}</textarea></label>` : ''}
 ${d.company ? '<p class="tip">公司局 · 6 人 8 轮<br>公开型号，暗猜职位。各领一张职位卡和一张目的卡。每次回复附一票，轮末自动开票，剧情随之推进。</p>' : ''}
 <label>比赛轮数 <small>${d.company ? '剧本固定' : '3 – 30 轮'}</small><input id="rounds" ${d.company ? 'disabled' : ''} type="number" min="3" max="30" value="${esc(d.rounds)}"></label>
 ${standard ? `<div class="topic-setup"><label>话题节奏<select id="pace"><option value="3" ${d.pace === 3 ? 'selected' : ''}>每 3 轮同题</option><option value="2" ${d.pace === 2 ? 'selected' : ''}>每 2 轮同题</option><option value="0" ${!d.pace ? 'selected' : ''}>全程自由聊</option></select></label><div class="row"><small id="topicPlan" class="grow"></small>${btn('previewTopics', '预览题目', 'link')}</div></div>` : ''}
 <div class="tip"><b>开局前准备</b><p>${d.duel ? '' : '多人局可主动揭露。猜中加分，对手明牌出局。猜错扣分，首次仅在轮末提示，第二次立即明牌出局。出局者仍陪聊。'}轮末默认展示判断小结，可预览或隐藏。每位 AI 单独新建对话，关闭跨聊天记忆和个性化，避免共享上下文。无法使用临时对话时，尽量隔离账号或工作区。页面无法阻断平台记忆。</p></div>
 ${btn('start', '抽签并开局　→', 'primary full')}${btn('rules', '查看比赛规则', 'link full')}</section></div></div>`;
    bindImport();
    click('gallery', () => {
      modal('头像图鉴', portraitGrid(artSource.images.map((x) => x.name)) + artInfo());
      $('modal').classList.add('gallery');
    });
    const summary = () => {
      if (standard) {
        const picks = topicRounds(d.rounds, d.pace);
        set(
          'topicPlan',
          picks.length ? '第 ' + picks.join('、') + ' 轮自动出题，其余轮自由聊。' : '不自动插入话题。',
        );
        $('previewTopics').hidden = !picks.length;
      }
      const count = d.slots.filter((x) => x.enabled && x.name.trim()).length,
        n = d.duel && d.draw ? Math.min(2, count) : count;
      set(
        'summary',
        '本局 <b>' +
          n +
          '</b> 人 · 备用 ' +
          d.slots.filter((x) => !x.enabled).length +
          ' 位 · 共 ' +
          n * (Number(d.rounds) || 0) +
          ' 次发言',
      );
    };
    if (standard) {
      $('pace').onchange = () => {
        d.pace = +val('pace');
        summary();
        save();
      };
      const previewTopics = () => {
        const topics = planTopics(d.rounds, d.pace, d.topicDeck);
        modal(
          '本局同题预览',
          '<p>同一轮的每位选手收到同一道题，照常发言，不增加复制次数或额外得分。开局后题目固定。</p>' +
            btn('swapTopics', '换一组', 'soft') +
            topicRounds(d.rounds, d.pace)
              .map((r) => topicHTML({ topics }, r))
              .join(''),
        );
        click('swapTopics', () => {
          const previous = d.topicDeck;
          d.topicDeck = newDeck();
          // Change every visible card, even in a three-round game.
          for (let i = 0; i < 5; i++) {
            if ([i, i + 5, i + 10].some((j) => previous[j] === d.topicDeck[j])) {
              for (const j of [i, i + 5, i + 10]) d.topicDeck[j] = previous[(j + 5) % 15];
            }
          }
          save();
          previewTopics();
        });
      };
      click('previewTopics', previewTopics);
    }
    summary();
    $('reserve').ontoggle = () => (reserve = $('reserve').open);
    d.slots.forEach((x, i) => {
      const showModels = () => {
        const prev = $('modelMenu');
        if (prev) {
          prev.remove();
          document
            .querySelectorAll('.choose-model')
            .forEach((b) => b.setAttribute('aria-expanded', 'false'));
        }
        modelMenu(i, d.slots);
      };
      click('choose' + i, showModels);
      $('name' + i).onkeydown = (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          showModels();
        }
      };
      for (const k of ['on', 'name', 'memo']) {
        const el = $(k + i);
        el.oninput = () => {
          if (k === 'on') {
            x.enabled = el.checked;
            el.closest('.seat').classList.toggle('enabled', x.enabled);
          } else {
            x[k] = el.value;
            if (k === 'name') set('face' + i, seatIcon(el.value));
          }
          summary();
          save();
        };
        el.onpaste = (e) => {
          if (k !== 'on' && /[\r\n]/.test(e.clipboardData.getData('text/plain'))) {
            e.preventDefault();
            toast('席位 ' + (i + 1) + ' 不能含换行，请用批量粘贴');
          }
        };
      }
      click('clear' + i, () => {
        Object.assign(x, { name: '', memo: '', enabled: false });
        save();
        lobby();
      });
    });
    for (const k of ['title', 'rounds', 'extras', 'draw'])
      if ($(k))
        $(k).oninput = () => {
          d[k] = k === 'draw' ? $(k).checked : k === 'rounds' ? +val(k) : val(k);
          summary();
          save();
        };
    click('stockSetup', stockDesk.setup);
    click('stockDemo', () => stockDesk.demo().catch((e) => toast(e.message)));
    click('officeSetup', () => {
      $('company').click();
      $('company').scrollIntoView({ block: 'center' });
    });
    click('companyDemo', () => {
      const game = create({
        company: true,
        title: officeTitle,
        demo: true,
        slots: officeCast.map((name) => ({ name, enabled: true })),
      });
      simulate(game, 6);
      openGame(game, true);
    });
    for (const id of ['multi', 'company', 'duel'])
      click(id, () => {
        if (d.duel !== (id === 'duel') || !!d.company !== (id === 'company')) {
          d.company = id === 'company';
          if (d.company) {
            if (d.title === '假面之夜') d.title = officeTitle;
            if (d.slots.every((x) => !x.name && !x.memo))
              officeCast.forEach((name, i) => Object.assign(d.slots[i], { name, enabled: true }));
          } else if (d.title === officeTitle) d.title = '假面之夜';
          d.duel = id === 'duel';
          d.rounds = d.company ? 8 : d.duel ? 6 : 10;
          save();
          lobby();
        }
      });
    click('more', () => {
      reserve = true;
      d.slots.push({ enabled: false, name: '', memo: '' });
      save();
      lobby();
    });
    click('example', () => {
      if (
        d.slots.some((x) => x.name || x.memo) &&
        !confirm('替换当前草稿？已保存的模板与对局不受影响。')
      )
        return;
      db.draft = fresh();
      if (standard) Object.assign(db.draft, { pace: d.pace, topicDeck: d.topicDeck, rounds: d.rounds });
      if (d.company) Object.assign(db.draft, { company: true, rounds: 8, title: officeTitle });
      (d.company ? officeCast : examples).forEach((name, i) => (db.draft.slots[i].name = name));
      save();
      lobby();
    });
    click('bulk', () => {
      modal(
        '批量填入型号',
        '<p>从第一个席位开始覆盖名称，保留原启用状态。新增席位默认停用。</p><textarea id="batch" rows="9" placeholder="每行一个型号"></textarea>' +
          btn('fill', '写入席位', 'primary'),
      );
      click('fill', () => {
        const values = names(val('batch').trim().split(/\r?\n/));
        check(values.length <= 26, '最多 26 席');
        values.forEach((name, i) => {
          d.slots[i] ??= { enabled: false, memo: '' };
          d.slots[i].name = name;
        });
        reserve = values.length > 6;
        $('modal').remove();
        save();
        lobby();
      });
    });
    click('templates', () => {
      modal(
        '名单模板',
        '<div class="row"><input id="label" maxlength="60" value="' +
          esc(d.label) +
          '">' +
          btn('store', '另存模板', 'primary') +
          btn('fresh', '新建') +
          '</div>' +
          db.templates
            .map(
              (t, i) =>
                '<article class="row"><b class="grow">' +
                esc(t.label) +
                '</b>' +
                btn('use' + i, '使用') +
                btn('del' + i, '删除') +
                '</article>',
            )
            .join(''),
      );
      const use = (t) => {
        db.draft = structuredClone(t);
        $('modal').remove();
        save();
        lobby();
      };
      click('fresh', () => use(fresh()));
      click('store', () => {
        check(line(val('label'), 60), '请填写模板名');
        d.label = val('label');
        db.templates.unshift(structuredClone(d));
        use(d);
        toast('已保存名单及备用位');
      });
      db.templates.forEach((t, i) => {
        click('use' + i, () => use(t));
        click('del' + i, () => {
          if (confirm('删除该模板？')) {
            db.templates.splice(i, 1);
            save();
            $('templates').click();
          }
        });
      });
    });
    click('history', () => modalGames());
    click('demo', () => {
      const game = create({
        title: '午夜电台',
        pace: 3,
        topicDeck: [0, 1, 2],
        demo: true,
        slots: examples.map((name) => ({ enabled: true, name })),
      });
      simulate(game, 6);
      openGame(game, true);
    });
    click('rules', () =>
      modal(
        '比赛规则',
        '<p>' +
          esc(
            rules({
              ...d,
              challenge: d.duel ? undefined : 2,
              players: d.slots.filter((x) => x.enabled),
              rounds: integer(d.rounds, 3, 30) ? d.rounds : 10,
            }),
          ) +
          '</p>',
      ),
    );
    click('start', () => {
      const game = create({
        ...d,
        extras: d.duel ? d.extras.split(/\r?\n/).filter((x) => x.trim()) : [],
      });
      modal(
        '核对抽签 · 仅主持人可见',
        game.players
          .map(
            (x, i) =>
              '<div class="row">' +
              avatar(game, alphabet[i]) +
              '<b>' +
              alphabet[i] +
              ' · ' +
              (game.office
                ? esc(game.office.models[i]) +
                  ' · ' +
                  esc(x.name) +
                  ' · ' +
                  esc(ambitions[game.office.goals[i]][0])
                : esc(x.name)) +
              '</b> ' +
              esc(x.memo) +
              '</div>',
          )
          .join('') +
          '<p>开局后名单、顺序和轮数固定。请勿将这里的映射发给选手。</p>' +
          btn('redraw', '重新抽签') +
          btn('begin', '确认开局', 'primary'),
      );
      click('redraw', () => $('start').click());
      click('begin', () => {
        $('modal').remove();
        if (game.topics) d.topicDeck = newDeck();
        openGame(game, true);
      });
    });
  }
  function modalGames() {
    modal(
      '我的对局',
      db.games
        .map(
          (x, i) =>
            `<article><b>${tag(x)}${esc(x.title)}</b><p>${x.players.length} 人 · ${x.aborted ? '已终止' : restore(x).done ? '已完赛' : '进行中'} · ${x.events.length} 条记录</p><div class="row wrap">${btn('go' + i, '继续', 'primary')}${btn('rename' + i, '重命名')}${btn('again' + i, '再来一局')}${btn('remove' + i, '删除')}</div></article>`,
        )
        .join('') || '<p>尚无对局</p>',
    );
    db.games.forEach((x, i) => {
      click('go' + i, () => {
        $('modal').remove();
        openGame(x);
      });
      click('rename' + i, () => {
        const name = prompt('公开局名', x.title);
        if (name === null) return;
        check(line(name, 60), '局名无效');
        x.title = name;
        save();
        modalGames();
      });
      click('again' + i, () => {
        const d = fresh();
        Object.assign(d, {
          title: x.title,
          duel: x.duel,
          company: !!x.office,
          pace: x.topics ? (x.topics[1] === null ? 3 : 2) : 0,
          rounds: x.rounds,
          extras: x.pool.filter((y) => !x.players.some((z) => z.name === y)).join('\n'),
        });
        d.slots.forEach((y) => (y.enabled = false));
        x.players.forEach(
          (y, j) => (d.slots[j] = { ...y, name: x.office ? x.office.models[j] : y.name, enabled: true }),
        );
        db.draft = d;
        $('modal').remove();
        save();
        lobby();
      });
      click('remove' + i, () => {
        if (confirm('确定删除该局？请先备份。')) {
          db.games.splice(i, 1);
          save();
          modalGames();
        }
      });
    });
  }
  function simulate(game, n) {
    check(game.demo);
    const sim = restore(game),
      lines = [
        '谁把群名改成午夜电台了？🌙',
        '我点一首《明天不用上班》。',
        '@选手 A 你这个愿望可比猜身份难多了。',
        '那我负责天气预报，明天局部有咖啡。☕',
        '等一下，刚刚谁说自己不喝咖啡来着？',
        '是我。我喝冰美式，算冰水吧。',
        '这个解释我给满分。',
        '谁来接下一班夜间主播？',
        '先聊聊你们最想去的城市吧。',
        '我想去一个不用调闹钟的地方。',
      ];
    while (n-- && !sim.done) {
      const p = sim.p,
        o = blank(game, sim),
        locked = Object.values(sim.locks[p]).map((x) => x.model);
      const pool = shuffle(game.pool.filter((x) => x !== person(game, p).name && !locked.includes(x)));
      o.public =
        topicSamples[game.topics?.[sim.round - 1]]?.[sim.position - 1] || lines[sim.turn % lines.length];
      o.note = [
        '接话节奏很快。',
        '对方连续反问。',
        '用词很谨慎。',
        '对方主动接梗。',
        '语气比较轻松。',
        '回复很简洁。',
      ][(sim.turn + sim.round) % 6];
      if (game.office) {
        const { pick } = assignment(game, p, sim.round);
        o.vote = sim.position === 6 ? String(1 + ((sim.round - 1) % 3)) : pick;
        o.public = officeDemoLine(sim.round, sim.position, o.vote);
      }
      o.guesses.forEach((x) => {
        x.model = sim.locks[p][x.target]?.model || pool.pop();
        x.confidence = random(81) + 20;
      });
      // The sample takes one public risk on its own predictions. It never
      // consults another player's identity to pick a winning target.
      if (game.challenge && sim.round === 2 && !sim.calls.length && o.guesses.length)
        o.expose = o.guesses.reduce((a, b) => (b.confidence > a.confidence ? b : a)).target;
      else if (canLock(game, sim) && sim.round % 2 === 0)
        o.lock = o.guesses.find((x) => !sim.locks[p][x.target])?.target || null;
      add(game, sim, { type: 'reply', player: p, reply: o });
    }
    return sim;
  }
  let audiencePort;
  try {
    token = sessionStorage.getItem('audience-token');
  } catch {}
  function sync() {
    audiencePort?.postMessage({ token, frame });
  }
  window.onmessage = (e) => {
    if (!token || e.data?.ready !== token || !e.ports[0] || (screen && screen !== e.source)) return;
    screen = e.source;
    audiencePort?.close();
    audiencePort = e.ports[0];
    sync();
  };
  setInterval(() => {
    audiencePort?.postMessage({ token, ping: true });
  }, 1200);
  window.addEventListener('pagehide', () => {
    frame = null;
    sync();
  });
  function showScreen() {
    token = uid();
    audiencePort?.close();
    audiencePort = null;
    try {
      sessionStorage.setItem('audience-token', token);
    } catch {}
    if (screen && !screen.closed) screen.close();
    screen = window.open(
      location.href.split('#')[0] + '#screen-' + token,
      '_blank',
      'popup,width=1280,height=720',
    );
    if (!screen) toast('浏览器阻止弹窗，可使用纯净全屏或公开回放');
  }
  function exitClean() {
    if (!cleanView) return;
    cleanView = false;
    history.replaceState(null, '', location.href.split('#')[0]);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (mode === 'play') drawReplay();
    else render(false);
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) exitClean();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') exitClean();
  });
  root.ondblclick = () => {
    if (cleanView) exitClean();
  };
  function pure() {
    $('toast')?.remove();
    $('modal')?.remove();
    cleanView = true;
    history.replaceState(null, '', '#clean');
    paintScreen(frame);
    document.documentElement.requestFullscreen().catch(() => {});
  }
  function controls() {
    click('screen', showScreen);
    click('pure', pure);
    click('backup', () => download('主持人完整存档-含答案-' + g.code + '.json', JSON.stringify(g)));
    click('public', () =>
      download(g.office ? '公司局公开回放.json' : '匿名聊天回放.json', JSON.stringify(publicLog(g, s))),
    );
    click('report', () => {
      const text = matchReport(g, s);
      modal(
        '赛后复盘 · 含身份答案',
        '<p>完整揭晓后可分享给参赛选手。仅含正式成绩和已结算猜测。</p><textarea id="reportText" readonly rows="12"></textarea>' +
          btn('copyReport', '复制完整复盘', 'primary'),
      );
      $('reportText').value = text;
      click('copyReport', async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast('已复制赛后复盘');
        } catch {
          if ($('reportText')) {
            $('reportText').select();
            toast('已选中，请手动复制');
          }
        }
      });
    });
    click('csv', () => download('剧透-成绩.csv', scoreCSV(g, s)));
    click('home', () => {
      db.current = null;
      save();
      lobby();
    });
    click('play', () => startReplay(publicLog(g, s), false));
    click('rules', () => modal('本局规则', '<p>' + esc(rules(g)) + '</p>'));
  }
  function recapControls() {
    $('visibility').textContent = g.hideRecaps ? '显示观众小结' : '隐藏观众小结';
    $('visibility').classList.toggle('soft', g.hideRecaps);
    click('visibility', () => {
      g.hideRecaps = !g.hideRecaps;
      broadcast = false;
      save();
      if (analysis) render(false);
      else {
        frame = screenData(g, s);
        sync();
        recapControls();
      }
      toast(g.hideRecaps ? '已从观众窗口和后续公开导出隐藏小结' : '已显示各轮观众小结');
    });
    click('recapPreview', () => {
      const draft = structuredClone(s),
        game = { ...g, events: g.events.slice() };
      const pending = parsed?.reply && $('raw');
      if (pending)
        add(game, draft, { type: 'reply', player: s.p, reply: structuredClone(parsed.reply) });
      const partial = draft.turn % s.ls.length;
      const cards = roundRecaps(game, draft, true);
      modal(
        '观众小结预览',
        '<p>' +
          (g.hideRecaps ? '当前已隐藏。' : '轮末自动展示。') +
          (g.office
            ? '显示公开 AI 头像、短句和判断强度，不公布私卡或正误。'
            : '仅显示匿名短句和判断强度，不公布型号或正误。') +
          (pending ? '含当前待确认的判断。' : '') +
          (partial ? '本轮仅预览已有条目。' : '') +
          '</p>' +
          (cards
            .reverse()
            .map((card) => recapHTML(card, g))
            .join('') || '<p>还没有选手提交。</p>'),
      );
    });
  }
  function privateView() {
    modal(
      '后台记录 · 仅主持人可见',
      '<p>真实窗口和每轮判断，请勿录屏。</p><p>' +
        (g.orderSeed === undefined ? '旧局 · 保留原排表' : '本局排表种子 · ' + g.orderSeed) +
        '</p>' +
        s.ls
          .map(
            (p) =>
              `<details><summary>${p} · ${g.office ? esc(officePlayer(g, p)) + ' · ' + assignment(g, p, s.round).goal[0] + ' · ' : ''}${esc(person(g, p).name)}　${esc(person(g, p).memo)}</summary><b>锁定</b><p>${
                Object.values(s.locks[p])
                  .map((x) =>
                    esc(x.target + ' · ' + (x.model || '未答') + ' 第 ' + x.round + ' 轮 ' + x.source),
                  )
                  .join('<br>') || '暂无'
              }</p>${analysisHTML(analysisRows(g), p)}</details>`,
          )
          .join(''),
    );
  }
  function side() {
    const order = g.orders[s.round - 1];
    return `<aside class="panel order"><div class="row"><h3 class="grow">本轮顺序</h3><small>${s.ls.length} 人</small></div><div class="queue">
 ${order.map((p, i) => `<div id="seat${p}" class="row ${s.p === p ? 'now' : ''}">${avatar(g, p)}<b>${g.office ? p + ' · ' + esc(officePlayer(g, p)) : '选手 ' + p}</b><small>${i < s.position - 1 || s.done ? '✓' : s.p === p ? '发言中' : String(i + 1).padStart(2, '0')}</small></div>`).join('')}</div>
 <div class="stack">${btn('locate', '定位当前选手', 'link')}${btn('candidates', g.office ? '职位图鉴' : '候选头像') + btn('private', '后台记录')}${btn('rules', '比赛规则')}${btn('play', '聊天回放')}
 <details><summary>导出与备份</summary>${btn('backup', '完整存档 · 含答案', 'full')}${btn('public', '公开聊天回放', 'full')}${g.stage === endStage(g) ? btn('csv', '成绩 CSV · 剧透', 'full') : ''}</details></div></aside>`;
  }
  function station() {
    if (g.aborted) return '<h2>对局已终止</h2><p>记录已保留，不结算。</p>' + btn('home2', '返回大厅');
    if (s.done)
      return `<h2>${g.stage ? '揭晓进度 ' + g.stage + ' / ' + endStage(g) : '等待揭晓'}</h2><p>先公开猜测，再逐个翻牌，最后公开命中与结果。</p>
 ${g.stage < endStage(g) ? btn('advance', !g.stage ? '展示猜测矩阵' : g.stage <= s.ls.length ? '翻开选手 ' + s.ls[g.stage - 1] : g.stage === s.ls.length + 1 ? '公布命中与轮次' : g.duel ? '公布胜负' : '公布排行榜', 'primary full') : btn('analyze', analysis ? '关闭赛后分析' : '赛后分析', 'primary full')}
 ${!g.duel && !g.office && g.stage === endStage(g) ? btn('report', '分享赛后复盘 · 含答案', 'soft full') : ''}
 <div class="row wrap">${btn('back', '上一步', '', !g.stage ? 'disabled' : '')}${btn('all', '一键揭晓')}${btn('reset', '重新播放')}</div>
 ${
   analysis
     ? g.hideRecaps
       ? '<p>观众小结已隐藏。</p>'
       : `<label>选手<select id="spotPlayer">${options(s.ls, broadcast?.by)}</select></label><label>轮次<select id="spotRound">${options(
           Array.from({ length: s.round }, (_, i) => String(i + 1)),
           String(broadcast?.round),
         )}</select></label>${btn('broadcast', '预览并展示一条', 'soft full')}${broadcast ? btn('stopSpot', '停止展示', 'full') : ''}<p>完整分析仅在主持台显示。</p>`
     : ''
 }
 ${!g.stage ? btn('undo', '撤销最后提交', 'link') : ''}<p>成绩和公开回放可在「导出与备份」中保存。</p>`;
    if (g.paused)
      return (
        '<h2>比赛已暂停</h2>' +
        btn('pause', '继续比赛', 'primary full') +
        btn('abort', '终止并保留记录', 'link')
      );
    const me = person(g, s.p);
    const task = g.office ? assignment(g, s.p, s.round) : null;
    return `<div class="who row">${avatar(g, s.p)}<div><small>当前窗口 · 仅主持人可见</small><h3>选手 ${s.p}　${esc(g.office ? officePlayer(g, s.p) : me.name)}</h3>${esc(me.memo)}</div></div>
 ${task ? `<div class="mission"><b>${task.job[0]} · ${task.goal[0]}</b><div>${eliminated(s.calls, s.p) ? '已出局，仍须投票，不再获任务分。' : '推动 ' + task.pick + ' ' + meetings[s.round - 1][2][task.pick - 1] + ' 通过　+' + task.points + ' 分'}</div></div>` : ''}
 ${myProgress(g, s) ? '<div class="my-progress">' + esc(myProgress(g, s)) + '</div>' : ''}
 ${btn('copy', '复制给选手 ' + s.p + '　↗', 'primary full')}<div class="row wrap">${btn('rebuild', '重建当前选手上下文', 'link')}${btn('fix', '复制纠正请求', 'link')}</div>
 ${g.challenge && s.calls.length && eliminated(s.calls, s.p) ? '<p>已出局 · 继续聊天，无需填写猜测。</p>' : ''}<label>粘贴完整回复<textarea id="raw" rows="5" placeholder="在这里粘贴 AI 回复，自动分离公开与私密内容…" spellcheck="false"></textarea></label>
 <div class="row"><small id="status" class="grow" role="status">等待回复</small>${btn('repair', '按字段校正', 'link')}</div>
 <div class="preview"><small>将发到群里</small><div id="out"></div></div>
 <details id="secret"><summary>完整判断 · 仅主持人</summary><div id="secretText"></div></details>
 <div id="review"></div>
 ${btn('submit', '确认并下一位　⌃ ↵', 'primary full', 'disabled')}
 <div class="row wrap">${btn('pause', '暂停')}${btn('miss', '本次缺席')}${btn('undo', '撤销', '', g.events.length ? '' : 'disabled')}</div>
 ${g.demo ? '<div class="row wrap">' + btn('demoRound', '模拟完本轮', 'soft') + btn('demoAll', '模拟到揭晓', 'soft') + '</div>' : ''}`;
  }
  function render(keep = true) {
    $('toast')?.remove();
    const old = $('feed'),
      y = old?.scrollTop,
      preserve = keep && old && old.scrollHeight - y - old.clientHeight > 70 && !g.stage;
    parsed = null;
    manual = false;
    const closed = new Set(
      [...document.querySelectorAll('#feed .recap:not([open]) strong')].map((el) => el.textContent),
    );
    frame = screenData(g, s, broadcast);
    sync();
    if (cleanView) {
      paintScreen(frame);
      return;
    }
    const progress = g.aborted
      ? '已终止'
      : s.done
        ? g.stage
          ? '赛后揭晓'
          : '等待揭晓'
        : g.paused
          ? '暂停中'
          : '本轮第 ' + s.position + ' / ' + s.ls.length + ' 位';
    root.innerHTML =
      header(
        btn('home', '大厅') +
          btn('recapPreview', '小结预览') +
          btn('visibility', g.hideRecaps ? '显示观众小结' : '隐藏观众小结') +
          btn('screen', '观众窗口', 'soft') +
          btn('pure', '纯净全屏', '', 'aria-label="纯净全屏，双击或 Esc 退出"'),
      ) +
      `<div class="board">${side()}<section class="panel center"><div class="room row"><div class="grow">${tag(g)}<b>${esc(g.title)}</b><p>第 ${s.round} / ${g.rounds} 轮　·　${progress}</p></div>
 ${!s.done && !g.aborted ? '<span class="tag">当前选手 ' + s.p + '</span>' : ''}</div>
 ${exposedBar(frame)}<div id="feed" class="${g.stage ? 'reveal' : 'flow'}">${g.stage ? (analysis ? '<h2>赛后分析 · 仅主持人</h2>' + analysisHTML(analysisRows(g)) : revealHTML(frame)) : chatHTML(g.hideRecaps ? { ...frame, recaps: roundRecaps(g, s) } : frame, true)}</div>
 ${preserve ? btn('latest', '↓ 有新消息', 'floating') : ''}
 ${!g.aborted && !s.done && !g.paused ? '<div class="compose row"><input id="hostText" placeholder="插入一句公开话题…" aria-label="主持人公告">' + btn('announce', '发送公告') + '</div>' : ''}</section>
 <section class="panel station">${station()}</section></div>`;
    if (keep)
      for (const el of document.querySelectorAll('#feed details.recap')) {
        if (closed.has(el.querySelector('strong').textContent)) el.open = false;
      }
    recapControls();
    $('feed').scrollTop = preserve ? y : g.stage ? 0 : $('feed').scrollHeight;
    click('latest', () => {
      $('feed').scrollTop = $('feed').scrollHeight;
      $('latest').remove();
    });
    click('locate', () => {
      if (s.p) $('seat' + s.p).scrollIntoView({ block: 'nearest' });
    });
    if (s.p && s.ls.length > 7) $('seat' + s.p).parentNode.scrollTop = $('seat' + s.p).offsetTop - 85;
    bindImport();
    controls();
    click('private', privateView);
    click('candidates', () => {
      if (g.office)
        return modal(
          '职位图鉴 · 各一人',
          '<p>AI 公开，职位和个人目的独立随机抽取。</p>' +
            jobs.map(([name, line]) => '<article><b>' + name + '</b>　' + line + '</article>').join(''),
        );
      modal(
        '候选型号',
        '<p>顺序与选手字母无关。头像仅作游戏标识。</p>' + portraitGrid(g.pool) + artInfo(),
      );
    });
    click('home2', () => $('home').click());
    const stage = (n) => {
      g.stage = n;
      analysis = broadcast = false;
      save();
      render(false);
    };
    click('advance', () => stage(g.stage + 1));
    click('back', () => stage(g.stage - 1));
    click('all', () => stage(endStage(g)));
    click('reset', () => stage(0));
    click('analyze', () => {
      analysis = !analysis;
      broadcast = false;
      render(false);
    });
    click('broadcast', () => {
      const choice = { round: Number(val('spotRound')), by: val('spotPlayer') };
      const item = screenData(g, s, choice).spotlight;
      check(item, '该条目不可展示');
      modal('确认展示这条匿名小结', recapHTML(item, g) + btn('confirmSpot', '确认展示', 'primary full'));
      click('confirmSpot', () => {
        $('modal').remove();
        broadcast = choice;
        render(false);
      });
    });
    click('stopSpot', () => {
      broadcast = false;
      render(false);
    });
    click('demoRound', () => {
      s = simulate(g, s.ls.length - (s.turn % s.ls.length));
      save();
      render();
    });
    click('demoAll', () => {
      s = simulate(g, 780);
      save();
      render();
    });
    click('undo', () => {
      if (confirm('撤销最近一条记录？外部对话无法撤回。若已转发，请为受影响的选手重建上下文。')) {
        s = undo(g);
        save();
        render(false);
      }
    });
    click('pause', () => {
      g.paused = !g.paused;
      save();
      render();
    });
    click('abort', () => {
      if (confirm('终止本局并保留未完赛记录？')) {
        g.aborted = true;
        g.paused = false;
        save();
        render();
      }
    });
    click('announce', () => {
      commit({ type: 'host', text: val('hostText') });
      toast('公告已发布，旧编号失效，请重新复制');
    });
    click('miss', () => {
      if (
        confirm('记录选手 ' + s.p + ' 本次缺席？') &&
        confirm('确认公开缺席并推进？末轮将按规则代交或记未答。')
      )
        commit({ type: 'absent', player: s.p });
    });
    if (!$('raw')) return;
    click('copy', () => copy(promptFor(g, s)));
    click('rebuild', () => copy(promptFor(g, s, true)));
    click('fix', () =>
      copy(
        '请按原规则重新提交本次回复，修正格式。只输出一个 JSON，不附解释，填齐全部目标。' +
          (g.office ? 'model 填职位，vote 填字符串 1、2 或 3。' : '') +
          JSON.stringify(blank(g, s)),
      ),
    );
    $('raw').oninput = preview;
    $('raw').onkeydown = (e) => {
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        $('submit').click();
      }
    };
    click('repair', repair);
    click('submit', () => {
      if (parsed && (!parsed.manual || $('approve')?.checked))
        commit({ type: 'reply', player: s.p, reply: parsed.reply });
    });
  }
  function commit(e) {
    add(g, s, e);
    save();
    render();
    $('copy')?.focus({ preventScroll: true });
    if ($('copy')) $('copy').closest('.station').scrollTop = 0;
  }
  async function copy(text) {
    const current = turnId(g, s);
    try {
      await navigator.clipboard.writeText(text);
      if (g && !cleanView && mode === 'game' && current === turnId(g, s)) {
        toast('已复制，请发到当前选手的独立窗口');
        $('raw')?.focus();
      }
    } catch {
      if (!g || current !== turnId(g, s) || cleanView || mode !== 'game') return;
      modal(
        '请手动复制',
        '<p>已选中下方文字。按 Ctrl+C 或长按复制，切换到对应对话粘贴。将整条回复粘回主持台。</p><textarea id="manual" rows="12" readonly></textarea>',
      );
      $('manual').value = text;
      $('manual').select();
    }
  }
  function preview() {
    parsed = null;
    set('out', '');
    set('secretText', '');
    set('review', '');
    $('submit').disabled = true;
    try {
      if (!val('raw')) {
        set('status', '等待回复');
        return;
      }
      const result = parseReply(g, s, val('raw')),
        o = result.reply;
      parsed = result;
      result.manual ||= manual;
      set('out', esc(o.public));
      set('status', '<span class="ok">✓ 已解析 · ' + o.guesses.length + ' 项判断</span>');
      set(
        'secretText',
        o.guesses
          .map((x) =>
            esc(
              x.target +
                ' → ' +
                x.model +
                ' · ' +
                x.confidence +
                '%' +
                (x.target === o.lock ? ' 锁定' : ''),
            ),
          )
          .join('<br>') +
          '<p>' +
          esc(o.note) +
          '</p>',
      );
      if (g.office)
        set(
          'secretText',
          '<p>本轮票选 ' +
            o.vote +
            ' · ' +
            meetings[s.round - 1][2][o.vote - 1] +
            '</p>' +
            $('secretText').innerHTML,
        );
      if (o.expose) {
        const guess = o.guesses.find((x) => x.target === o.expose);
        set(
          'status',
          '<div class="verdict">主动揭露 · ' +
            o.expose +
            ' → ' +
            esc(guess.model) +
            '<br>' +
            esc(challengeHint(g, s)) +
            '</div>',
        );
        result.manual = true;
      }
      if (result.manual) {
        $('secret').open = true;
        set(
          'review',
          '<label><input id="approve" type="checkbox"> 已核对选手 ' +
            s.p +
            '、编号和全部字段' +
            (o.expose ? '，确认主动揭露' : '') +
            '</label>',
        );
        $('approve').onchange = () => ($('submit').disabled = !$('approve').checked);
      } else $('submit').disabled = false;
    } catch (e) {
      set(
        'status',
        '<span class="bad">' +
          esc(e instanceof SyntaxError ? '格式不明确，请校正或重试' : e.message) +
          '</span>',
      );
    }
  }
  function pickPortrait(select, names) {
    const dialog = document.createElement('dialog');
    dialog.id = 'pick';
    dialog.innerHTML =
      '<div class="row"><h2 class="grow">选择候选型号</h2><button type="button">返回</button></div>' +
      portraitGrid(names, true) +
      '<p>仅用于校正本次判断，未提交前不会公开。</p>';
    $('modal').append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.querySelectorAll('[data-choice]').forEach((button) => {
      button.onclick = () => {
        select.value = names[Number(button.dataset.choice)];
        select.onchange();
        dialog.close();
        select.focus();
      };
    });
    dialog.showModal();
  }
  function repair() {
    let o = parsed?.reply ? structuredClone(parsed.reply) : blank(g, s),
      raw = val('raw');
    try {
      const x = parseJSON(raw);
      check(!x.player || x.player === s.p, '错误选手，请重新复制');
      check(!x.turnId || x.turnId === o.turnId, '旧编号，请重新复制');
      if (typeof x.public === 'string') o.public = x.public;
      if (typeof x.note === 'string') o.note = x.note;
      if (Array.isArray(x.guesses))
        o.guesses = o.guesses.map((y) => x.guesses.find((z) => z?.target === y.target) || y);
      o.lock = x.lock;
      if (g.office && ['1', '2', '3'].includes(x.vote)) o.vote = x.vote;
      if (g.challenge) o.expose = x.expose ?? null;
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
    }
    const names = g.pool.filter((y) => y !== person(g, s.p).name);
    modal(
      '逐项校对 · 选手 ' + s.p,
      `<details><summary>查看原回复</summary><pre>${esc(raw)}</pre></details>
 <label>公开发言<textarea id="pub">${esc(o.public)}</textarea></label>
 ${g.office ? `<label>本轮投票<select id="vote"><option value="">请选择</option>${meetings[s.round - 1][2].map((label, i) => '<option value="' + (i + 1) + '" ' + (o.vote === String(i + 1) ? 'selected' : '') + '>' + (i + 1) + ' · ' + label + '</option>').join('')}</select></label><p>选择职位，右侧填写置信度。</p>` : '<p>点击头像选型号，右侧填写置信度。头像只表示猜测。</p>'}
 ${o.guesses.map((x) => `<div class="row guess-choice"><b>${x.target}</b><button type="button" aria-label="选择候选型号" id="pick${x.target}"></button><select aria-label="猜测 ${x.target}" id="m${x.target}">${options(['', ...names], x.model)}</select><input aria-label="置信度 ${x.target}" type="number" id="c${x.target}" min="0" max="100" value="${esc(x.confidence)}">%</div>`).join('')}
 <label>秘密锁定<select id="lock">${options(['无', ...(canLock(g, s) ? o.guesses.map((x) => x.target).filter((p) => !s.locks[s.p][p]) : [])], o.lock)}</select></label>
 ${g.challenge && o.guesses.length ? '<label>主动揭露 · 按本次猜测判定<select id="expose">' + options(['不揭露', ...o.guesses.map((x) => x.target)], o.expose) + '</select></label><p>与秘密锁定二选一。' + esc(challengeHint(g, s)) + '</p>' : ''}
 <label>短理由<textarea id="note">${esc(o.note)}</textarea></label>${btn('prepare', '返回预览', 'primary')}`,
    );
    for (const { target } of o.guesses) {
      if (g.office) {
        $('pick' + target).remove();
        continue;
      }
      const select = $('m' + target);
      select.onchange = () => {
        const name = select.value;
        set('pick' + target, name ? seatIcon(name) : '<span class="pick-plus">＋</span>');
      };
      select.onchange();
      click('pick' + target, () => pickPortrait(select, names));
    }
    click('prepare', () => {
      const r = blank(g, s);
      r.public = val('pub');
      if (g.office) r.vote = val('vote');
      r.note = val('note');
      if ($('expose')) r.expose = val('expose') === '不揭露' ? null : val('expose');
      r.lock = val('lock') === '无' ? null : val('lock');
      r.guesses.forEach((x) => {
        x.model = val('m' + x.target);
        x.confidence = $('c' + x.target).valueAsNumber;
      });
      $('raw').value = JSON.stringify(r, null, 2);
      manual = true;
      $('modal').remove();
      preview();
    });
  }
  function startReplay(log, external) {
    $('toast')?.remove();
    clearInterval(timer);
    timer = null;
    play = { log, external, index: 1, speed: 1 };
    mode = 'play';
    filter = '';
    analysis = broadcast = false;
    drawReplay();
  }
  function drawReplay() {
    const { log, index, external, speed } = play;
    const messages = log.messages.slice(0, index),
      round = log.topics
        ? Math.min(
            log.rounds,
            1 + Math.floor(messages.filter((x) => x.by !== '主持人').length / log.colors.length),
          )
        : log.office
          ? Math.min(8, 1 + log.office.polls.filter((t) => t.after <= index).length)
          : messages.at(-1).round;
    frame = {
      ...log,
      ...(log.topics ? { topics: log.topics.slice(0, round) } : {}),
      ...(log.office
        ? {
            office: {
              models: log.office.models,
              polls: log.office.polls.filter((t) => t.after <= index),
            },
          }
        : {}),
      calls: (log.calls || []).filter((c) => c.after <= index),
      warnings: filter ? [] : (log.warnings || []).filter((w) => w.after <= index),
      recaps: filter ? [] : (log.recaps || []).filter((c) => c.after <= index),
      messages: filter
        ? messages
            .map((m, i) => ({ ...m, number: i + 1 }))
            .filter((m) => filter === m.by || m.by === '主持人')
        : messages,
      round,
      stage: 0,
      current: null,
    };
    sync();
    if (cleanView) {
      paintScreen(frame);
      return;
    }
    const misses =
      !external && s.done && g.stage === endStage(g)
        ? settle(g, s.locks)
            .cells.filter((x) => !x.hit && x.model)
            .sort((a, b) => b.confidence - a.confidence)
        : [];
    root.innerHTML = `<header>${logo}<b class="grow">只读 · 公开回放</b>${btn('screen', '观众窗口')}${btn('pure', '纯净全屏')}${btn('leave', '退出回放')}</header>
 <section class="panel replay"><div class="room"><b>${tag(log)}${esc(log.title)}　·　第 ${round} 轮</b></div>${exposedBar(frame)}<div id="feed" class="flow">${chatHTML(frame)}</div><div class="transport">
 <input aria-label="消息时间轴" type="range" min="1" max="${log.messages.length}" value="${index}" id="seek">
 <div class="row wrap">${btn('prev', '上一条')}${btn('toggle', timer ? '暂停' : '播放', 'primary')}${btn('next', '下一条')} <small>${index} / ${log.messages.length}</small>
 <select id="speed" aria-label="倍速">${options(['0.5×', '1×', '2×', '4×'], speed + '×')}</select>
 <select id="round" aria-label="跳转轮次">${options(
   Array.from({ length: log.messages.at(-1).round }, (_, i) => '第 ' + (i + 1) + ' 轮'),
   '第 ' + round + ' 轮',
 )}</select>
 <select id="filter" aria-label="只看选手">${options(['全部', ...alphabet.slice(0, log.colors.length)], filter || '全部')}</select>
 ${misses.length ? btn('mistakes', '关键误判') : ''}</div></div></section>`;
    $('feed').scrollTop = $('feed').scrollHeight;
    click('screen', showScreen);
    click('pure', pure);
    const seek = (i) => {
      play.index = Math.max(1, Math.min(log.messages.length, i));
      drawReplay();
    };
    $('seek').onchange = () => seek(+val('seek'));
    $('round').onchange = () =>
      seek(1 + log.messages.findIndex((x) => x.round === $('round').selectedIndex + 1));
    $('filter').onchange = () => {
      filter = val('filter') === '全部' ? '' : val('filter');
      drawReplay();
    };
    const stop = () => {
      clearInterval(timer);
      timer = null;
    };
    const run = () => {
      timer = setInterval(() => {
        if (play.index + 1 >= log.messages.length) stop();
        seek(play.index + 1);
      }, 1550 / play.speed);
    };
    $('speed').onchange = () => {
      play.speed = parseFloat(val('speed'));
      if (timer) {
        stop();
        run();
      }
    };
    click('prev', () => seek(index - 1));
    click('next', () => seek(index + 1));
    click('toggle', () => {
      if (timer) stop();
      else {
        if (index === log.messages.length) play.index = 1;
        run();
      }
      drawReplay();
    });
    click('leave', () => {
      stop();
      if (g) {
        mode = 'game';
        render(false);
      } else lobby();
    });
    click('mistakes', () => {
      stop();
      drawReplay();
      modal(
        '关键误判 · 按定稿置信度',
        misses
          .map(
            (x, i) =>
              '<article>' +
              esc(x.from + ' 把 ' + x.target + ' 猜成 ' + x.model + ' · ' + x.confidence + '%') +
              btn('jump' + i, '第 ' + x.round + ' 轮', 'link') +
              '</article>',
          )
          .join(''),
      );
      misses.forEach((x, i) =>
        click('jump' + i, () => {
          $('modal').remove();
          filter = '';
          seek(1 + log.messages.findIndex((y) => y.round === x.round && y.by === x.from));
        }),
      );
    });
  }
  const stockDesk = mkRoom({
    root,
    modal,
    toast,
    click,
    showScreen,
    send: (data) => {
      mode = 'market';
      frame = data;
      sync();
    },
    home: lobby,
    roster: () => db.draft.slots,
  });
  if (location.hash === '#market') {
    stockDesk.resume().catch((e) => {
      lobby();
      toast(e.message);
    });
    return;
  }
  const current = db.games.find((x) => x.id === db.current);
  if (current) {
    g = current;
    s = restore(g);
    mode = 'game';
    render(false);
  } else lobby();
}
