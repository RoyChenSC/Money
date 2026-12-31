'use strict';

const VERSION = '1.9.0';
const KEY = 'money-log-v1';
const MAX_CENTS = 99999999999; // 999,999,999.99

// 分類：id 會存進資料，改名可以、id 不要改
const CATS = {
  out: [
    ['food', '餐飲', '🍜', '#F0803C'], ['move', '交通', '🚌', '#3B82C4'], ['shop', '購物', '🛍️', '#D9578F'], ['fun', '娛樂', '🎮', '#8B6FD6'],
    ['home', '居家', '🏠', '#2E9E83'], ['med', '醫療', '💊', '#E05252'], ['edu', '學習', '📚', '#B98A1E'], ['card', '信用卡', '💳', '#4756C9'],
    ['travel', '旅遊', '✈️', '#1FA3B8'], ['etc', '其他', '📦', '#8A8F98'],
  ],
  in: [
    ['salary', '薪水', '💼', '#148A5E'], ['bonus', '獎金', '🏆', '#D69E1E'], ['invest', '投資', '📈', '#3B82C4'], ['side', '兼職', '🛠️', '#8B6FD6'],
    ['interest', '利息', '🏦', '#2E9E83'], ['gift', '紅包', '🧧', '#E05252'], ['refund', '退款', '↩️', '#F0803C'], ['etcin', '其他', '💰', '#8A8F98'],
  ],
};
const catOf = (type, id) => CATS[type].find((c) => c[0] === id) || CATS[type][CATS[type].length - 1]; // 找不到就歸「其他」（放最後一個）
// 支出分類的細項（可不選），存成文字；欄位沿用舊名 meal，舊資料相容
const MEALS = ['早餐', '午餐', '晚餐', '下午茶', '宵夜', '點心', '酒類', '水果'];
const SUBS = { food: MEALS, move: ['加油', '停車', '大眾運輸'], shop: ['網購', '實體店面'], home: ['房租', '電信費'], med: ['推拿', '中醫', '西醫'], card: ['台新', '國泰', '中信', '玉山'] };
const subsOf = (type, cat) => (type === 'out' && SUBS[cat]) || [];
const okSub = (type, cat, m) => (subsOf(type, cat).includes(m) ? m : '');
const catName = (r) => catOf(r.type, r.cat)[1] + (r.meal ? `・${r.meal}` : '');

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => dateKey(new Date());
const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); return dateKey(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const isDate = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && dateKey(fromKey(k)) === k;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const WEEK = '日一二三四五六';
const dayText = (k) => { const d = fromKey(k); return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`; };
// 金額一律用「分」的整數儲存，避免小數誤差
const money = (cents) => (cents < 0 ? '-' : '') + '$' + (Math.abs(cents) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });

// 計算「120+35-10」這種算式，回傳分；格式不對回傳 null
function calc(expr) {
  const s = String(expr).replace(/[,\s]/g, '').replace(/[+\-.]+$/, '');
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})([+-](\d+(\.\d{0,2})?|\.\d{1,2}))*$/.test(s)) return null;
  return s.match(/[+-]?[\d.]+/g).reduce((sum, t) => sum + Math.round(Number(t) * 100), 0);
}
const validAmt = (c) => Number.isInteger(c) && c > 0 && c <= MAX_CENTS;

// 按一個鍵後的新算式
function pressKey(expr, k) {
  if (k === 'del') return expr.slice(0, -1);
  if (k === '+' || k === '-') {
    if (!expr) return '';
    return expr.replace(/[+\-.]+$/, '') + k;
  }
  const term = expr.split(/[+-]/).pop();
  if (k === '.') return term.includes('.') ? expr : expr + (term ? '.' : '0.');
  let next = expr;
  for (const ch of k) {
    const t = next.split(/[+-]/).pop();
    if (t === '0') next = next.slice(0, -1) + ch;
    else if (/\.\d\d$/.test(t) || (!t.includes('.') && t.length >= 9)) break;
    else next += ch;
  }
  return next.length > 40 ? expr : next;
}

// ---------- 資料 ----------
const blank = () => ({ records: [], shortcuts: [], lastBackup: '' });

function cleanItem(x) {
  if (!x || (x.type !== 'out' && x.type !== 'in') || !validAmt(x.amt)) return null;
  return {
    id: typeof x.id === 'string' && x.id ? x.id : uid(),
    type: x.type, cat: catOf(x.type, x.cat)[0], amt: x.amt,
    note: typeof x.note === 'string' ? x.note.slice(0, 60) : '',
    meal: okSub(x.type, x.cat, x.meal),
  };
}
function cleanRecord(x) {
  const r = cleanItem(x);
  return r && isDate(x.date) ? { ...r, date: x.date, t: Number(x.t) || 0, u: Number(x.u) || 0 } : null;
}
// t：建立時間（明細排序用）；u：最後修改時間。匯入時用較晚的那個判斷哪筆比較新
const ver = (r) => Math.max(r.t || 0, r.u || 0);
function normalize(raw) {
  return {
    records: (Array.isArray(raw.records) ? raw.records : []).map(cleanRecord).filter(Boolean),
    shortcuts: (Array.isArray(raw.shortcuts) ? raw.shortcuts : []).map(cleanItem).filter(Boolean),
    lastBackup: isDate(raw.lastBackup) ? raw.lastBackup : '',
  };
}

let loadError = false;
function load() {
  let text = null;
  try {
    text = localStorage.getItem(KEY);
    if (!text) return blank();
    const raw = JSON.parse(text);
    if (!Array.isArray(raw.records)) throw new Error('bad data');
    return normalize(raw);
  } catch (e) {
    // 讀不出來時保留原始內容，避免之後存檔把它蓋掉
    loadError = true;
    try { if (text) localStorage.setItem(`${KEY}-broken-${Date.now()}`, text); } catch (_) { /* 無法保留 */ }
    return blank();
  }
}
let data = load();
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
  catch (e) { toast('儲存失敗：手機空間不足或瀏覽器不允許儲存'); return false; }
}

// 匯入：同 id 保留較新的那筆，其他加入
function merge(raw) {
  if (!raw || raw.app !== 'money-log' || !Array.isArray(raw.records)) throw new Error('不是這個 App 的備份檔');
  const inc = normalize(raw);
  const map = new Map(data.records.map((r) => [r.id, r]));
  let added = 0; let updated = 0;
  inc.records.forEach((r) => {
    const old = map.get(r.id);
    if (!old) added++; else if (ver(r) > ver(old)) updated++; else return;
    map.set(r.id, r);
  });
  data.records = [...map.values()];
  const sig = (s) => [s.type, s.cat, s.amt, s.note, s.meal].join('|');
  const have = new Set(data.shortcuts.map(sig));
  inc.shortcuts.forEach((s) => { if (!have.has(sig(s))) { data.shortcuts.push(s); have.add(sig(s)); } });
  return { added, updated, skipped: raw.records.length - inc.records.length };
}

function csvText() {
  // 開頭是 = + - @ 等字元的文字會被 Excel 當公式，前面加單引號
  const cell = (v) => { let s = String(v); if (/^[=+\-@\t\r＝＋－＠]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const rows = [...data.records].sort((a, b) => a.date.localeCompare(b.date) || a.t - b.t)
    .map((r) => [cell(r.date), cell(r.type === 'out' ? '支出' : '收入'), cell(catOf(r.type, r.cat)[1]), r.amt / 100, cell(r.note), cell(r.meal)].join(','));
  return '\uFEFF' + ['日期,類型,分類,金額,備註,細項', ...rows].join('\r\n') + '\r\n';
}

// ---------- 提示 ----------
let toastTimer = 0; let undoFn = null;
function toast(text, undo) {
  $('#toastText').textContent = text;
  undoFn = undo || null;
  $('#toastUndo').hidden = !undo;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; undoFn = null; }, undo ? 5000 : 2500);
}
$('#toastUndo').addEventListener('click', () => { const f = undoFn; undoFn = null; $('#toast').hidden = true; if (f) f(); });

// ---------- 記帳頁 ----------
let lastToday = todayKey();
const form = { date: lastToday, type: 'out', cat: { out: 'food', in: 'salary' }, expr: '', meal: '' };

function renderCats(el, type, selected) {
  el.classList.toggle('five', CATS[type].length > 8); // 超過 8 個改 5 欄，維持兩列
  el.innerHTML = CATS[type].map(([id, name, icon]) =>
    `<button type="button" data-c="${id}" class="${id === selected ? 'on' : ''}" aria-pressed="${id === selected}"><span>${icon}</span>${name}</button>`).join('');
}
// 有細項的分類（餐飲、交通、購物、居家、醫療、信用卡）才顯示；再點一次同一個可取消
function renderMeals(el, type, cat, selected) {
  const list = subsOf(type, cat);
  el.hidden = !list.length;
  el.innerHTML = list.map((m) => `<button type="button" data-m="${m}" class="${m === selected ? 'on' : ''}" aria-pressed="${m === selected}">${m}</button>`).join('');
}
const pickMeal = (e, cur) => { const b = e.target.closest('button'); return b ? (b.dataset.m === cur ? '' : b.dataset.m) : null; };
const setSeg = (el, type) => el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === type));
const sum = (list, type) => list.reduce((s, r) => s + (r.type === type ? r.amt : 0), 0);

function renderAmount() {
  const c = calc(form.expr);
  const el = $('#amount');
  el.textContent = /[+-]/.test(form.expr) ? money(c || 0) : '$ ' + (form.expr || '0');
  el.classList.toggle('in', form.type === 'in');
  $('#expr').textContent = /[+-]/.test(form.expr) ? form.expr.replace(/-/g, '−') : '';
}
function renderAdd() {
  const t = todayKey();
  const prefix = form.date === t ? '今天 ' : form.date === addDays(t, -1) ? '昨天 ' : '';
  const year = form.date.slice(0, 4) === t.slice(0, 4) ? '' : `${form.date.slice(0, 4)}/`;
  $('#dateLabel').textContent = prefix + year + (prefix ? dayText(form.date).replace(/（.）/, '') : dayText(form.date));
  $('#dateInput').value = form.date;
  setSeg($('#typeSeg'), form.type);
  const day = data.records.filter((r) => r.date === form.date);
  $('#daySum').textContent = `當日支出 ${money(sum(day, 'out'))}` + (sum(day, 'in') ? `・收入 ${money(sum(day, 'in'))}` : '');
  $('#quick').innerHTML = data.shortcuts.filter((s) => s.type === form.type)
    .map((s) => `<button data-s="${esc(s.id)}">${catOf(s.type, s.cat)[2]} ${esc(s.note || catName(s))} ${money(s.amt)}</button>`).join('')
    + '<button class="add" id="addShortcut">＋存快捷</button>';
  renderCats($('#cats'), form.type, form.cat[form.type]);
  renderMeals($('#meals'), form.type, form.cat[form.type], form.meal);
  renderAmount();
}
const curMeal = () => okSub(form.type, form.cat[form.type], form.meal);

function addRecord(item, message) {
  const r = { id: uid(), type: item.type, cat: item.cat, amt: item.amt, note: item.note, meal: item.meal || '', date: form.date, t: Date.now() };
  data.records.push(r);
  if (!persist()) { data.records.pop(); return false; }
  renderAdd();
  toast(message || `已記錄 ${catName(r)} ${money(r.amt)}`, () => {
    data.records = data.records.filter((x) => x.id !== r.id);
    persist(); render(); toast('已復原');
  });
  return true;
}

function press(k) {
  if (k !== 'ok') { form.expr = pressKey(form.expr, k); renderAmount(); return; }
  const amt = calc(form.expr);
  if (!validAmt(amt)) { toast(form.expr ? '金額要大於 0（上限 9 億）' : '請先輸入金額'); return; }
  const item = { type: form.type, cat: form.cat[form.type], amt, note: $('#note').value.trim(), meal: curMeal() };
  const expr = form.expr; const note = $('#note').value; const meal = form.meal;
  form.expr = ''; form.meal = ''; $('#note').value = '';
  if (!addRecord(item)) { form.expr = expr; form.meal = meal; $('#note').value = note; renderAdd(); }
}

$('#keypad').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) press(b.dataset.k); });
$('#typeSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { form.type = b.dataset.t; renderAdd(); } });
$('#cats').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { form.cat[form.type] = b.dataset.c; renderCats($('#cats'), form.type, b.dataset.c); renderMeals($('#meals'), form.type, b.dataset.c, form.meal); } });
$('#meals').addEventListener('click', (e) => { const m = pickMeal(e, form.meal); if (m !== null) { form.meal = m; renderMeals($('#meals'), form.type, form.cat[form.type], m); } });
$('#prevDay').addEventListener('click', () => { form.date = addDays(form.date, -1); renderAdd(); });
$('#nextDay').addEventListener('click', () => { form.date = addDays(form.date, 1); renderAdd(); });
// 電腦版 Chrome／Edge 點到輸入框時直接開日曆（手機瀏覽器本來就會開）
$('#dateInput').addEventListener('click', (e) => { try { e.target.showPicker(); } catch (_) { /* 不支援就用原生行為 */ } });
$('#dateInput').addEventListener('change', (e) => { form.date = isDate(e.target.value) ? e.target.value : todayKey(); renderAdd(); });
$('#note').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) e.target.blur(); });
$('#quick').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'addShortcut') {
    const amt = calc(form.expr);
    if (!validAmt(amt)) { toast('先輸入金額、選分類，再按「＋存快捷」'); return; }
    data.shortcuts.push({ id: uid(), type: form.type, cat: form.cat[form.type], amt, note: $('#note').value.trim(), meal: curMeal() });
    if (!persist()) { data.shortcuts.pop(); return; }
    form.expr = ''; form.meal = ''; $('#note').value = '';
    renderAdd(); toast('已存成快捷，之後點一下就記一筆');
    return;
  }
  const s = data.shortcuts.find((x) => x.id === b.dataset.s);
  if (s) addRecord(s, `已記錄 ${s.note || catName(s)} ${money(s.amt)}（${dayText(form.date)}）`);
});
// 電腦上可直接用鍵盤輸入
document.addEventListener('keydown', (e) => {
  if (view !== 'add' || !$('#backdrop').hidden || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  const k = /^[0-9.+-]$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'del' : e.key === 'Enter' ? 'ok' : '';
  if (k) { e.preventDefault(); press(k); }
});

// ---------- 明細 ----------
let month = lastToday.slice(0, 7);
const monthRecords = (ym) => data.records.filter((r) => r.date.startsWith(ym));

function renderList() {
  const all = monthRecords(month);
  const out = sum(all, 'out'); const inc = sum(all, 'in');
  $('#sumOut').textContent = money(out);
  $('#sumIn').textContent = money(inc);
  $('#sumNet').textContent = money(inc - out);
  const q = $('#search').value.trim().toLowerCase();
  const shown = all.filter((r) => !q || `${catName(r)} ${r.note}`.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.t - a.t);
  const days = new Map();
  shown.forEach((r) => { if (!days.has(r.date)) days.set(r.date, []); days.get(r.date).push(r); });
  $('#list').innerHTML = [...days].map(([k, rs]) => {
    const o = sum(rs, 'out'); const i = sum(rs, 'in');
    return `<div class="day-row"><span class="dr-date">${dayText(k)}<button class="day-add" data-add="${k}" aria-label="在 ${dayText(k)} 記一筆">＋記一筆</button></span><span>${o ? `支出 ${money(o)}` : ''}${o && i ? '・' : ''}${i ? `收入 ${money(i)}` : ''}</span></div><div class="records">`
      + rs.map((r) => {
        const icon = catOf(r.type, r.cat)[2];
        return `<button class="rec" data-id="${esc(r.id)}"><span class="ic">${icon}</span><span class="mid">${catName(r)}<small>${esc(r.note)}</small></span><b class="${r.type}">${r.type === 'out' ? '-' : '+'}${money(r.amt)}</b></button>`;
      }).join('') + '</div>';
  }).join('') || `<div class="empty">${q ? '找不到符合的紀錄' : '這個月還沒有紀錄'}</div>`;
}
$('#search').addEventListener('input', renderList);

// ---------- 修改紀錄 ----------
let editing = null;
function openEdit(id) {
  const r = data.records.find((x) => x.id === id);
  if (!r) return;
  editing = { ...r };
  $('#editAmt').value = String(r.amt / 100);
  $('#editDate').value = r.date;
  $('#editNote').value = r.note;
  setSeg($('#editSeg'), r.type);
  renderCats($('#editCats'), r.type, r.cat);
  renderMeals($('#editMeals'), r.type, r.cat, r.meal);
  $('#backdrop').hidden = false;
}
const closeEdit = () => { $('#backdrop').hidden = true; editing = null; };
$('#list').addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) { // 跳到記帳頁，日期設成這一天
    form.date = add.dataset.add; form.type = 'out';
    $('#tabbar [data-view="add"]').click();
    toast(`記到 ${dayText(form.date)}`);
    return;
  }
  const b = e.target.closest('.rec'); if (b) openEdit(b.dataset.id);
});
$('#editCancel').addEventListener('click', closeEdit);
$('#backdrop').addEventListener('click', (e) => { if (e.target.id === 'backdrop') closeEdit(); });
$('#editSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.dataset.t === editing.type) return;
  editing.type = b.dataset.t; editing.cat = CATS[editing.type][0][0];
  setSeg($('#editSeg'), editing.type); renderCats($('#editCats'), editing.type, editing.cat);
  renderMeals($('#editMeals'), editing.type, editing.cat, editing.meal);
});
$('#editCats').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { editing.cat = b.dataset.c; renderCats($('#editCats'), editing.type, editing.cat); renderMeals($('#editMeals'), editing.type, editing.cat, editing.meal); } });
$('#editMeals').addEventListener('click', (e) => { const m = pickMeal(e, editing.meal); if (m !== null) { editing.meal = m; renderMeals($('#editMeals'), editing.type, editing.cat, m); } });
$('#editForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const amt = calc($('#editAmt').value);
  const date = $('#editDate').value;
  if (!validAmt(amt)) { toast('金額格式不對（要大於 0，最多兩位小數）'); return; }
  if (!isDate(date)) { toast('請選擇日期'); return; }
  const i = data.records.findIndex((x) => x.id === editing.id);
  if (i < 0) { closeEdit(); render(); toast('這筆紀錄已不存在'); return; }
  const old = data.records[i];
  // 保留建立時間 t，明細順序才不會因為修改而變動
  data.records[i] = { ...editing, amt, date, note: $('#editNote').value.trim(), meal: okSub(editing.type, editing.cat, editing.meal), u: Date.now() };
  if (!persist()) { data.records[i] = old; return; } // 存檔失敗：還原並保留修改畫面
  closeEdit(); render(); toast('已儲存');
});
$('#editDelete').addEventListener('click', () => {
  const i = data.records.findIndex((x) => x.id === editing.id);
  if (i < 0) { closeEdit(); return; }
  const [gone] = data.records.splice(i, 1);
  if (!persist()) { data.records.splice(i, 0, gone); return; }
  closeEdit(); render();
  toast('已刪除', () => { data.records.push(gone); persist(); render(); toast('已復原'); });
});

// ---------- 統計 ----------
let statType = 'out';
function renderStats() {
  const list = monthRecords(month).filter((r) => r.type === statType);
  const total = sum(list, statType);
  const label = statType === 'out' ? '支出' : '收入';
  setSeg($('#statSeg'), statType);

  const byCat = CATS[statType].map((c) => ({ c, v: list.reduce((s, r) => s + (r.cat === c[0] ? r.amt : 0), 0) }))
    .filter((x) => x.v).sort((a, b) => b.v - a.v);
  const R = 74; const C = 2 * Math.PI * R; let off = 0;
  const arcs = byCat.map(({ c, v }) => {
    const len = (v / total) * C;
    const a = `<circle cx="95" cy="95" r="${R}" style="stroke:${c[3]}" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 95 95)"/>`;
    off += len; return a;
  }).join('');
  $('#donut').innerHTML = total
    ? `<svg viewBox="0 0 190 190" role="img" aria-label="本月${label} ${money(total)}">${arcs}<text x="95" y="86" font-size="13">本月${label}</text><text x="95" y="112" font-size="${money(total).length > 9 ? 17 : 22}" font-weight="700">${money(total)}</text></svg>`
    : `<div class="empty">這個月還沒有${label}紀錄</div>`;
  $('#catRank').innerHTML = byCat.map(({ c, v }) =>
    `<div class="rank"><span class="ic">${c[2]}</span><span class="nm">${c[1]}<small>${Math.round((v / total) * 100)}%</small></span><b>${money(v)}</b><i><u style="width:${(v / total) * 100}%;background:${c[3]}"></u></i></div>`).join('');

  const [y, m] = month.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  const daily = Array.from({ length: n }, (_, i) => sum(list.filter((r) => r.date === `${month}-${pad(i + 1)}`), statType));
  const max = Math.max(...daily, 1);
  const color = statType === 'out' ? 'var(--out)' : 'var(--in)';
  const step = 320 / n;
  $('#dailyChart').innerHTML = `<svg viewBox="0 0 320 130" role="img" aria-label="每天${label}長條圖"><text x="0" y="11">最高 ${money(total ? max : 0)}</text>`
    + daily.map((v, i) => {
      const h = v ? Math.max((v / max) * 90, 2) : 0;
      return `<rect x="${i * step + 1}" y="${110 - h}" width="${step - 2}" height="${h}" rx="2" style="fill:${color}"><title>${m}/${i + 1} ${money(v)}</title></rect>`
        + (i === 0 || (i + 1) % 5 === 0 ? `<text x="${i * step + step / 2}" y="125" text-anchor="middle">${i + 1}</text>` : '');
    }).join('') + '</svg>';

  const months = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
  const vals = months.map((k) => { const rs = monthRecords(k); return [sum(rs, 'out'), sum(rs, 'in')]; });
  const top = Math.max(...vals.flat(), 1);
  $('#trendChart').innerHTML = `<svg viewBox="0 0 320 130" role="img" aria-label="近六個月支出與收入"><text x="0" y="11">最高 ${money(Math.max(...vals.flat(), 0))}</text>`
    + vals.map((pair, i) => pair.map((v, j) => {
      const h = v ? Math.max((v / top) * 90, 2) : 0;
      return `<rect x="${i * 53.3 + 10 + j * 18}" y="${110 - h}" width="16" height="${h}" rx="3" style="fill:var(--${j ? 'in' : 'out'})"><title>${months[i]} ${j ? '收入' : '支出'} ${money(v)}</title></rect>`;
    }).join('') + `<text x="${i * 53.3 + 27}" y="125" text-anchor="middle">${Number(months[i].slice(5))}月</text>`).join('') + '</svg>';
}
$('#statSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { statType = b.dataset.t; renderStats(); } });
$$('[data-month]').forEach((b) => b.addEventListener('click', () => { month = addMonths(month, Number(b.dataset.month)); render(); }));

// ---------- 設定 ----------
function renderSettings() {
  $('#shortcutList').innerHTML = data.shortcuts.map((s) => {
    const icon = catOf(s.type, s.cat)[2];
    return `<div class="sc-row"><span>${icon} ${esc(s.note || catName(s))}　<b class="${s.type}">${money(s.amt)}</b></span><button data-s="${esc(s.id)}">移除</button></div>`;
  }).join('') || '<div class="empty">還沒有快捷</div>';
  $('#backupInfo').textContent = data.lastBackup ? `上次：${data.lastBackup}` : '尚未備份過';
  $('#countInfo').textContent = `目前 ${data.records.length} 筆`;
  $('#version').textContent = `隨手記帳 v${VERSION}`;
}
$('#shortcutList').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const i = data.shortcuts.findIndex((s) => s.id === b.dataset.s);
  if (i < 0) return;
  const [gone] = data.shortcuts.splice(i, 1);
  const nextId = data.shortcuts[i] ? data.shortcuts[i].id : null; // 記住原本排在它後面的那個
  persist(); renderSettings();
  toast('已移除快捷', () => {
    const j = nextId ? data.shortcuts.findIndex((s) => s.id === nextId) : -1;
    data.shortcuts.splice(j < 0 ? data.shortcuts.length : j, 0, gone); persist(); render();
  });
});

// 手機上用分享選單存檔，不支援時改用下載。回傳 false 表示使用者取消
async function saveFile(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
const backupJson = () => JSON.stringify({ app: 'money-log', version: 1, exported: new Date().toISOString(), ...data }, null, 2);
$('#btnJson').addEventListener('click', async () => {
  if (await saveFile(`記帳備份_${todayKey()}.json`, backupJson(), 'application/json')) {
    data.lastBackup = todayKey(); persist(); renderSettings(); toast('已匯出備份');
  }
});
$('#btnCsv').addEventListener('click', async () => {
  if (!data.records.length) { toast('目前沒有紀錄可匯出'); return; }
  if (await saveFile(`記帳_${todayKey()}.csv`, csvText(), 'text/csv')) toast('已匯出 CSV');
});
$('#btnImport').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const before = JSON.stringify(data);
  try {
    let raw;
    try { raw = JSON.parse((await f.text()).replace(/^\uFEFF/, '')); }
    catch (_) { throw new Error('檔案讀取失敗，內容不是備份格式'); }
    const r = merge(raw);
    if (!persist()) { data = JSON.parse(before); return; }
    render(); toast(`匯入完成：新增 ${r.added} 筆、更新 ${r.updated} 筆` + (r.skipped ? `、略過 ${r.skipped} 筆格式不對` : ''));
  } catch (err) { data = JSON.parse(before); toast(err.message); }
});
$('#btnClear').addEventListener('click', () => {
  if (!data.records.length && !data.shortcuts.length) { toast('目前沒有資料'); return; }
  if (!confirm(`確定清除全部 ${data.records.length} 筆紀錄與快捷？清除後無法復原，建議先匯出備份。`)) return;
  data = blank(); persist(); render(); toast('已清除');
});

// ---------- 分頁 ----------
let view = 'add';
function render() {
  $$('.month-label').forEach((el) => { el.textContent = `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`; });
  ({ add: renderAdd, list: renderList, stats: renderStats, set: renderSettings })[view]();
}
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  view = b.dataset.view;
  $$('#tabbar button').forEach((x) => x.classList.toggle('on', x === b));
  $$('.view').forEach((x) => x.classList.toggle('active', x.id === `view-${view}`));
  render(); window.scrollTo(0, 0);
});

// App 開著過了午夜：原本停在「今天」的話自動跳到新的今天
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = todayKey();
  if (t !== lastToday) { if (form.date === lastToday) { form.date = t; month = t.slice(0, 7); } lastToday = t; }
  render();
});
// 另一個分頁改了資料
window.addEventListener('storage', (e) => { if (e.key === KEY) { data = load(); closeEdit(); render(); } });

render();
if (loadError) toast('舊資料讀取失敗（原始內容已保留），請不要清除網站資料');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
