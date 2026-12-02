#!/usr/bin/env python3
"""
#1 卖方采集 Agent — Mascus 多子站爬虫（uk/de/ua/pl，换源重采）
=================================================
替代已上 DataDome 商业反爬、首页/sitemap/详情页全部 403 的 Agriaffaires。

Mascus 为 Next.js 服务端渲染，列表页 HTML 内直接含品牌型号、年份、工时、
地区、卖家、GBP 价格，纯 HTTP 即可抓取（实测 2026-10 HTTP 200，约 730KB/页）。

## 数据来源结构（实测抓取的稳定锚点；类名的 hash 后缀会随构建变化，故只用前缀匹配）
  列表项容器 : <div class=" ... SearchResultItem_searchResultItemWrapper__<hash> ..."? data-index="N">
  标题       : <a class="SearchResultItem_assetHeaderUrl__<hash>" href="/agriculture/tractors/<slug>">
                 <h3 class="SearchResultItem_brandmodel__<hash>">John Deere 6155R</h3>
  元信息行   : <p class="basicText2Style">Tractors • 2017 • 8052h • Green Ore,  UK ...</p>
  价格       : <div class="SearchResultItem_priceWrapper__<hash>"><div class="heading5">92,945 GBP</div>
               无价时显示 "POA"（Price On Application）
  卖家       : <div class="SearchResultItem_companyLink__<hash>"><a ...>Hunt Forest Group</a>
  分页       : 第 N 页 URL = "<category>,<N>,relevance,search.html"（第 1 页即类别 URL 本身）
  注：正文夹带 Next.js 水合注释 "<!-- -->"，解析前需先剔除。

## 输出契约（与 scripts/import-seller-scout.ts 的 IntlOutput 完全对齐）
  { scrapedAt, source:"mascus", totalListings, withPrice, priceOnRequest,
    platformStats:{"mascus":N}, listings:[ {brand, modelName, year, engineHours,
    priceCny, priceEur, country, location, sellerName, sellerPhone, source,
    sourceDate, sourceUrl} ] }

## 币种
  各子站报价币种不同（uk=GBP / de=EUR / ua=UAH / pl=PLN），按 MASCUS_SITES 内的
  rate_to_cny 换算 priceCny，并按 EUR_CNY_RATE 同步给出 priceEur（便于统一对账）。

用法:
  python scripts/scrape_mascus.py
环境变量（可选）:
  HTTPS_PROXY       代理地址（默认直连）
  MASCUS_MAX_PAGES  最多抓取页数（默认 2）
  MASCUS_CATEGORY   自定义类别 URL（默认覆盖当前子站类别；多子站时仅作用于被 MASCUS_SITE 选定的站）
  MASCUS_SITE       限定单站（uk/de/ua/pl 之一）；不设置则全跑
  MASCUS_ENRICH     详情页补全电话开关（默认 1；设 0 关闭，仅跑列表）
"""

import json
import os
import re
import sys
import time
import subprocess
import html as html_lib
import hashlib
from datetime import datetime

import requests

# ── 配置 ──

# 汇率统一源：读本地 ExchangeRate 表（exchangeRateService 同源，零境外出网）。
#   rate_to_cny = 1 单位该币种 ≈ 多少人民币
# 静态兜底取 config UPDATE_STRATEGY.fallbackStrategy.staticRates 的倒数（来源 Frankfurter.app，
# 快照基准日 2026-10-09）；UAH/PLN 不在 config 50 币内，沿用 2026-10 市场近似值作为
# 明确标注来源与基准日的 fallback。仅在库不可用/缺币种时使用，绝不写死实时牌价。
_FX_STATIC = {
    "CNY": 1.0,
    "EUR": 1 / 0.13335,
    "GBP": 1 / 0.11303,
    "USD": 1 / 0.14943,
    "UAH": 0.17,  # 来源：mascus 采集历史口径，基准日 2026-10（config 未覆盖）
    "PLN": 1.8,   # 来源：mascus 采集历史口径，基准日 2026-10（config 未覆盖）
}

def load_fx_rates():
    out = dict(_FX_STATIC)
    js = (
        'const {PrismaClient}=require("@prisma/client");'
        'const c=new PrismaClient();'
        'c.exchangeRate.findMany({where:{baseCurrency:"CNY"},orderBy:{effectiveDate:"desc"},take:200})'
        '.then(rs=>{const seen=new Set();for(const r of rs){const k=String(r.targetCurrency||"").toUpperCase();'
        'if(!k||k==="CNY"||seen.has(k))continue;seen.add(k);if(Number.isFinite(r.rate)&&r.rate>0)'
        'console.log(k+"="+(1/r.rate));}})'
        '.catch(()=>{}).finally(()=>c.$disconnect());'
    )
    try:
        p = subprocess.run(
            ["node", "-e", js],
            capture_output=True, text=True, timeout=30,
        )
        for line in (p.stdout or "").splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                try:
                    out[k.strip()] = float(v)
                except ValueError:
                    pass
    except Exception:
        pass
    return out

_FX_RATES = load_fx_rates()
EUR_CNY_RATE = _FX_RATES["EUR"]

PROXY = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy") or ""
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
)
HEADERS = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-GB,en;q=0.9,zh-CN;q=0.8",
    "Referer": "https://www.mascus.co.uk/",
}

# Mascus 各区域子站：DOM 结构完全一致，仅域名 / 币种 / 区域不同。
# 老板确认「换源重采」主力切到欧洲子站；原 mascus.co.uk 仅是其中之一。
# rate_to_cny = 1 单位该币种 ≈ 多少人民币，统一从 _FX_RATES 取（库内实时值优先）。
MASCUS_SITES = [
    {"key": "uk", "base": "https://www.mascus.co.uk",  "ccy": "GBP", "rate_to_cny": _FX_RATES["GBP"], "cat": "https://www.mascus.co.uk/agriculture/tractors"},
    {"key": "de", "base": "https://www.mascus.de",     "ccy": "EUR", "rate_to_cny": _FX_RATES["EUR"], "cat": "https://www.mascus.de/agriculture/tractors"},
    {"key": "ua", "base": "https://www.mascus.com.ua", "ccy": "UAH", "rate_to_cny": _FX_RATES["UAH"], "cat": "https://www.mascus.com.ua/agriculture/tractors"},
    {"key": "pl", "base": "https://www.mascus.pl",     "ccy": "PLN", "rate_to_cny": _FX_RATES["PLN"], "cat": "https://www.mascus.pl/agriculture/tractors"},
]
# 兼容旧单站环境变量：MASCUS_CATEGORY 可覆盖类别；MASCUS_SITE 可限定只跑某子站（uk/de/ua/pl）
DEFAULT_CATEGORY = "https://www.mascus.co.uk/agriculture/tractors"
MAX_PAGES = int(os.environ.get("MASCUS_MAX_PAGES", "2") or "2")
# 详情页补全卖家电话（默认开；设 MASCUS_ENRICH=0 关闭，仅跑列表页）
ENRICH_DETAIL = os.environ.get("MASCUS_ENRICH", "1") not in ("0", "false", "False")

# 9 大国际品牌（沿用国内爬虫定义）→ 中文名 + 英文名 + 别名
BRANDS = [
    {"zh": "约翰迪尔", "en": "John Deere", "alias": ["JD", "Deere"]},
    {"zh": "克拉斯", "en": "Claas", "alias": ["CLAAS"]},
    {"zh": "纽荷兰", "en": "New Holland", "alias": []},
    {"zh": "凯斯", "en": "Case IH", "alias": ["Caseih", "Case"]},
    {"zh": "麦赛福格森", "en": "Massey Ferguson", "alias": ["MF"]},
    {"zh": "明斯克", "en": "MTZ", "alias": ["Belarus", "白俄罗斯"]},
    {"zh": "久保田", "en": "Kubota", "alias": []},
    {"zh": "科罗尼", "en": "Krone", "alias": []},
    {"zh": "麦克海尔", "en": "McHale", "alias": []},
]

OUTPUT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mascus_data.json")


# ── 文本 / 数值工具 ──

def clean_text(fragment: str) -> str:
    """去标签、还原 HTML 实体、压缩空白。"""
    if not fragment:
        return ""
    txt = re.sub(r"<[^>]+>", " ", fragment)
    txt = html_lib.unescape(txt)
    return re.sub(r"\s+", " ", txt).strip()


def parse_price(text: str, ccy: str, rate_to_cny: float):
    """从价格片段解析金额，按子站币种换算人民币 / 欧元。POA / 议价返回 (None, None, None)。

    返回 (price_cny, price_eur, raw_num)。raw_num 为该币种原始数值（用于审计）。
    """
    if not text:
        return None, None, None
    if re.search(r"\bPOA\b|price on application|on request|call for price", text, re.IGNORECASE):
        return None, None, None
    m = re.search(r"([\d][\d,\.]*)\s*(?:GBP|£|€|EUR|₴|UAH|zł|PLN)", text, re.IGNORECASE)
    if not m:
        return None, None, None
    try:
        num = float(m.group(1).replace(",", ""))
    except ValueError:
        return None, None, None
    price_cny = round(num * rate_to_cny, 2)
    price_eur = round(num * rate_to_cny / EUR_CNY_RATE, 2)
    return price_cny, price_eur, num


def split_brand_model(title: str) -> tuple[str, str]:
    """把 'John Deere 6155R' 拆为（中文品牌名, 型号）。未收录品牌保留原英文名。"""
    t = (title or "").strip()
    best_name = ""
    best_zh = ""
    for b in BRANDS:
        for name in [b["en"]] + b["alias"] + [b["zh"]]:
            if name and t.lower().startswith(name.lower()) and len(name) > len(best_name):
                best_name, best_zh = name, b["zh"]
    if best_name:
        return best_zh, t[len(best_name):].strip()
    # 未收录品牌：取标题首个字母词作为品牌名（保留原站英文名，不伪造中文名）
    m = re.match(r"^([A-Za-z][A-Za-z\-]*)", t)
    if m:
        return m.group(1), t[m.end():].strip().lstrip("-.,")
    return "", t


def parse_meta(meta: str) -> tuple[int | None, int | None, str]:
    """解析 'Tractors • 2017 • 8052h • Green Ore,  UK • Hunt Forest Group'。

    返回 (年份, 工时, 地区)。
    """
    parts = [p.strip() for p in re.split(r"•", meta or "") if p.strip()]
    year = None
    hours = None
    location = ""
    for p in parts:
        if re.fullmatch(r"(?:19|20)\d{2}", p):
            year = int(p)
        elif re.fullmatch(r"[\d,\.]+\s*h(?:rs?|ours?)?", p, re.IGNORECASE):
            hours = int(re.sub(r"[^\d]", "", p))
    # 地区：优先取含逗号（城市, 国家）的片段，其次取工时后一段
    for i, p in enumerate(parts):
        if "," in p and not re.fullmatch(r"[\d,\.\s]*", p):
            location = p
            break
    if not location:
        for i, p in enumerate(parts):
            if re.fullmatch(r"[\d,\.]+\s*h(?:rs?|ours?)?", p, re.IGNORECASE):
                if i + 1 < len(parts):
                    location = parts[i + 1]
                break
    return year, hours, location


def country_from_location(location: str) -> str:
    """从 'Green Ore,  UK' 提取国家（取最后一段）。"""
    if not location or "," not in location:
        return location.strip()
    return location.rsplit(",", 1)[-1].strip()


# ── HTTP ──

def get_session() -> requests.Session:
    sess = requests.Session()
    sess.headers.update(HEADERS)
    if PROXY:
        sess.proxies = {"http": PROXY, "https": PROXY}
    return sess


def fetch_html(sess: requests.Session, url: str):
    """抓取页面，返回 (status_code, html_text)。异常时 status_code 为 0。"""
    try:
        resp = sess.get(url, timeout=35, allow_redirects=True)
        html = resp.content.decode("utf-8", errors="replace")
        return resp.status_code, html
    except Exception as e:
        print(f"    ⚠️ 请求异常 {url}: {e}")
        return 0, ""


def page_url(category: str, page: int) -> str:
    """构造第 N 页 URL（第 1 页即类别 URL）。"""
    if page <= 1:
        return category
    return f"{category},{page},relevance,search.html"


# ── 列表解析 ──

# 仅用「类名前缀」定位（hash 后缀随构建变化，不能写死）
RE_WRAPPER = "SearchResultItem_searchResultItemWrapper__"
RE_TITLE = r'class="SearchResultItem_brandmodel__[^"]*"[^>]*>(.*?)</h3>'
RE_HREF = r'class="SearchResultItem_assetHeaderUrl__[^"]*"\s+href="([^"]+)"'
RE_META = r'<p class="basicText2Style"[^>]*>(.*?)</p>'
RE_PRICE = r'class="SearchResultItem_priceWrapper__[^"]*".*?<div class="heading5"[^>]*>(.*?)</div>'
RE_COMPANY = r'class="SearchResultItem_companyLink__[^"]*"><a[^>]*>(.*?)</a>'


def parse_list_page(html: str, site: dict) -> list[dict]:
    """解析 Mascus 列表页，返回原始条目列表。site = MASCUS_SITES 中的一项。"""
    items: list[dict] = []
    # 剔除 Next.js 水合注释，避免污染文本
    html = html.replace("<!-- -->", "")
    blocks = html.split(RE_WRAPPER)
    today = datetime.now().strftime("%Y%m%d")
    base = site["base"]
    src = f"mascus_{site['key']}"

    for blk in blocks[1:]:
        try:
            m_title = re.search(RE_TITLE, blk, re.DOTALL)
            m_href = re.search(RE_HREF, blk)
            if not m_title:
                continue
            title = clean_text(m_title.group(1))
            if not title:
                continue

            m_meta = re.search(RE_META, blk, re.DOTALL)
            meta = clean_text(m_meta.group(1)) if m_meta else ""
            year, hours, location = parse_meta(meta)

            m_price = re.search(RE_PRICE, blk, re.DOTALL)
            price_block = clean_text(m_price.group(1)) if m_price else ""
            price_cny, price_eur, _ = parse_price(price_block, site["ccy"], site["rate_to_cny"])

            m_company = re.search(RE_COMPANY, blk, re.DOTALL)
            seller = clean_text(m_company.group(1)) if m_company else ""

            brand_zh, model = split_brand_model(title)

            items.append({
                "brand": brand_zh,
                "modelName": (model or title)[:80],
                "year": year,
                "engineHours": hours,
                "priceCny": price_cny,
                "priceEur": price_eur,
                "country": country_from_location(location),
                "location": location,
                "sellerName": seller,
                # 列表页无电话；若 ENRICH_DETAIL 开启，main() 会进详情页补全
                "sellerPhone": "",
                "source": src,
                "sourceDate": today,
                "sourceUrl": (base + m_href.group(1)) if m_href else "",
            })
        except Exception as e:
            print(f"    ⚠️ 条目解析跳过: {e}")
            continue

    return items


# ── 详情页补全卖家电话 ──
RE_TEL = re.compile(r'href="tel:([^"]+)"')
RE_PHONE = re.compile(r"(\+?\d[\d\s\-()\.]{7,}\d)")


def enrich_mascus_detail(sess: "requests.Session", item: dict) -> None:
    """进详情页补全 sellerPhone；抓不到则保持空串，绝不抛出。"""
    if not item.get("sourceUrl"):
        return
    status, html = fetch_html(sess, item["sourceUrl"])
    if status != 200 or not html:
        return
    html = html.replace("<!-- -->", "")
    m = RE_TEL.search(html)
    if m:
        item["sellerPhone"] = m.group(1).strip()
        return
    # 退化：抓含 Phone/Tel 关键词附近的号码
    for kw in ("Phone", "Tel", "Telephone", "Mobil", "Contact"):
        idx = html.find(kw)
        if idx != -1:
            seg = clean_text(html[idx:idx + 160])
            mm = RE_PHONE.search(seg)
            if mm:
                item["sellerPhone"] = mm.group(0).strip()
                return


def dedupe(items: list[dict]) -> list[dict]:
    """按 (品牌, 型号, 年份, 地区, 价格, 链接) 去重。"""
    seen = set()
    unique: list[dict] = []
    for it in items:
        key = "|".join([
            str(it.get("brand", "")),
            str(it.get("modelName", "")),
            str(it.get("year") or ""),
            str(it.get("location", "")),
            str(it.get("priceCny") or ""),
            str(it.get("sourceUrl", "")),
        ])
        h = hashlib.md5(key.encode("utf-8")).hexdigest()
        if h in seen:
            continue
        seen.add(h)
        unique.append(it)
    return unique


def main() -> int:
    # 选定要跑的子站：MASCUS_SITE 限定单个；否则全跑
    env_site = os.environ.get("MASCUS_SITE", "").strip().lower()
    sites = [s for s in MASCUS_SITES if s["key"] == env_site] if env_site else MASCUS_SITES
    if not sites:
        print(f"❌ 未知 MASCUS_SITE={env_site!r}，可选: {','.join(s['key'] for s in MASCUS_SITES)}")
        return 2

    print("=" * 60)
    print("🚜 #1 卖方采集 — Mascus 多子站（换源重采）")
    print(f"📅 {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"🔧 代理: {'已配置' if PROXY else '未配置（直连）'}｜详情补电话: {'开' if ENRICH_DETAIL else '关'}")
    print(f"🔧 子站: {', '.join(s['key'] for s in sites)}｜每站最多页数: {MAX_PAGES}")
    print("=" * 60)

    sess = get_session()
    all_items: list[dict] = []
    fail_reasons: list[str] = []

    for site in sites:
        category = os.environ.get("MASCUS_CATEGORY", site["cat"]).strip() or site["cat"]
        print(f"\n── 子站 {site['key']} ({site['base']}) ｜ 币种 {site['ccy']} ｜ 类别 {category}")
        for page in range(1, MAX_PAGES + 1):
            url = page_url(category, page)
            status, html = fetch_html(sess, url)
            print(f"  page {page}: HTTP {status}, {len(html)} bytes")
            if status != 200 or not html:
                fail_reasons.append(f"{site['key']} page {page} HTTP {status}")
                continue
            page_items = parse_list_page(html, site)
            print(f"  page {page}: 命中 {len(page_items)} 条")
            if not page_items:
                break
            all_items.extend(page_items)
            if page < MAX_PAGES:
                time.sleep(1.0)

    # 详情页补全卖家电话（mascus 列表页无电话）
    if ENRICH_DETAIL:
        todo = [it for it in all_items if not it.get("sellerPhone")]
        print(f"\n▶ 详情补全电话（{len(todo)} 条）...")
        ok = 0
        for it in todo:
            enrich_mascus_detail(sess, it)
            if it.get("sellerPhone"):
                ok += 1
        print(f"  补全成功: {ok}/{len(todo)}")

    unique = dedupe(all_items)

    with_price = sum(1 for x in unique if x.get("priceCny"))
    on_request = sum(1 for x in unique if not x.get("priceCny"))
    with_phone = sum(1 for x in unique if x.get("sellerPhone"))

    output = {
        "scrapedAt": datetime.now().isoformat(),
        "source": "mascus",
        "totalListings": len(unique),
        "withPrice": with_price,
        "priceOnRequest": on_request,
        "withPhone": with_phone,
        "platformStats": {s["key"]: sum(1 for x in unique if x.get("source") == f"mascus_{s['key']}") for s in MASCUS_SITES},
        "listings": unique,
    }

    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print("\n" + "=" * 60)
    print("✅ 采集完成（Mascus 多子站）")
    print(f"📊 总条数: {output['totalListings']}｜有价: {with_price}｜待询: {on_request}｜有电话: {with_phone}")
    print(f"📊 各子站: {output['platformStats']}")
    if output["totalListings"] == 0:
        print("⚠️  0 条：可能触发反爬、结构变更或网络不可达。原因：")
        if fail_reasons:
            for r in fail_reasons:
                print(f"     - {r}")
        else:
            print("     - 页面可访问但未解析到任何列表项（选择器可能已失效）")
    print(f"📁 输出文件: {OUTPUT_FILE}")
    print("=" * 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
