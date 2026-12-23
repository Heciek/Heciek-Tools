"""Przycina warstwy, zapisuje je jako webp i spisuje ich położenie (w procentach kadru) do ui/czesci/scenki.gen.js."""
import json, os, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
ZR, UI = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'ui')
S, W = 1240, {}
for k in ['pl', 'en', 'de', 'es', 'fr', 'ja', 'zh', 'cs']:
    W[k] = {}
    for n in ['tlo', 'dol', 'a', 'b', 'c', 'poj']:
        o = Image.open(os.path.join(ZR, k, n + '.png')).convert('RGBA')
        o = o.resize((S, round(S * o.height / o.width)), Image.LANCZOS)
        x0, y0, x1, y1 = o.getchannel('A').point(lambda a: 255 if a > 5 else 0).getbbox()
        o.crop((x0, y0, x1, y1)).save(os.path.join(UI, 'obrazy', f'jez-{k}-{n}.webp'), quality=80, method=6, alpha_quality=80)
        W[k][n] = [round(v, 2) for v in (x0 / S * 100, y0 / o.height * 100, (x1 - x0) / S * 100, (y1 - y0) / o.height * 100)]
open(os.path.join(UI, 'czesci', 'scenki.js'), 'w').write('// Położenie warstw w kadrze scenek języków, w procentach: lewo, góra, szerokość, wysokość. Tworzy narzedzia/scenki/zloz.py.\nexport const SCENKI = ' + json.dumps(W, separators=(',', ':')) + ';\n')
print(sum(os.path.getsize(os.path.join(UI, 'obrazy', f)) for f in os.listdir(os.path.join(UI, 'obrazy')) if f.startswith('jez-')) // 1024, 'KB')
