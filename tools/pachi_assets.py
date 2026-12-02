# 神域ノ刻: 素材シート (public/games/pachinko/assets/source/sheet1.png・sheet2.png) から素材を切り出す
#   python3 tools/pachi_assets.py            (要: pillow numpy scipy。キャラの背景を抜くのに rembg)
# 出力: public/games/pachinko/assets/<分類>/<名前>.webp と assets/manifest.json (大きさ)
# 切り出し方:
#   comp  … シート 2 の透明なすき間で分かれた素材。枠の中の、ほかの素材の部品は消す (隣の混入を防ぐ)
#   rembg … 背景つきのキャラ・役物を AI で背景をぬいて透過 (isnet-anime / isnet-general-use)
#   glow  … 暗い背景の光のエフェクト。明るさから透明度を作る (加算で重ねる前提)
#   opaque… 背景画像など四角のまま
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'games', 'pachinko', 'assets')
S1 = Image.open(os.path.join(ROOT, 'source', 'sheet1.png')).convert('RGBA')
S2 = Image.open(os.path.join(ROOT, 'source', 'sheet2.png')).convert('RGBA')
A2 = np.array(S2)[:, :, 3]
LAB = {th: ndimage.label(A2 > th)[0] for th in (60, 150)}

_sessions = {}
def rembg_cut(im, model):
    from rembg import remove, new_session
    if model not in _sessions: _sessions[model] = new_session(model)
    out = remove(im.convert('RGB'), session=_sessions[model], post_process_mask=True)
    return out

def comp(box, th=60, pad=2):
    x0, y0, x1, y1 = box
    x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(S2.width, x1 + pad), min(S2.height, y1 + pad)
    lab = LAB[th][y0:y1, x0:x1]
    keep = np.zeros(lab.shape, bool)
    full = LAB[th]
    sizes = np.bincount(full.ravel())
    for l in np.unique(lab):
        if l == 0: continue
        m = lab == l
        if m.sum() >= 0.6 * sizes[l]: keep |= m  # その部品の大部分がこの枠に入っていれば残す
    keep = ndimage.binary_dilation(keep, iterations=3)
    im = S2.crop((x0, y0, x1, y1))
    arr = np.array(im)
    arr[:, :, 3] = np.where(keep, arr[:, :, 3], 0)
    # 端の薄い透明度は 0〜255 に広げる (シートの透明度は最大 252)
    a = arr[:, :, 3].astype(float); arr[:, :, 3] = np.clip(a * 255 / 250, 0, 255).astype(np.uint8)
    return trim(Image.fromarray(arr))

def glow(sheet, box, lo=72, hi=170):
    im = sheet.crop(box).convert('RGB'); a = np.array(im).astype(float)
    v = a.max(axis=2)
    al = np.clip((v - lo) / (hi - lo), 0, 1)
    rgb = np.where(al[..., None] > 0.02, a, 0)
    out = np.dstack([rgb, al * 255]).astype(np.uint8)
    return trim(Image.fromarray(out, 'RGBA'))

def trim(im, th=8):
    a = np.array(im)[:, :, 3]
    ys, xs = np.nonzero(a > th)
    if not len(xs): return im
    return im.crop((max(0, xs.min() - 1), max(0, ys.min() - 1), min(im.width, xs.max() + 2), min(im.height, ys.max() + 2)))

def crop2(box):  # シート 2 の透過をそのまま使う (となりの素材と離れているもの)
    im = S2.crop(box); a = np.array(im); al = a[:, :, 3].astype(float); a[:, :, 3] = np.clip(al * 255 / 250, 0, 255).astype(np.uint8)
    return trim(Image.fromarray(a))

def opaque(sheet, box): return sheet.crop(box).convert('RGB')

def rb(sheet, box, model='isnet-anime', erode=0):
    im = rembg_cut(sheet.crop(box), model)
    if erode:
        a = np.array(im); al = Image.fromarray(a[:, :, 3]).filter(ImageFilter.MinFilter(erode * 2 + 1)); a[:, :, 3] = np.array(al); im = Image.fromarray(a)
    return trim(im)

# 名前: (分類, 作り方, 引数, 最大の大きさ)
A = {
  # キャラ (シート 2 の縦長の絵・背景をぬく)
  'characters/amatsu': ('rb', (S2, (0, 0, 228, 314)), 520),
  'characters/mikoto': ('rb', (S2, (231, 0, 431, 314)), 520),
  'characters/kohaku': ('rb', (S2, (434, 0, 641, 314)), 520),
  'characters/yamigami': ('rb', (S2, (645, 0, 855, 314)), 520),
  # キャラ (シート 1 の全身に近い絵・となりの人がまざらないよう 1 人ずつ)
  'characters/amatsu-full': ('rb', (S1, (0, 30, 222, 372)), 560),
  'characters/mikoto-full': ('rb', (S1, (215, 30, 432, 372)), 560),
  'characters/kohaku-full': ('rb', (S1, (420, 0, 648, 372)), 560),
  'characters/yamigami-full': ('rb', (S1, (618, 0, 856, 372)), 560),
  # 顔 (表情) 4×3
  **{f'characters/face-{n}': ('opaque', (S2, (x0, y0, x1, y1)), 160) for n, (x0, y0, x1, y1) in {
      'amatsu-1': (865, 2, 965, 101), 'amatsu-2': (968, 2, 1068, 101), 'amatsu-3': (1071, 2, 1170, 101), 
      'mikoto-3': (865, 106, 965, 197), 'mikoto-1': (968, 106, 1068, 197), 'kohaku-1': (1071, 106, 1170, 197), 'kohaku-2': (1174, 106, 1282, 197),
      'yamigami-1': (865, 203, 965, 310), 'mikoto-2': (968, 203, 1068, 310), 'kohaku-3': (1071, 203, 1170, 310), 'yamigami-2': (1174, 203, 1282, 310)}.items()},
  # 背景
  'backgrounds/shrine': ('opaque', (S2, (3, 322, 285, 538)), 900),
  'backgrounds/night': ('opaque', (S2, (296, 322, 537, 538)), 900),
  'backgrounds/inferno': ('opaque', (S2, (547, 322, 787, 538)), 900),
  'backgrounds/heaven': ('opaque', (S2, (799, 323, 1044, 538)), 900),
  'backgrounds/vortex': ('opaque', (S2, (1056, 323, 1309, 538)), 900),
  'backgrounds/sakura-night': ('opaque', (S1, (864, 44, 1088, 186)), 900),
  'backgrounds/sky-castle': ('opaque', (S1, (1100, 12, 1300, 186)), 900),
  'backgrounds/hell': ('opaque', (S1, (1313, 12, 1523, 186)), 900),
  'backgrounds/temple': ('opaque', (S1, (864, 200, 1033, 360)), 900),
  'backgrounds/forest': ('opaque', (S1, (1047, 200, 1264, 360)), 900),
  'backgrounds/palace': ('opaque', (S1, (1279, 200, 1522, 360)), 900),
  'backgrounds/title': ('opaque', (S1, (0, 30, 856, 372)), 1200),
  # 保留の玉
  **{f'holds/{c}': ('comp', ((x0, 847, x1, 939),), 128) for c, (x0, x1) in {'white': (22, 90), 'blue': (90, 162), 'green': (164, 236), 'red': (238, 311), 'gold': (311, 384), 'rainbow': (384, 467)}.items()},
  # エフェクト (シート 2: 透過)
  'effects/slash-blue': ('comp', ((4, 548, 292, 712), 150), 600),
  'effects/slash-red': ('comp', ((235, 560, 420, 706), 150), 500),
  'effects/slash-purple': ('comp', ((462, 550, 668, 709), 150), 500),
  'effects/circle-gold': ('comp', ((671, 549, 808, 714), 150), 420),
  'effects/circle-gold2': ('comp', ((811, 547, 954, 716), 150), 420),
  'effects/burst-gold': ('comp', ((955, 549, 1124, 711), 150), 420),
  'effects/burst-rainbow': ('comp', ((1124, 547, 1291, 716), 150), 420),
  # エフェクト (シート 1: 暗い背景をぬく)
  'effects/ring-blue': ('glow', (S1, (4, 400, 150, 505)), 400),
  'effects/ring-blue2': ('glow', (S1, (155, 398, 335, 505)), 400),
  'effects/ring-gold': ('glow', (S1, (330, 396, 530, 505)), 400),
  'effects/circle-star': ('glow', (S1, (535, 398, 628, 508)), 300),
  'effects/circle-purple': ('glow', (S1, (628, 398, 745, 508)), 300),
  'effects/flare-orange': ('glow', (S1, (0, 512, 140, 578)), 300),
  'effects/lightning': ('glow', (S1, (268, 505, 400, 598)), 420),
  'effects/flare-red': ('glow', (S1, (400, 508, 525, 580)), 300),
  'effects/star-gold': ('glow', (S1, (240, 590, 330, 650)), 260),
  'effects/star-blue': ('glow', (S1, (385, 585, 480, 650)), 260),
  'effects/star-purple': ('glow', (S1, (500, 585, 610, 650)), 260),
  'effects/petals': ('glow', (S1, (520, 505, 605, 580)), 260),
  # 役物・アイテム (背景をぬく)
  'gimmicks/sword': ('rb', (S1, (1083, 400, 1250, 660), 'isnet-general-use'), 520),
  'gimmicks/wing-orb': ('rb', (S1, (1255, 392, 1412, 548), 'u2net'), 420),
  'gimmicks/torii': ('glow', (S1, (1250, 528, 1408, 664), 40, 130), 420),
  'gimmicks/rune-circle': ('glow', (S1, (1415, 398, 1530, 512)), 320),
  'gimmicks/daruma': ('rb', (S1, (764, 532, 828, 625), 'isnet-general-use'), 200),
  'gimmicks/fox-mask': ('rb', (S1, (840, 528, 905, 625), 'isnet-general-use'), 200),
  'gimmicks/bell': ('rb', (S1, (915, 525, 995, 615), 'isnet-general-use'), 200),
  'gimmicks/omamori': ('rb', (S1, (996, 528, 1062, 660), 'isnet-general-use'), 220),
  # 文字 (シート 2: 透過)
  'text/ooatari': ('comp', ((8, 715, 214, 838),), 520),
  'text/rush-totsunyu': ('comp', ((221, 715, 428, 848),), 520),
  'text/shiniki-rush': ('comp', ((432, 712, 686, 866),), 600),
  'text/shiniki-kiwami': ('comp', ((700, 715, 1018, 866),), 700),
  'text/bonus': ('comp', ((1028, 723, 1246, 866),), 520),
  'text/x2': ('crop2', ((1449, 726, 1519, 772),), 120),
  'text/x3': ('crop2', ((1449, 773, 1519, 818),), 120),
  'text/x4': ('crop2', ((1449, 819, 1519, 866),), 120),
  'text/kami': ('comp', ((1322, 180, 1497, 308),), 360),
  # 文字 (シート 1: 背景をぬく)
  'text/gekiatsu': ('rb', (S1, (700, 872, 865, 1008), 'isnet-general-use'), 420),
  'text/chou-gekiatsu': ('glow', (S1, (868, 878, 1020, 958), 45, 120), 420),
  'text/kanzen-keizoku': ('glow', (S1, (874, 958, 1020, 1004), 45, 120), 360),
  'text/shiniki-kakusei': ('rb', (S1, (1028, 862, 1170, 1008), 'isnet-general-use'), 360),
  'text/shinken': ('rb', (S1, (1405, 520, 1532, 662), 'isnet-general-use'), 300),
  # リーチのカットイン (枠ごと)
  'rush/cut-amatsu': ('opaque', (S1, (4, 691, 184, 842)), 420),
  'rush/cut-mikoto': ('opaque', (S1, (192, 692, 331, 842)), 420),
  'rush/cut-kohaku': ('opaque', (S1, (338, 692, 500, 842)), 420),
  'rush/cut-yamigami': ('opaque', (S1, (510, 692, 661, 842)), 420),
  'rush/cut-silhouette': ('opaque', (S1, (668, 692, 806, 842)), 420),
  # 大当たり・RUSH の札 (枠ごと)
  'bonus/ooatari-plate': ('opaque', (S1, (818, 695, 1012, 845)), 520),
  'bonus/rush-plate': ('opaque', (S1, (1015, 695, 1180, 845)), 520),
  'bonus/kiwami-plate': ('opaque', (S1, (1185, 695, 1360, 845)), 520),
  'bonus/bonus-plate': ('opaque', (S1, (1362, 695, 1530, 845)), 520),
  # UI
  'ui/push': ('comp', ((764, 882, 912, 1020),), 260),
  'ui/lever': ('comp', ((918, 878, 975, 1005),), 140),
  'ui/arrows': ('comp', ((973, 888, 1090, 1006),), 200),
  'ui/banner': ('comp', ((1094, 867, 1412, 945),), 600),
  'ui/frame-small': ('comp', ((1425, 871, 1530, 947),), 220),
  'ui/ornament-top': ('comp', ((486, 878, 763, 921),), 560),
  'ui/ornament-bottom': ('comp', ((488, 931, 757, 1000),), 560),
  'ui/frames': ('comp', ((1294, 543, 1533, 722),), 480),
  'ui/icon-sound': ('comp', ((1097, 949, 1157, 1011),), 96),
  'ui/icon-music': ('comp', ((1160, 949, 1220, 1011),), 96),
  'ui/icon-gear': ('comp', ((1222, 949, 1283, 1011),), 96),
  'ui/icon-play': ('comp', ((1285, 949, 1346, 1011),), 96),
  'ui/icon-auto': ('comp', ((1350, 950, 1437, 1010),), 140),
  'ui/icon-skip': ('comp', ((1441, 950, 1530, 1010),), 140),
  'ui/digits-777': ('comp', ((1268, 728, 1433, 803),), 300),
  'ui/sakura': ('comp', ((10, 939, 482, 1005),), 700),
  'ui/petals': ('comp', ((1315, 313, 1536, 452),), 360),
  'ui/bars': ('comp', ((1316, 454, 1533, 542),), 360),
  'ui/moon': ('rb', (S1, (1180, 895, 1300, 995), 'isnet-general-use'), 220),
  'ui/cloud-gold': ('rb', (S1, (1350, 862, 1532, 935), 'isnet-general-use'), 300),
  'ui/counter-spins': ('opaque', (S1, (6, 878, 144, 960)), 260),
  'ui/counter-pt': ('opaque', (S1, (150, 878, 294, 960)), 260),
  'ui/counter-rate': ('opaque', (S1, (300, 878, 430, 960)), 260),
  'ui/counter-chain': ('opaque', (S1, (432, 878, 535, 960)), 220),
  'ui/sword-bar': ('glow', (S1, (8, 975, 530, 1012)), 600),
}

UPSCALE = ('backgrounds/', 'characters/amatsu', 'characters/mikoto', 'characters/kohaku', 'characters/yamigami', 'rush/', 'bonus/', 'text/')
def edge_fade(im, side=0.07, bottom=0.12, top=0.02):  # 元の枠で切れた端をなめらかに消す (キャラ)
    a = np.array(im).astype(float); h, w = a.shape[:2]
    fx = np.minimum(np.clip(np.arange(w) / (w * side), 0, 1), np.clip((w - 1 - np.arange(w)) / (w * side), 0, 1))
    fy = np.minimum(np.clip(np.arange(h) / (h * top), 0, 1), np.clip((h - 1 - np.arange(h)) / (h * bottom), 0, 1))
    a[:, :, 3] *= np.outer(fy, fx)
    return Image.fromarray(a.astype(np.uint8))

def fit(im, mx, name=''):
    w, h = im.size; s = min(1, mx / max(w, h))
    # 小さい素材は大きめに作り直し、少しくっきりさせる (画面で拡大したときにぼやけにくく)
    if s >= 1 and name.startswith(UPSCALE) and mx > max(w, h) * 1.3:
        k = mx / max(w, h)
        im = im.resize((round(w * k), round(h * k)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=2))
        return im
    if s < 1: im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    return im

only = set(sys.argv[1:])
man = {}
mp = os.path.join(ROOT, 'manifest.json')
if os.path.exists(mp): man = json.load(open(mp))
for name, (mode, args, mx) in A.items():
    if only and not any(name.startswith(o) for o in only): continue
    if mode == 'comp': im = comp(*args)
    elif mode == 'glow': im = glow(*args)
    elif mode == 'opaque': im = opaque(*args)
    elif mode == 'crop2': im = crop2(*args)
    elif mode == 'rb': im = rb(*args)
    im = fit(im, mx, name)
    if name.startswith('characters/') and '/face-' not in name: im = edge_fade(im)
    out = os.path.join(ROOT, name + '.webp'); os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, 'WEBP', quality=90 if mode == 'opaque' else 92, method=6)
    man[name] = [im.width, im.height]
    print(name, im.size)
json.dump(man, open(mp, 'w'), ensure_ascii=False, indent=0, sort_keys=True)
