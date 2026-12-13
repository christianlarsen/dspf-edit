# Leaves in each screenshot only what the manual needs, and copies it to manual/public/screenshots:
#   python3 crop.py preview   - trims the empty background around the preview (with a margin)
#   python3 crop.py ui        - keeps the part of the window given by the scene's "crop":
#                               [left, top, right, bottom] as fractions of the window (0 to 1)
# Needs Pillow (pip3 install pillow).
import json
import os
import sys

from PIL import Image, ImageChops

here = os.path.dirname(os.path.abspath(__file__))
# OUT=some/folder puts them there instead, e.g. to compare them before replacing the manual's
manual = os.environ.get('OUT') or os.path.join(here, '..', '..', 'manual', 'public', 'screenshots')
os.makedirs(manual, exist_ok=True)
mode = sys.argv[1] if len(sys.argv) > 1 else ''
if mode not in ('preview', 'ui'):
    sys.exit('Usage: python3 crop.py preview|ui')

only = os.environ.get('SCENES', '').split(',') if os.environ.get('SCENES') else None
scenes = json.load(open(os.path.join(here, mode, 'scenes.json')))
for scene in scenes:
    name = scene['name']
    if only and name not in only:
        continue
    src = os.path.join(here, '.work', mode, 'png', name + '.png')
    if not os.path.exists(src):
        print('missing', name)
        continue
    image = Image.open(src).convert('RGB')
    if mode == 'preview':
        # The bottom-right corner is background: everything different from it is content
        background = Image.new('RGB', image.size, image.getpixel((image.width - 1, image.height - 1)))
        box = ImageChops.difference(image, background).getbbox()
        if box:
            pad = 16
            image = image.crop((max(box[0] - pad, 0), max(box[1] - pad, 0),
                                min(box[2] + pad, image.width), min(box[3] + pad, image.height)))
    elif 'crop' in scene:
        left, top, right, bottom = scene['crop']
        image = image.crop((round(left * image.width), round(top * image.height),
                            round(right * image.width), round(bottom * image.height)))
    image.save(os.path.join(manual, name + '.png'))
    print(name, image.size)
