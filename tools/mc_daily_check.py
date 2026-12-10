# ISE&S の日付ごとの問題 (mc-daily.js) を確かめる  python3 tools/mc_daily_check.py [YYYY-MM-DD ...]
#   ・形: 教科ごとに 5 問・id は 'd' + YYMMDD + m/s/e + 1〜5・答えと選択肢・科目・ref の書き方・id の重複 (mc-problems.js とも)
#   ・数学: py のコードを動かして、答え (a) と一致するか
import json, subprocess, sys, re
D = json.loads(subprocess.check_output(['node', '-e', "console.log(JSON.stringify(require('./mc-daily.js').DAILY))"]))
old = set(json.loads(subprocess.check_output(['node', '-e', "const M=require('./mc-problems.js');console.log(JSON.stringify([...M.MATH,...M.ENGLISH,...M.MATH_IA,...M.SCIENCE].map(p=>p.id)))"])))
days = sys.argv[1:] or sorted(D)
errs, seen, n = [], set(), 0
for day in days:
    if day not in D: errs.append(f'{day}: ありません'); continue
    S = D[day]
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day): errs.append(f'{day}: 日付の形')
    for g, ch in (('math', 'm'), ('science', 's'), ('english', 'e')):
        L = S.get(g) or []
        if len(L) != 5: errs.append(f'{day} {g}: 5 問ではない ({len(L)})')
        for i, p in enumerate(L):
            n += 1
            pid = p.get('id', '')
            want = 'd' + day[2:4] + day[5:7] + day[8:10] + ch + str(i + 1)
            if pid != want: errs.append(f'{day} {g}[{i}]: id は {want} ({pid})')
            if pid in seen or pid in old: errs.append(f'{pid}: id が重複')
            seen.add(pid)
            if not str(p.get('t', '')).strip() or not str(p.get('e', '')).strip(): errs.append(f'{pid}: 問題文か解説がない')
            if 'ref' in p and not re.fullmatch(r'(.+大学|大学入学共通テスト|大学入試センター試験) \d{4}年度', p['ref']): errs.append(f'{pid}: ref は「〇〇大学 2003年度」「大学入学共通テスト 2023年度」の形')
            c = p.get('c')
            if c is not None:
                if len(c) != 4 or len(set(c)) != 4: errs.append(f'{pid}: 選択肢は異なる 4 つ')
                if not (isinstance(p.get('a'), int) and 0 <= p['a'] < 4): errs.append(f'{pid}: a は 0〜3')
            elif not isinstance(p.get('a'), int): errs.append(f'{pid}: a は整数')
            if g == 'math':
                if c is not None: errs.append(f'{pid}: 数学は整数の答え')
                if not p.get('py'): errs.append(f'{pid}: py がない'); continue
                env = {}
                try: exec(p['py'], env)
                except Exception as e: errs.append(f'{pid}: py のエラー {e}'); continue
                if env.get('ans') != p['a']: errs.append(f'{pid}: 答えが合わない (a={p["a"]} py={env.get("ans")})')
            if g == 'science' and p.get('s') not in ('phys', 'chem', 'bio'): errs.append(f'{pid}: s は phys/chem/bio')
            if g == 'english' and c is None: errs.append(f'{pid}: 英語は 4 択')
print(f'checked {len(days)} days {n} problems')
print('errors', errs if errs else 'none')
sys.exit(1 if errs else 0)
