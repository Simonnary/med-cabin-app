"""生成安卓启动图标（432x432 PNG）：靛紫渐变圆角方块 + 白色医疗十字。

用法：python android/tools/make_icon.py
输出：android/res/mipmap-xxxhdpi/ic_launcher.png
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SIZE = 432
RADIUS = 96
OUT = Path(__file__).resolve().parent.parent / "res" / "mipmap-xxxhdpi" / "ic_launcher.png"

TOP = (79, 110, 247)      # #4f6ef7 靛蓝
BOTTOM = (123, 92, 240)   # #7b5cf0 紫


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def main():
    # 垂直渐变
    grad = Image.new("RGB", (1, SIZE))
    for y in range(SIZE):
        t = y / (SIZE - 1)
        r = round(TOP[0] + (BOTTOM[0] - TOP[0]) * t)
        g = round(TOP[1] + (BOTTOM[1] - TOP[1]) * t)
        b = round(TOP[2] + (BOTTOM[2] - TOP[2]) * t)
        grad.putpixel((0, y), (r, g, b))
    grad = grad.resize((SIZE, SIZE))

    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    img.paste(grad, (0, 0), rounded_mask(SIZE, RADIUS))

    draw = ImageDraw.Draw(img)
    # 顶部高光
    hl = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(hl).ellipse((-120, -220, SIZE + 120, 140), fill=(255, 255, 255, 26))
    hl = hl.filter(ImageFilter.GaussianBlur(30))
    img.alpha_composite(Image.composite(hl, Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0)), rounded_mask(SIZE, RADIUS)))

    # 医疗十字（白色，圆角）
    c = SIZE // 2
    arm_len, arm_w, r = 232, 64, 16
    draw.rounded_rectangle((c - arm_len // 2, c - arm_w // 2, c + arm_len // 2, c + arm_w // 2), radius=r, fill=(255, 255, 255, 255))
    draw.rounded_rectangle((c - arm_w // 2, c - arm_len // 2, c + arm_w // 2, c + arm_len // 2), radius=r, fill=(255, 255, 255, 255))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT)
    print("saved", OUT, img.size)


if __name__ == "__main__":
    main()
