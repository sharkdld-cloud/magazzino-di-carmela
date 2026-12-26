from PIL import Image, ImageDraw, ImageFont
import os
base = os.path.join(os.path.dirname(__file__), 'icons')
os.makedirs(base, exist_ok=True)
def font(size):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
        if os.path.exists(p): return ImageFont.truetype(p, size)
    return ImageFont.load_default()
def make(size, name, maskable=False):
    im = Image.new('RGB', (size, size), (255,248,244)); d = ImageDraw.Draw(im)
    pad = size * (0.16 if maskable else 0.06)
    d.rounded_rectangle([pad,pad,size-pad,size-pad], radius=size*0.24, fill=(189,73,110))
    cx=size/2; bw=size*0.30; bh=size*0.46; top=size*0.34
    d.rounded_rectangle([cx-bw/2,top,cx+bw/2,top+bh], radius=size*0.07, fill=(255,248,244))
    d.rounded_rectangle([cx-size*0.07,size*0.22,cx+size*0.07,top+size*0.03], radius=size*0.03, fill=(79,130,101))
    d.ellipse([cx-size*0.085,top+bh*0.28,cx+size*0.085,top+bh*0.28+size*0.17], fill=(197,138,45))
    f=font(int(size*0.16)); box=d.textbbox((0,0),'C',font=f)
    d.text((cx-(box[2]-box[0])/2,size*0.79-(box[3]-box[1])/2),'C',font=f,fill=(255,255,255))
    im.save(os.path.join(base,name), optimize=True)
make(192,'icon-192.png'); make(512,'icon-512.png'); make(512,'icon-maskable-512.png',True)
