# 神域ノ刻 競馬モデル: 素材シート (public/games/pachinko/assets/horse/source/sheet.png) から素材を切り出す
#   python3 tools/horse_assets.py [名前の先頭 ...]   (要: pillow numpy。キャラ・馬の背景をぬくのに rembg)
# 出力: public/games/pachinko/assets/horse/<分類>/<名前>.webp と manifest.json
# 文字が描きこまれた部分 (馬のカード・ボタンの文字・ランキング表・「1着」など) は使わない (文字は HTML で出す)
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'games', 'pachinko', 'assets', 'horse')
SH = Image.open(os.path.join(ROOT, 'source', 'sheet.png')).convert('RGBA')

_s = {}
def rembg(box, model='isnet-anime'):
    from rembg import remove, new_session
    if model not in _s: _s[model] = new_session(model)
    return trim(remove(SH.crop(box).convert('RGB'), session=_s[model], post_process_mask=True))

def trim(im, th=8):
    a = np.array(im)[:, :, 3]; ys, xs = np.nonzero(a > th)
    if not len(xs): return im
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))

def rect(box): return SH.crop(box).convert('RGB')

def ellipse(box, pad=0.02):  # 丸い素材 (ランクの紋章・丸いボタン): 楕円の外を透明に (ふちはぼかす)
    im = SH.crop(box).convert('RGBA'); w, h = im.size
    m = Image.new('L', (w * 4, h * 4), 0); ImageDraw.Draw(m).ellipse((w * 4 * pad, h * 4 * pad, w * 4 * (1 - pad), h * 4 * (1 - pad)), fill=255)
    m = m.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1))
    im.putalpha(m); return im

def glow(box, lo=60, hi=170):  # 暗い背景の光: 明るさから透明度を作る (加算で重ねる前提)
    a = np.array(SH.crop(box).convert('RGB')).astype(float); v = a.max(axis=2)
    al = np.clip((v - lo) / (hi - lo), 0, 1)
    return trim(Image.fromarray(np.dstack([np.where(al[..., None] > 0.02, a, 0), al * 255]).astype(np.uint8), 'RGBA'))

def round_rect(box, r=0.08):  # 角丸の写真 (競馬場など): 角を少し丸めて切る
    im = SH.crop(box).convert('RGBA'); w, h = im.size
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=int(min(w, h) * r), fill=255); im.putalpha(m); return im

def edge_fade(im, side=0.06, bottom=0.1, top=0.0):
    a = np.array(im).astype(float); h, w = a.shape[:2]
    fx = np.minimum(np.clip(np.arange(w) / max(1, w * side), 0, 1), np.clip((w - 1 - np.arange(w)) / max(1, w * side), 0, 1))
    fy = np.clip((h - 1 - np.arange(h)) / max(1, h * bottom), 0, 1)
    if top: fy = np.minimum(fy, np.clip(np.arange(h) / (h * top), 0, 1))
    a[:, :, 3] *= np.outer(fy, fx); return Image.fromarray(a.astype(np.uint8))

FACE_X = [(776, 873), (881, 980), (988, 1086), (1092, 1187)]
FACE_Y = [(8, 106), (114, 211), (221, 326)]
A = {
  # キャラ・馬 (背景をぬく)
  'characters/jockey': ('rembg', ((0, 0, 262, 330),), 560, 'fade'),
  'characters/miko': ('rembg', ((262, 0, 503, 330),), 560, 'fade'),
  'horses/hero': ('rembg', ((500, 0, 768, 330),), 600, 'fade'),
  **{f'characters/face-jockey-{i + 1}': ('rect', ((x0, FACE_Y[0][0], x1, FACE_Y[0][1]),), 200, None) for i, (x0, x1) in enumerate(FACE_X)},
  **{f'characters/face-miko-{i + 1}': ('rect', ((x0, FACE_Y[1][0], x1, FACE_Y[1][1]),), 200, None) for i, (x0, x1) in enumerate(FACE_X)},
  **{f'horses/face-{i + 1}': ('rect', ((x0, FACE_Y[2][0], x1, FACE_Y[2][1]),), 220, None) for i, (x0, x1) in enumerate(FACE_X)},
  'horses/winner': ('round', ((996, 596, 1205, 792),), 420, None),
  # 走る馬 (背景をぬく・ゼッケンの番号は画面で上からかぶせる)
  'horses/run-1': ('rembg', ((0, 798, 182, 905), 'isnet-general-use'), 360, None),
  'horses/run-2': ('rembg', ((182, 798, 352, 905), 'isnet-general-use'), 360, None),
  'horses/run-3': ('rembg', ((352, 798, 522, 905), 'isnet-general-use'), 360, None),
  'horses/run-4': ('rembg', ((548, 798, 735, 905), 'isnet-general-use'), 360, None),
  # 競馬場
  'racecourses/stands': ('round', ((396, 336, 706, 578),), 900, None),
  'racecourses/gate': ('round', ((722, 336, 1195, 580),), 1000, None),
  'racecourses/turf-good': ('round', ((1207, 349, 1380, 401),), 420, None),
  'racecourses/dirt-good': ('round', ((1207, 406, 1380, 458),), 420, None),
  'racecourses/turf-heavy': ('round', ((1207, 463, 1380, 516),), 420, None),
  'racecourses/dirt-bad': ('round', ((1207, 520, 1380, 575),), 420, None),
  'racecourses/sakura': ('round', ((944, 952, 1318, 1010),), 900, None),
  'racecourses/night': ('round', ((1357, 930, 1522, 1015),), 420, None),
  # ランクの紋章
  'ranks/G': ('ellipse', ((1205, 12, 1279, 94),), 160, None),
  'ranks/F': ('ellipse', ((1283, 12, 1358, 94),), 160, None),
  'ranks/E': ('ellipse', ((1360, 12, 1436, 94),), 160, None),
  'ranks/D': ('ellipse', ((1437, 12, 1515, 94),), 160, None),
  'ranks/C': ('ellipse', ((1203, 100, 1276, 178),), 160, None),
  'ranks/B': ('ellipse', ((1272, 100, 1346, 178),), 160, None),
  'ranks/A': ('ellipse', ((1329, 100, 1402, 178),), 160, None),
  'ranks/S': ('ellipse', ((1454, 100, 1527, 178),), 160, None),
  'ranks/SS': ('ellipse', ((1232, 176, 1344, 268),), 220, None),
  'ranks/SSS': ('ellipse', ((1352, 176, 1490, 268),), 260, None),
  # アイコン
  'ui/horseshoe-gold': ('rembg', ((1198, 270, 1262, 340), 'isnet-general-use'), 120, None),
  'ui/horseshoe-silver': ('rembg', ((1262, 270, 1325, 340), 'isnet-general-use'), 120, None),
  'ui/crown': ('rembg', ((1325, 270, 1388, 340), 'isnet-general-use'), 120, None),
  'ui/up': ('rembg', ((1390, 270, 1452, 340), 'isnet-general-use'), 120, None),
  'ui/trophy': ('rembg', ((1449, 268, 1532, 342), 'isnet-general-use'), 140, None),
  'ui/banner-gold': ('round', ((942, 890, 1320, 945),), 760, None),
  'ui/strip-purple': ('round', ((1357, 866, 1524, 926),), 340, None),
  # ボタン (文字のない部分だけ)
  'buttons/horseshoe': ('ellipse', ((784, 882, 928, 1018),), 240, None),
  'buttons/gear': ('ellipse', ((866, 812, 954, 860), 0.0), 120, None),
  'buttons/sound': ('rect', ((982, 806, 1078, 866),), 160, None),
  'buttons/auto': ('rect', ((1096, 806, 1196, 866),), 160, None),
  'buttons/skip': ('rect', ((1214, 806, 1318, 866),), 160, None),
  # エフェクト (暗い背景をぬく)
  'effects/dust': ('glow', ((4, 912, 196, 1018), 140, 215), 400, None),
  'effects/spark-blue': ('glow', ((200, 912, 392, 1018), 120, 220), 400, None),
  'effects/burst-gold': ('glow', ((392, 912, 562, 1018), 120, 220), 400, None),
  'effects/petals': ('glow', ((562, 912, 762, 1018), 110, 200), 400, None),
}

def fit(im, mx):
    w, h = im.size; k = mx / max(w, h)
    if k < 1: return im.resize((round(w * k), round(h * k)), Image.LANCZOS)
    if k > 1.3: return im.resize((round(w * k), round(h * k)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
    return im

only = sys.argv[1:]
mp = os.path.join(ROOT, 'manifest.json')
man = json.load(open(mp)) if os.path.exists(mp) else {}
for name, (mode, args, mx, post) in A.items():
    if only and not any(name.startswith(o) for o in only): continue
    im = {'rembg': rembg, 'rect': rect, 'ellipse': ellipse, 'glow': glow, 'round': round_rect}[mode](*args)
    im = fit(im, mx)
    if post == 'fade': im = edge_fade(im)
    out = os.path.join(ROOT, name + '.webp'); os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, 'WEBP', quality=90, method=6); man[name] = [im.width, im.height]; print(name, im.size)
json.dump(man, open(mp, 'w'), ensure_ascii=False, indent=0, sort_keys=True)
