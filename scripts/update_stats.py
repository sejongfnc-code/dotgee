#!/usr/bin/env python3
"""Play Console 일괄 보고서(Cloud Storage) -> stats.json 자동 갱신.

필요한 환경변수(GitHub Secrets/Variables):
  PLAY_SA_JSON   서비스 계정 JSON 전체 (비밀)
  PLAY_BUCKET    버킷 이름 (예: pubsite_prod_rev_6376299994042550827)
  PLAY_BUCKET_FIN (선택) 매출 보고서가 다른 버킷일 때

사용:
  python scripts/update_stats.py                 # 실제 GCS에서 받아 stats.json 갱신
  python scripts/update_stats.py --dry-run       # 계산만 하고 파일은 안 씀
  python scripts/update_stats.py --local-dir DIR # 테스트: DIR 아래 버킷과 같은 폴더 구조 사용
비밀값이 없으면 조용히 종료 코드 0(건너뜀).
"""
import argparse, csv, datetime as dt, io, json, os, re, sys, urllib.parse, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATS = os.path.join(ROOT, "stats.json")
HISTORY = os.path.join(ROOT, "sales-history.json")
APPS = os.path.join(ROOT, "scripts", "play_apps.json")
KST = dt.timezone(dt.timedelta(hours=9))
REVENUE_COL = os.environ.get("PLAY_REVENUE_COLUMN", "charged amount")  # 또는 "item price"


# ---------- 원본 접근 ----------
class LocalSrc:
    def __init__(self, d): self.d = d
    def list(self, prefix):
        out = []
        base = os.path.join(self.d, prefix)
        parent = os.path.dirname(base)
        if os.path.isdir(parent):
            for n in sorted(os.listdir(parent)):
                p = os.path.join(parent, n)
                rel = os.path.relpath(p, self.d).replace(os.sep, "/")
                if rel.startswith(prefix) and os.path.isfile(p): out.append(rel)
        return out
    def get(self, name):
        p = os.path.join(self.d, name)
        if not os.path.isfile(p): return None
        return open(p, "rb").read()


class GcsSrc:
    def __init__(self, bucket, sa_json):
        import google.auth.transport.requests as tr
        from google.oauth2 import service_account
        info = json.loads(sa_json)
        creds = service_account.Credentials.from_service_account_info(
            info, scopes=["https://www.googleapis.com/auth/devstorage.read_only"])
        self.s = tr.AuthorizedSession(creds)
        self.bucket = bucket
    def list(self, prefix):
        names, tok = [], None
        while True:
            q = {"prefix": prefix, "fields": "items(name),nextPageToken"}
            if tok: q["pageToken"] = tok
            r = self.s.get("https://storage.googleapis.com/storage/v1/b/%s/o" % self.bucket, params=q, timeout=60)
            if r.status_code != 200:
                raise RuntimeError("목록 실패 %s %s: %s" % (prefix, r.status_code, r.text[:200]))
            j = r.json(); names += [i["name"] for i in j.get("items", [])]
            tok = j.get("nextPageToken")
            if not tok: return names
    def get(self, name):
        u = "https://storage.googleapis.com/storage/v1/b/%s/o/%s?alt=media" % (self.bucket, urllib.parse.quote(name, safe=""))
        r = self.s.get(u, timeout=120)
        if r.status_code == 404: return None
        if r.status_code != 200:
            raise RuntimeError("받기 실패 %s %s" % (name, r.status_code))
        return r.content


# ---------- CSV 도우미 ----------
def decode(b):
    if b[:2] in (b"\xff\xfe", b"\xfe\xff"): return b.decode("utf-16")
    return b.decode("utf-8-sig")

def rows(b):
    if b[:2] == b"PK":  # zip(매출 보고서)
        z = zipfile.ZipFile(io.BytesIO(b))
        b = b"".join(z.read(n) for n in z.namelist() if n.lower().endswith(".csv"))
    rd = csv.reader(io.StringIO(decode(b)))
    hdr = None
    for r in rd:
        if not r: continue
        if hdr is None:
            hdr = [h.strip().lower() for h in r]; continue
        if len(r) < len(hdr) // 2: continue
        yield dict(zip(hdr, r))

def num(s):
    s = (s or "").replace(",", "").replace("\u20a9", "").strip()
    if not s or s in ("-", "N/A"): return 0.0
    try: return float(s)
    except ValueError: return 0.0

def months(start, end):
    y, m = start.year, start.month
    while (y, m) <= (end.year, end.month):
        yield "%04d%02d" % (y, m)
        m += 1
        if m == 13: y, m = y + 1, 1


# ---------- 집계 ----------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--local-dir"); ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--today", help="테스트용 오늘 날짜 YYYY-MM-DD")
    a = ap.parse_args()

    stats = json.load(open(STATS, encoding="utf-8"))
    apps_raw = json.load(open(APPS, encoding="utf-8"))
    hidden = set(apps_raw.get("_released_false") or [])   # 스토어 출시 목록에 없는 패키지
    apps = {k: v for k, v in apps_raw.items() if not k.startswith("_") and isinstance(v, str)}
    launch = dt.date.fromisoformat(stats.get("launchDate") or "2026-12-04")
    today = dt.date.fromisoformat(a.today) if a.today else dt.datetime.now(KST).date()

    if a.local_dir:
        src = fin = LocalSrc(a.local_dir)
    else:
        sa, bucket = os.environ.get("PLAY_SA_JSON", "").strip(), os.environ.get("PLAY_BUCKET", "").strip()
        if not sa or not bucket:
            print("PLAY_SA_JSON / PLAY_BUCKET 이 없어 건너뜀"); return 0
        src = GcsSrc(bucket, sa)
        fb = os.environ.get("PLAY_BUCKET_FIN", "").strip()
        fin = GcsSrc(fb, sa) if fb else src

    ms = list(months(launch, today))
    # 패키지 목록: 버킷 목록 + 매핑 파일
    pk = set(apps)
    try:
        for n in src.list("stats/store_performance/store_performance_"):
            m = re.match(r"stats/store_performance/store_performance_(.+)_\d{6}_country\.csv$", n)
            if m: pk.add(m.group(1))
    except Exception as e:
        print("경고: 파일 목록을 못 읽어 매핑 파일의 패키지만 사용:", e)

    vis = {}; acq = {}      # 패키지 -> {date: n}
    inst_total = {}; inst_daily = {}
    missing = []
    for p in sorted(pk):
        for ym in ms:
            b = src.get("stats/store_performance/store_performance_%s_%s_country.csv" % (p, ym))
            if b is None: continue
            for r in rows(b):
                d = (r.get("date") or "")[:10]
                if not d: continue
                vis.setdefault(p, {}); acq.setdefault(p, {})
                vis[p][d] = vis[p].get(d, 0) + num(r.get("store listing visitors"))
                acq[p][d] = acq[p].get(d, 0) + num(r.get("store listing acquisitions"))
            b = src.get("stats/installs/installs_%s_%s_overview.csv" % (p, ym))
            if b is not None:
                for r in rows(b):
                    d = (r.get("date") or "")[:10]
                    if not d: continue
                    inst_daily.setdefault(p, {})[d] = num(r.get("daily user installs"))
                    t = num(r.get("total user installs"))
                    if t: inst_total.setdefault(p, {})[d] = t

    # 매출 (KRW만, 환불 차감)
    revenue = 0.0; other_cur = set()
    for ym in ms:
        b = fin.get("sales/salesreport_%s.zip" % ym) or fin.get("sales/salesreport_%s.csv" % ym)
        if b is None: continue
        for r in rows(b):
            d = (r.get("order charged date") or "")[:10]
            if not d or d < launch.isoformat(): continue
            cur = (r.get("currency of sale") or "").strip().upper()
            if cur and cur != "KRW": other_cur.add(cur); continue
            amt = num(r.get(REVENUE_COL) or r.get("item price"))
            st = (r.get("financial status") or "").lower()
            revenue += -abs(amt) if "refund" in st else amt

    all_dates = sorted({d for p in vis for d in vis[p]})
    if not all_dates:
        print("스토어 방문 데이터가 아직 없어 stats.json 은 그대로 둠"); return 0
    through = dt.date.fromisoformat(all_dates[-1])
    w0 = (through - dt.timedelta(days=27)).isoformat()
    L = launch.isoformat()

    def tot(m, lo=None):
        return int(round(sum(v for p in m for d, v in m[p].items() if d >= (lo or ""))))
    v28, c28 = tot(vis, w0), tot(acq, w0)
    vL, cL = tot(vis, L), tot(acq, L)

    new = json.loads(json.dumps(stats))   # 깊은 복사: 앱별 항목을 고쳐도 원본과 비교 가능
    old = lambda k: int(stats.get(k) or 0)
    new["storeVisitors28d"], new["installClicks28d"] = v28, c28
    new["visitorsSinceLaunch"] = max(old("visitorsSinceLaunch"), vL)   # 누적은 절대 줄지 않게
    new["clicksSinceLaunch"] = max(old("clicksSinceLaunch"), cL)
    if ms and (any(inst_total) or any(inst_daily)):
        t = sum((max(inst_total[p].items())[1] if p in inst_total else sum(inst_daily.get(p, {}).values())) for p in set(inst_total) | set(inst_daily))
        new["totalInstalls"] = max(old("totalInstalls"), int(t))
    if revenue or "revenueSinceLaunch" in stats:
        new["revenueSinceLaunch"] = max(old("revenueSinceLaunch"), int(round(revenue)))
    new["dataThrough"] = through.isoformat()  # 보고서가 며칠 늦으므로 '이 날짜까지' 표시용
    new["updated"] = dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M KST")

    # 앱별: 스토어 보고서(또는 매핑 파일)에 있는 모든 패키지를 perApp 에 넣음.
    # 매핑이 없으면 패키지명을 이름으로 넣어서, 새 앱도 홈피 '앱별 획득'에 자동으로 나오게 함.
    per_app = list(new.get("perApp", []))
    # 예전에 패키지명으로 들어간 앱에 나중에 이름을 매핑하면 그 이름으로 바꿈(값 유지)
    for x in per_app:
        if x.get("name") in apps and apps[x["name"]] != x["name"]:
            x["name"] = apps[x["name"]]
    byname = {x["name"]: x for x in per_app}
    unm = []
    report_pkgs = sorted((set(pk) | set(vis) | set(inst_total) | set(inst_daily) | set(apps)) - hidden)
    for p in report_pkgs:
        nm = apps.get(p) or p
        if not apps.get(p) and nm not in byname: unm.append(p)
        e = byname.get(nm)
        if e is None:
            e = {"name": nm, "visitors28d": 0, "installClicks28d": 0}
            per_app.append(e); byname[nm] = e
        if p in vis or p in acq:
            e["visitors28d"] = int(round(sum(v for d, v in vis.get(p, {}).items() if d >= w0)))
            e["installClicks28d"] = int(round(sum(v for d, v in acq.get(p, {}).items() if d >= w0)))
        if p in inst_total: e["installs"] = max(int(e.get("installs") or 0), int(max(inst_total[p].items())[1]))
    new["perApp"] = per_app
    # 필드 순서 유지하며 저장
    print("방문 28일 %s -> %s | 클릭 28일 %s -> %s | 누적 방문 %s 클릭 %s 매출 %s | 보고서 기준일 %s"
          % (stats.get("storeVisitors28d"), v28, stats.get("installClicks28d"), c28, new["visitorsSinceLaunch"], new["clicksSinceLaunch"], new.get("revenueSinceLaunch"), through))
    if unm: print("참고: 이름 매핑이 없어 패키지명으로 넣은 앱:", ", ".join(unm), "-> 보기 좋은 이름은 scripts/play_apps.json 에 추가")
    if other_cur: print("참고: KRW 외 통화 매출은 합산 제외:", ", ".join(sorted(other_cur)))

    same = {k: v for k, v in new.items() if k != "updated"} == {k: v for k, v in stats.items() if k != "updated"}
    if a.dry_run:
        print("dry-run: stats.json 쓰지 않음" + ("" if not same else " (숫자 변화 없음)"))
    elif same:
        print("숫자 변화 없음 -> stats.json 을 쓰지 않음")
    else:
        with open(STATS, "w", encoding="utf-8") as f:
            json.dump(new, f, ensure_ascii=False, indent=2); f.write("\n")
        print("stats.json 갱신됨")

    # ---------- sales-history.json 하루 기록 ----------
    hist_changed = update_history(new, apps, hidden, report_pkgs, acq, L, today, a.dry_run)
    return 0

# ---------- 날짜별 기록 (sales-history.json) ----------
def update_history(stats_new, apps, hidden, pkgs, acq, L, today, dry_run):
    """오늘(KST) 날짜 기록을 sales-history.json 에 덧붙이거나 같은 날짜가 있으면 갱신.
    acquisitions = 스토어 실적 보고서의 앱별 '획득'(출시일 이후 누적). change = 이전 날짜 기록 대비 증감."""
    try:
        hist = json.load(open(HISTORY, encoding="utf-8"))
    except FileNotFoundError:
        hist = {"days": []}
    days = [d for d in hist.get("days", []) if isinstance(d, dict) and d.get("date")]
    D = today.isoformat()
    cur = next((d for d in days if d["date"] == D), None)
    prev_days = sorted([d for d in days if d["date"] < D], key=lambda d: d["date"])
    prev = prev_days[-1] if prev_days else None
    prev_acq = {}
    for r in (prev or {}).get("acquisitions", []):
        if isinstance(r, dict) and r.get("name"):
            nm = apps.get(r["name"], r["name"])   # 패키지명으로 기록된 앱도 매핑된 이름으로
            prev_acq[nm] = prev_acq.get(nm, 0) + int(r.get("total") or 0)

    rows = {}
    for p in pkgs:
        nm = apps.get(p) or p
        tot = int(round(sum(v for d, v in acq.get(p, {}).items() if L <= d <= D)))
        rows[nm] = rows.get(nm, 0) + tot
    # 이전 기록에만 있는 앱도 빠지지 않게 (출시 목록에서 뺀 앱은 제외)
    hidden_names = {apps.get(p, p) for p in hidden}
    for nm in prev_acq:
        if nm not in hidden_names: rows.setdefault(nm, 0)
    acq_list = [{"name": nm, "total": t, "change": t - prev_acq.get(nm, 0)} for nm, t in rows.items()]
    acq_list.sort(key=lambda r: (-r["total"], r["name"]))

    entry = dict(cur) if cur else {}
    entry["date"] = D
    entry["updated"] = dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M KST")
    for k in ("liveApps", "totalInstalls", "storeVisitors28d", "installClicks28d",
              "visitorsSinceLaunch", "clicksSinceLaunch", "revenueSinceLaunch"):
        if k in stats_new: entry[k] = stats_new[k]
    if "revenueSinceLaunch" in stats_new: entry.setdefault("revenue28d", stats_new["revenueSinceLaunch"])
    entry["acquisitions"] = acq_list
    # 키 순서: date, updated 먼저
    order = ["date", "updated"]
    entry = {**{k: entry[k] for k in order}, **{k: v for k, v in entry.items() if k not in order}}

    if cur is not None:
        strip = lambda d: {k: v for k, v in d.items() if k != "updated"}
        if strip(cur) == strip(entry):
            print("sales-history.json: %s 기록 변화 없음" % D); return False
        days[days.index(cur)] = entry
        msg = "갱신"
    else:
        days.append(entry); msg = "추가"
    days.sort(key=lambda d: d["date"])
    hist["days"] = days
    if dry_run:
        print("dry-run: sales-history.json %s 기록 %s 예정 (앱 %d개)" % (D, msg, len(acq_list))); return False
    with open(HISTORY, "w", encoding="utf-8") as f:
        json.dump(hist, f, ensure_ascii=False, indent=2); f.write("\n")
    print("sales-history.json %s 기록 %s (앱 %d개)" % (D, msg, len(acq_list)))
    return True


if __name__ == "__main__":
    sys.exit(main())
