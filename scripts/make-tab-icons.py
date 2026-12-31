# -*- coding: utf-8 -*-
"""生成 APP 底部 tabBar 的 4 组图标（知识库 / 实验 / 文献速递 / 我的）。

用法：python scripts/make-tab-icons.py
输出：src/static/tabbar/{kb,exp,lit,me}.png（未选中 #8a8f98）
      src/static/tabbar/{kb,exp,lit,me}-active.png（选中 #5b5bd6）
依赖：Pillow（PIL）。4 倍超采样绘制后缩小到 96x96，保证线条平滑。
"""
import os
from PIL import Image, ImageDraw

SIZE = 96          # 最终图标像素
SCALE = 4          # 超采样倍数
S = SIZE * SCALE
W = 7 * SCALE      # 主线条宽度（对应 96px 下的 7px）
THIN = 5 * SCALE   # 细节线条宽度

IDLE = (138, 143, 152, 255)   # #8a8f98
ACTIVE = (91, 91, 214, 255)   # #5b5bd6

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'static', 'tabbar')


def P(x, y):
    return (x * SCALE, y * SCALE)


def polyline(draw, pts, width, color, closed=False):
    """带圆角连接与圆形端点的折线。"""
    p = [P(x, y) for x, y in pts]
    if closed:
        p = p + [p[0]]
    draw.line(p, fill=color, width=width, joint='curve')
    r = width / 2.0
    for (x, y) in p:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=color)


def rounded_rect(draw, box, radius, width, color):
    x0, y0, x1, y1 = box
    draw.rounded_rectangle([x0 * SCALE, y0 * SCALE, x1 * SCALE, y1 * SCALE],
                           radius=radius * SCALE, outline=color, width=width,
                           fill=None)


def draw_kb(draw, color):
    """知识库：摊开的书（左右两页 + 文字线条）。"""
    rounded_rect(draw, (13, 23, 46, 75), 6, W, color)
    rounded_rect(draw, (50, 23, 83, 75), 6, W, color)
    for y in (39, 51):
        polyline(draw, [(23, y), (37, y)], THIN, color)
        polyline(draw, [(59, y), (73, y)], THIN, color)
    polyline(draw, [(23, 63), (31, 63)], THIN, color)
    polyline(draw, [(59, 63), (67, 63)], THIN, color)


def draw_exp(draw, color):
    """实验：锥形瓶（瓶口 + 瓶身 + 液面 + 气泡）。"""
    body = [(41, 17), (41, 36), (21, 70), (21, 75), (75, 75), (75, 70), (55, 36), (55, 17)]
    polyline(draw, body, W, color)
    polyline(draw, [(33, 14), (63, 14)], W, color)
    polyline(draw, [(28, 57), (68, 57)], THIN + SCALE, color)
    r = 4 * SCALE
    cx, cy = P(43, 67)
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)


def draw_lit(draw, color):
    """文献速递：纸飞机（外轮廓 + 中折线）。"""
    pts = [(10, 46), (86, 16), (60, 84), (48, 56)]
    polyline(draw, pts, W, color, closed=True)
    polyline(draw, [(48, 56), (86, 16)], W, color)


def draw_me(draw, color):
    """我的：人像（头 + 肩）。"""
    draw.ellipse([33 * SCALE, 13 * SCALE, 63 * SCALE, 43 * SCALE], outline=color, width=W)
    box = [16 * SCALE, 50 * SCALE, 80 * SCALE, 118 * SCALE]
    draw.arc(box, start=180, end=360, fill=color, width=W)
    r = W / 2.0
    for (x, y) in (P(16, 84), P(80, 84)):
        draw.ellipse([x - r, y - r, x + r, y + r], fill=color)


ICONS = {
    'kb': draw_kb,
    'exp': draw_exp,
    'lit': draw_lit,
    'me': draw_me,
}


def render(draw_fn, color):
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw_fn(draw, color)
    return img.resize((SIZE, SIZE), Image.LANCZOS)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for name, fn in ICONS.items():
        render(fn, IDLE).save(os.path.join(OUT_DIR, name + '.png'), optimize=True)
        render(fn, ACTIVE).save(os.path.join(OUT_DIR, name + '-active.png'), optimize=True)
        print('wrote', name + '.png', name + '-active.png')


if __name__ == '__main__':
    main()
