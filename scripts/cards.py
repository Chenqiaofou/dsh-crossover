"""Draws the animated pictures of the README: python3 scripts/cards.py

One picture per feature, in light and dark, in English and Chinese. The buttons look like the real ones.
Without animation (reduced motion) every picture shows its result.
"""
import math
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'docs'
FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC','Segoe UI','Microsoft YaHei','Noto Sans CJK SC',sans-serif"
LIGHT = dict(bg='#F2F3F6', panel='#FFFFFF', line='#E3E5EA', ink='#1D1D1F', sub='#6E6E73', faint='#DADCE2', hover='#F0F1F4', blue='#3F6FF6', soft='#E9EFFF',
             green='#1A9C5B', red='#E5484D', on='#1D1D1F', knob='#FFFFFF', shadow='.13', side='#FAFBFC', chosen='#FFFFFF')
DARK = dict(bg='#17181B', panel='#24262A', line='#36393F', ink='#F5F5F7', sub='#A1A1A6', faint='#41454C', hover='#31343A', blue='#6C94FF', soft='#2A3556',
            green='#3CCB83', red='#FF6B6B', on='#F5F5F7', knob='#24262A', shadow='.5', side='#1E2023', chosen='#545962')
ICONS = {
    'back': ('M2.8 6.2h6.4a3.9 3.9 0 1 1 0 7.8H6.4', 'M5.6 3.2 2.6 6.2l3 3'),
    'again': ('M13.2 6.2H6.8a3.9 3.9 0 1 0 0 7.8h2.8', 'M10.4 3.2l3 3-3 3'),
    'bell': ('M8 1.9a4.1 4.1 0 0 0-4.1 4.1c0 3.7-1.5 4.9-1.5 4.9h11.2s-1.5-1.2-1.5-4.9A4.1 4.1 0 0 0 8 1.9z', 'M6.7 13.4a1.5 1.5 0 0 0 2.6 0'),
    'reply': ('M2.3 4.2a1.7 1.7 0 0 1 1.7-1.7h8a1.7 1.7 0 0 1 1.7 1.7v5.2a1.7 1.7 0 0 1-1.7 1.7H7.2l-3 2.6v-2.6H4a1.7 1.7 0 0 1-1.7-1.7z', 'M5.2 5.6h5.6M5.2 8.1h3.4'),
    'copy': ('M5.2 5.2V3.6a1.2 1.2 0 0 1 1.2-1.2h6a1.2 1.2 0 0 1 1.2 1.2v6a1.2 1.2 0 0 1-1.2 1.2h-1.6', 'M3.6 5.2h6a1.2 1.2 0 0 1 1.2 1.2v6a1.2 1.2 0 0 1-1.2 1.2h-6a1.2 1.2 0 0 1-1.2-1.2v-6a1.2 1.2 0 0 1 1.2-1.2z'),
    'up': ('M5 14V7.2l2.6-5c1 0 1.8.7 1.8 1.700V6.200h3.300a1.200 1.200 0 0 1 1.200 1.400l-.8 5.200A1.400 1.400 0 0 1 11.700 14z', 'M5 7.200H2.600V14H5'),
    'check': ('M3 8.600l3.400 3.400L13 4.800',),
    'send': ('M8 13V3.400', 'M4 7.200l4-4 4 4'),
    'file': ('M9.300 1.900H4.600a1.300 1.300 0 0 0-1.300 1.300v9.600a1.300 1.300 0 0 0 1.300 1.300h6.800a1.300 1.300 0 0 0 1.300-1.300V5.300z', 'M9.200 2v3.400h3.400'),
}


class Card:
    """Collects shapes and keyframes. Times are in seconds."""

    def __init__(self, c, lang, seconds, w=880, h=340):
        self.c, self.lang, self.T, self.w, self.h = c, lang, seconds, w, h
        self.body, self.css, self.n = '', '', 0

    def t(self, en, zh): return zh if self.lang == 'zh' else en

    def key(self, frames, base='', ease='cubic-bezier(.4,0,.2,1)'):
        """frames: [(second, css)]. Returns a class. `base` is what stays when nothing moves."""
        self.n += 1
        name = f'a{self.n}'
        frames = sorted(frames, key=lambda f: f[0])
        if frames[0][0] > 0: frames = [(0, frames[0][1])] + frames
        if frames[-1][0] < self.T: frames = frames + [(self.T, frames[-1][1])]
        steps = ''.join(f'{t / self.T * 100:.2f}%{{{css}}}' for t, css in frames)
        self.css += f'.{name}{{{base};animation:{name} {self.T}s infinite {ease}}}@keyframes {name}{{{steps}}}'
        return name

    def show(self, *spans, base=0, fade=.18):
        """Visible during the given (from, to) spans only."""
        frames = [(0, 'opacity:0')]
        for a, b in spans:
            if a <= 0: frames = [(0, 'opacity:1')]
            else: frames += [(max(0, a - fade), 'opacity:0'), (a, 'opacity:1')]
            frames += [(b, 'opacity:1'), (b + fade, 'opacity:0')] if b < self.T else [(self.T, 'opacity:1')]
        return self.key(frames, f'opacity:{base}', 'linear')

    def rect(self, x, y, w, h, r, fill, extra=''): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'
    def text(self, x, y, s, size=17, fill=None, weight=400, extra=''):
        return f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{fill or self.c["ink"]}" {extra}>{s}</text>'
    def icon(self, name, x, y, size=20, color=None, fill='none', extra=''):
        d = ''.join(f'<path d="{p}"/>' for p in ICONS[name])
        return f'<g transform="translate({x} {y}) scale({size / 16})" fill="{fill}" stroke="{color or self.c["sub"]}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" {extra}>{d}</g>'
    def box(self, x, y, w, h, r=16, fill=None): return self.rect(x, y, w, h, r, fill or self.c['panel'], f'stroke="{self.c["line"]}" filter="url(#lift)"')
    def group(self, cls, s, extra=''): return f'<g class="{cls}" {extra}>{s}</g>'

    def button(self, x, y, w, h, name, s, solid=True, size=16):
        c = self.c
        ink = c['panel'] if solid else c['ink']
        return self.rect(x, y, w, h, 9, c['ink'] if solid else c['hover']) + self.icon(name, x + 11, y + h / 2 - size * .55, size * 1.1, ink) + self.text(x + 11 + size * 1.55, y + h / 2 + size * .35, s, size, ink, 600)

    def title(self, lines, sub):
        y = self.h / 2 - (len(lines) * 40 + len(sub) * 27) / 2 + 30
        for i, s in enumerate(lines): self.body += self.text(48, y + i * 40, s, 33, weight=700, extra='letter-spacing="-.5"')
        for i, s in enumerate(sub): self.body += self.text(48, y + len(lines) * 40 + i * 27 - 4, s, 18, self.c['sub'])

    def cursor(self, stops, rest):
        """stops: [(arrive, leave, x, y, [clicks])]"""
        frames, press, rings = [], [(0, 'transform:scale(1)')], ''
        for arrive, leave, x, y, clicks in stops:
            frames += [(arrive, f'transform:translate({x}px,{y}px)'), (leave, f'transform:translate({x}px,{y}px)')]
            for k in clicks:
                press += [(k - .1, 'transform:scale(1)'), (k, 'transform:scale(.82)'), (k + .14, 'transform:scale(1)')]
                ring = self.key([(0, 'transform:scale(.2);opacity:0'), (k - .02, 'transform:scale(.2);opacity:0'), (k, 'transform:scale(.3);opacity:.55'), (k + .5, 'transform:scale(1.25);opacity:0')], 'opacity:0', 'ease-out')
                rings += f'<g transform="translate({x} {y})"><circle class="{ring}" r="22" fill="{self.c["blue"]}"/></g>'
        move = self.key(frames, f'transform:translate({rest[0]}px,{rest[1]}px)')
        tap = self.key(press, '')
        arrow = '<path d="M0 0V21.500L5.300 16.700L8.700 24.600L12.400 23L9 15.300H16.200Z" fill="#111" stroke="#fff" stroke-width="1.700" stroke-linejoin="round" filter="url(#lift)"/>'
        self.body += rings + self.group(move, self.group(tap, arrow))

    def svg(self, label):
        c = self.c
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" height="{self.h}" role="img" aria-label="{label}" lang="{self.lang}">'
                f'<style>text{{font-family:{FONT}}}{self.css}@media (prefers-reduced-motion:reduce){{*{{animation:none!important}}}}</style>'
                f'<defs><clipPath id="card"><rect width="{self.w}" height="{self.h}" rx="22"/></clipPath>'
                f'<filter id="lift" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#000" flood-opacity="{c["shadow"]}"/></filter></defs>'
                f'<g clip-path="url(#card)"><rect width="{self.w}" height="{self.h}" fill="{c["bg"]}"/>{self.body}</g></svg>')


# ---------- one click takes back what an answer did ----------
def undo(c, lang):
    k = Card(c, lang, 9)
    k.title([k.t('One click', '点一下'), k.t('undoes it', '就撤销')], [k.t('Right next to the files', '就在改过的文件旁边，'), k.t('an answer has changed.', '一眼就看到。')])
    broke, fixed = 1.5, 4.35

    def part(shape, mess, delay=0):
        calm = 'transform:translate(0,0) rotate(0) scale(1)'
        cls = k.key([(0, calm), (broke + delay, calm), (broke + .35 + delay, f'transform:{mess}'), (fixed + delay, f'transform:{mess}'), (fixed + .3 + delay, 'transform:translate(0,0) rotate(0) scale(1.05)'), (fixed + .5 + delay, calm)], 'transform-box:fill-box;transform-origin:center')
        return k.group(cls, shape)

    b = k.box(0, 0, 452, 196) + f'<path d="M0 34V16A16 16 0 0 1 16 0H436A16 16 0 0 1 452 16V34Z" fill="{c["hover"]}"/>' + ''.join(f'<circle cx="{20 + i * 17}" cy="17" r="5" fill="{c["faint"]}"/>' for i in range(3))
    photo = (f'<clipPath id="ph"><rect x="24" y="84" width="176" height="92" rx="10"/></clipPath><g clip-path="url(#ph)"><rect x="24" y="84" width="176" height="92" fill="#8EC5FF"/><circle cx="164" cy="108" r="12" fill="#FFE08A"/>'
             '<path d="M14 180L74 114L112 152L138 128L212 184Z" fill="#4C8D6B"/><path d="M14 184L52 146L92 184Z" fill="#6DB08B"/></g>')
    b += part(k.rect(24, 50, 168, 18, 9, c['ink'], 'opacity=".82"'), 'translate(38px,54px) rotate(-14deg) scale(1.35)')
    b += part(photo, 'translate(190px,-22px) rotate(13deg) scale(.8)', .04)
    b += part(''.join(k.rect(224, 88 + i * 20, w, 10, 5, c['faint']) for i, w in enumerate((200, 176, 192))), 'translate(-150px,44px) rotate(7deg) scale(1.1)', .08)
    b += part(k.rect(224, 148, 104, 28, 14, c['blue']), 'translate(-54px,-46px) rotate(-22deg) scale(1.7)', .02)
    k.body += f'<g transform="translate(380 34)">{b}</g>'
    w1, w2 = k.t(92, 84), k.t(118, 84)
    face = k.rect(392, 257, 40, 40, 10, c['soft']) + k.icon('file', 402, 267, 20, c['blue']) + k.text(446, 274, k.t('Edited 3 files', '已编辑 3 个文件'), 17, weight=600)
    face += k.text(446, 293, f'<tspan fill="{c["green"]}">+42</tspan><tspan dx="7" fill="{c["red"]}">−27</tspan>', 14, weight=600)
    pale = k.key([(0, 'opacity:1'), (fixed + .1, 'opacity:1'), (fixed + .3, 'opacity:.4'), (8.6, 'opacity:.4'), (9, 'opacity:1')], '', 'linear')
    row = k.box(380, 246, 452, 62, 14) + k.group(pale, face)
    row += k.group(k.show((1.95, fixed), base=1), k.button(820 - w1, 258, w1, 38, 'back', k.t('Undo', '撤销'), size=17))
    row += k.group(k.show((fixed + .15, 8.5)), k.text(808 - w2, 283, k.t('Undone', '已撤销'), 15, c['sub'], extra='text-anchor="end"') + k.button(820 - w2, 258, w2, 38, 'again', k.t('Put back', '恢复'), False, 17))
    k.body += k.group(k.show((1.95, 8.6), base=1), row)
    x = 820 - w1 / 2
    k.cursor([(0, 2.3, 700, 326, []), (3.5, 5.4, x + 10, 290, [4.2]), (6.6, 9, 700, 326, [])], (x + 10, 290))
    return k.svg(k.t('An answer changed 3 files and broke the page. One click on Undo next to the file list puts it back.', '一次回答改了 3 个文件，页面乱了。点文件旁边的撤销，页面恢复原样。'))


# ---------- compact at the length you choose ----------
def compact(c, lang):
    k = Card(c, lang, 12)
    k.title([k.t('Your limit,', '到多长压缩'), k.t('your slider', '你自己拖')], [k.t('Long chats get shortened', '聊到你定的长度，'), k.t('at the length you pick.', '就自动压缩。')])
    full, done = 7.7, 8.5
    # the conversation
    lines, y = '', 0
    for i in range(9):
        w, right = (112, 150, 92, 158, 126, 104, 150, 96, 140)[i], i % 3 == 0
        shape = k.rect(182 - w if right else 14, 14 + i * 25, w, 15, 7.5, c['soft'] if right else c['faint'])
        lines += shape if i < 4 else k.group(k.show((4.6 + (i - 4) * .55, 12), base=1), shape)
    squeeze = k.key([(0, 'transform:scaleY(1);opacity:1'), (full + .1, 'transform:scaleY(1);opacity:1'), (done, 'transform:scaleY(.12);opacity:0'), (11.6, 'transform:scaleY(.12);opacity:0'), (11.61, 'transform:scaleY(1);opacity:0'), (12, 'transform:scaleY(1);opacity:1')], 'transform-origin:98px 14px;opacity:0')
    short = k.rect(14, 14, 168, 50, 10, c['soft']) + k.icon('check', 24, 29, 20, c['blue']) + k.rect(52, 28, 112, 8, 4, c['blue'], 'opacity=".45"') + k.rect(52, 43, 80, 8, 4, c['blue'], 'opacity=".45"')
    k.body += f'<g transform="translate(372 36)">{k.box(0, 0, 196, 252)}{k.group(squeeze, lines)}{k.group(k.show((done - .1, 11.6), base=1), short)}</g>'
    # the meter
    def meter(text, span, base=0): return k.group(k.show(span, base=base, fade=.05), k.text(664, 306, text, 17, c['sub'], extra='style="font-variant-numeric:tabular-nums"'))
    bar = k.key([(0, 'transform:scaleX(.09)'), (3.0, 'transform:scaleX(.09)'), (4.1, 'transform:scaleX(.45)'), (4.6, 'transform:scaleX(.45)'), (full, 'transform:scaleX(1)'), (full + .2, 'transform:scaleX(1)'), (done, 'transform:scaleX(.12)'), (11.6, 'transform:scaleX(.12)'), (12, 'transform:scaleX(.09)')], 'transform-origin:612px 300px;transform:scaleX(.12)', 'linear')
    k.body += k.group(k.show((.9, 4.6)), k.rect(600, 284, 176, 34, 9, c['hover'])) + k.rect(612, 297, 42, 6, 3, c['faint']) + k.group(bar, k.rect(612, 297, 42, 6, 3, c['blue']))
    k.body += meter('90K / 1M', (0, 3.1)) + meter('90K / 500K', (3.15, 3.5)) + meter('90K / 200K', (3.55, 5.2)) + meter('130K / 200K', (5.25, 6.3)) + meter('170K / 200K', (6.35, full - .1)) + meter('200K / 200K', (full - .05, done - .2)) + meter('24K / 200K', (done - .15, 11.7), 1)
    # the panel
    p = k.box(596, 60, 244, 208) + k.text(616, 95, k.t('Auto-compact', '自动压缩'), 18, weight=600) + k.rect(780, 78, 42, 24, 12, c['on']) + f'<circle cx="810" cy="90" r="9.500" fill="{c["knob"]}"/>'
    unit = k.text(735, 160, 'K', 20, c['sub'])
    def value(s, span, base=0): return k.group(k.show(span, base=base, fade=.04), k.text(724, 160, s, 42, weight=700, extra='text-anchor="end" letter-spacing="-1"'))
    p += unit + value('1000', (0, 2.95)) + value('640', (3.0, 3.25)) + value('400', (3.3, 3.55)) + value('200', (3.6, 12), 1)
    drag = k.key([(0, 'transform:translateX(178px)'), (2.7, 'transform:translateX(178px)'), (3.7, 'transform:translateX(62px)'), (12, 'transform:translateX(62px)')], 'transform:translateX(62px)')
    p += k.rect(618, 194, 200, 5, 2.5, c['faint']) + k.group(drag, f'<circle cx="630" cy="196.500" r="12" fill="#fff" stroke="{c["line"]}" filter="url(#lift)"/>')
    p += k.rect(712, 222, 110, 32, 9, c['hover']) + k.text(767, 244, k.t('Compact now', '现在压缩'), 15, weight=500, extra='text-anchor="middle"')
    pop = k.key([(0, 'transform:translateY(8px);opacity:0'), (1.3, 'transform:translateY(8px);opacity:0'), (1.5, 'transform:translateY(0);opacity:1'), (11.5, 'transform:translateY(0);opacity:1'), (11.8, 'transform:translateY(8px);opacity:0')], 'opacity:1')
    k.body += k.group(pop, p)
    k.cursor([(0, .3, 830, 322, []), (1.0, 1.6, 700, 302, [1.25]), (2.4, 2.7, 808, 198, [2.6]), (3.7, 4.1, 692, 198, []), (5, 12, 858, 300, [])], (692, 198))
    return k.svg(k.t('A click on the context meter opens a slider. It is dragged from 1M to 200K tokens. When the conversation reaches 200K it is shortened to a summary.', '点上下文用量，弹出滑块，从 1M 拖到 200K。对话聊到 200K 时自动压缩成一段摘要。'))


# ---------- tell me when it is done ----------
def away(c, lang):
    k = Card(c, lang, 10)
    k.title([k.t('Go get', '去喝杯咖啡'), k.t('a coffee', '做完叫你')], [k.t('It tells you when it is done', '跑久了才出现，'), k.t('or needs an answer.', '点一下就行。')])
    dim = k.key([(0, 'opacity:1'), (4.2, 'opacity:1'), (4.8, 'opacity:.35'), (9.5, 'opacity:.35'), (10, 'opacity:1')], 'opacity:.35')
    w = k.box(0, 0, 452, 244) + f'<path d="M0 50V16A16 16 0 0 1 16 0H436A16 16 0 0 1 452 16V50Z" fill="{c["hover"]}"/>' + k.rect(20, 19, 104, 12, 6, c['faint'])
    bx = 252 if lang == 'en' else 316
    bw = 184 if lang == 'en' else 120
    w += k.group(k.show((1.2, 10), base=1), k.group(k.show((1.6, 4), base=1), k.rect(bx, 8, bw, 34, 17, c['panel']))
                 + k.group(k.show((1.2, 2.95)), k.icon('bell', bx + 13, 15) + k.text(bx + 41, 31, k.t('Tell me when done', '做完叫我'), 16, c['sub']))
                 + k.group(k.show((3, 10), base=1), k.icon('bell', bx + 13, 15, color=c['blue'], fill=c['soft']) + k.text(bx + 41, 31, k.t('Will tell you', '会叫你'), 16, c['blue'], 600)))
    w += k.rect(262, 70, 166, 32, 16, c['soft']) + k.rect(280, 82, 130, 8, 4, c['blue'], 'opacity=".4"')
    w += ''.join(k.rect(24, 124 + i * 22, x, 10, 5, c['faint']) for i, x in enumerate((236, 268, 190)))
    spin = '@keyframes spin{to{transform:rotate(360deg)}}.spin{animation:spin 1s infinite linear;transform-origin:34px 212px}'
    k.css += spin
    w += f'<g class="spin"><circle cx="34" cy="212" r="9" fill="none" stroke="{c["blue"]}" stroke-width="2.600" stroke-dasharray="38 20" stroke-linecap="round"/></g>' + k.text(54, 218, k.t('Working…', '正在干活…'), 17, c['blue'])
    k.body += f'<g transform="translate(380 48)">{k.group(dim, w)}</g>'
    # coffee
    steam = ''.join(f'<path class="{k.key([(0, "transform:translateY(6px);opacity:0"), (4.8, "transform:translateY(6px);opacity:0"), (5.6 + i * .3, "transform:translateY(0);opacity:.8"), (6.8 + i * .3, "transform:translateY(-7px);opacity:.15"), (7.8 + i * .3, "transform:translateY(0);opacity:.8"), (9.3, "transform:translateY(-7px);opacity:0")], "opacity:.6")}" d="M{x} 206q-7 -9 0 -18t0 -18" fill="none" stroke="{c["sub"]}" stroke-width="3.500" stroke-linecap="round"/>' for i, x in enumerate((474, 494, 514)))
    cup = steam + f'<path d="M448 220H540V252A28 28 0 0 1 512 280H476A28 28 0 0 1 448 252Z" fill="#fff" stroke="#D9DCE3"/><path d="M540 230h8a13 13 0 0 1 0 26h-10" fill="none" stroke="#fff" stroke-width="7"/><ellipse cx="494" cy="222" rx="45" ry="6.500" fill="#7A4E2D"/><ellipse cx="494" cy="287" rx="66" ry="6" fill="#fff" stroke="#D9DCE3"/>'
    rise = k.key([(0, 'transform:translateY(40px);opacity:0'), (4.3, 'transform:translateY(40px);opacity:0'), (4.9, 'transform:translateY(0);opacity:1'), (9.4, 'transform:translateY(0);opacity:1'), (9.8, 'transform:translateY(20px);opacity:0')], 'opacity:1')
    k.body += k.group(rise, cup)
    # the notification
    note = k.box(560, 22, 298, 80, 18) + k.rect(576, 40, 44, 44, 11, c['blue']) + k.icon('check', 586, 50, 24, '#fff') + k.text(634, 58, k.t('Done', '做完了'), 18, weight=600) + k.text(634, 82, k.t('Make me a home page', '帮我做一个主页'), 16, c['sub'])
    slide = k.key([(0, 'transform:translateX(330px)'), (6.4, 'transform:translateX(330px)'), (6.9, 'transform:translateX(-8px)'), (7.05, 'transform:translateX(0)'), (9.3, 'transform:translateX(0)'), (9.7, 'transform:translateX(330px)')], 'transform:translateX(0)')
    k.body += k.group(slide, note)
    x = 380 + bx + bw / 2
    k.cursor([(0, 1.4, 700, 300, []), (2.4, 3.3, x, 76, [2.9]), (4.4, 10, 870, 336, [])], (870, 336))
    return k.svg(k.t('While the agent works, a click on “Tell me when done”. You leave for a coffee, and a notification says it is done.', '它还在干活时，点一下「做完叫我」。你去喝咖啡，做完了会弹出通知。'))


# ---------- reply language and length ----------
def reply(c, lang):
    k = Card(c, lang, 11, h=360)
    k.title([k.t('Shorter? Another', '说中文、'), k.t('language? Click.', '说短点')], [k.t('Set it once, for every', '点一次，'), k.t('answer from now on.', '以后都这样回答。')])
    lang_at, short_at = 4.1, 6.2
    long_a = ['Start with a pot that is big enough, and', 'fill it with water. Put it on the stove and', 'wait for it to boil. Then lower the eggs in', 'gently and cook them for about 8 minutes.']
    long_b = ['先找一口够大的锅，加水没过鸡蛋。', '放到炉子上，开大火把水烧开。', '水开以后，把鸡蛋轻轻放进去，', '再煮大约 8 分钟就好了。']
    first, second = (long_b, long_a) if lang == 'en' else (long_a, long_b)
    para = lambda rows: ''.join(k.text(400, 55 + i * 24, s, 16.5) for i, s in enumerate(rows))
    k.body += k.box(380, 26, 452, 116)
    k.body += k.group(k.show((0, lang_at)), para(first)) + k.group(k.show((lang_at + .2, short_at)), para(second))
    k.body += k.group(k.show((short_at + .2, 10.6), base=1), k.text(400, 92, k.t('Boil the eggs for 8 minutes.', '水开后煮 8 分钟。'), 22, weight=600))
    # input box and button
    k.body += k.box(380, 296, 452, 46, 23) + f'<circle cx="806" cy="319" r="15" fill="{c["blue"]}"/>' + k.icon('send', 798, 311, 16, '#fff')
    k.body += k.group(k.show((1.2, 10.4), base=1), k.rect(396, 303, 40, 32, 9, c['hover'])) + k.icon('reply', 406, 309, 20) + k.rect(456, 314, 130, 9, 4.5, c['faint'])
    # the panel
    def seg(y, names, at, target, start):
        w = 312 / 3
        s = k.rect(400, y, 312, 38, 10, c['hover'])
        s += k.group(k.key([(0, f'transform:translateX({start * w}px)'), (at, f'transform:translateX({start * w}px)'), (at + .22, f'transform:translateX({target * w}px)'), (11, f'transform:translateX({target * w}px)')], f'transform:translateX({target * w}px)'), k.rect(403, y + 3, w - 6, 32, 8, c['chosen'], 'filter="url(#lift)"'))
        return s + ''.join(k.text(400 + w * (i + .5), y + 25, n, 16, weight=500, extra='text-anchor="middle"') for i, n in enumerate(names))
    langs = ['Auto', '中文', 'English'] if lang == 'en' else ['自动', '中文', 'English']
    pick = 2 if lang == 'en' else 1
    p = k.box(384, 156, 344, 126) + seg(172, langs, lang_at, pick, 0) + seg(228, k.t(['Short', 'Normal', 'Detailed'], ['简短', '正常', '详细']), short_at, 0, 1)
    pop = k.key([(0, 'transform:translateY(8px);opacity:0'), (1.7, 'transform:translateY(8px);opacity:0'), (1.9, 'transform:translateY(0);opacity:1'), (10.3, 'transform:translateY(0);opacity:1'), (10.6, 'transform:translateY(8px);opacity:0')], 'opacity:1')
    k.body += k.group(pop, p)
    at = lambda i: 400 + 104 * (i + .5) + 14
    k.cursor([(0, .5, 780, 250, []), (1.3, 2.4, 418, 322, [1.6]), (3.4, 4.5, at(pick), 194, [4]), (5.4, 7, at(0), 250, [6.1]), (8, 11, 790, 250, [])], (at(0), 250))
    return k.svg(k.t('A button in the message box opens two switches. English makes the answer English, Short turns four lines into one.', '输入框里的按钮弹出两个开关。点中文，回答变中文；点简短，四行变一行。'))


# ---------- commands of other tools ----------
def commands(c, lang):
    k = Card(c, lang, 9)
    k.title([k.t('Bring your', '别的工具的'), k.t('commands', '命令照用')], [k.t('Seven other tools. Your', '七种工具都认得，'), k.t('files stay where they are.', '文件不用搬。')])
    rows = [('ship', 'Claude Code', '#D97757'), ('review', 'Cursor', '#8A8F98'), ('deploy', 'Gemini CLI', '#4C8BF5')]
    k.body += k.box(560, 34, 284, 196) + k.box(560, 248, 284, 54, 27) + f'<circle cx="816" cy="275" r="16" fill="{c["blue"]}"/>' + k.icon('send', 807, 266, 18, '#fff')
    k.body += k.group(k.show((4.7, 5.9)), k.rect(570, 46, 264, 54, 12, c['hover']))
    for i, (name, tool, color) in enumerate(rows):
        y, at = 46 + i * 58, 1.0 + i * .55
        fly = k.key([(0, 'transform:translate(0,0);opacity:1'), (at, 'transform:translate(0,0);opacity:1'), (at + .45, 'transform:translate(150px,0);opacity:1'), (at + .6, 'transform:translate(196px,0);opacity:0'), (8.5, 'transform:translate(196px,0);opacity:0'), (8.51, 'transform:translate(0,0);opacity:0'), (9, 'transform:translate(0,0);opacity:0')], 'opacity:0')
        file = k.box(364, y, 168, 48, 12) + k.icon('file', 376, y + 13, 22, color) + k.text(406, y + 30, f'{name}.{"toml" if tool.startswith("Gemini") else "md"}', 17)
        k.body += file + k.group(fly, file)  # the files stay where they are
        k.body += k.group(k.show((at + .55, 8.5), base=1), k.text(584, y + 33, f'/{name}', 19, weight=600) + k.text(826, y + 32, tool, 15, c['sub'], extra='text-anchor="end"'))
    k.body += k.group(k.show((3.2, 5.3)), k.text(584, 282, '/', 20)) + k.group(k.show((5.4, 6.8)), k.text(584, 282, '/ship', 20, c['blue'], 600))
    sent = k.key([(0, 'transform:translateY(30px);opacity:0'), (6.8, 'transform:translateY(30px);opacity:0'), (7.1, 'transform:translateY(0);opacity:1'), (8.5, 'transform:translateY(0);opacity:1'), (8.7, 'transform:translateY(0);opacity:0')], 'opacity:0')
    k.body += k.group(sent, k.rect(560, 248, 284, 54, 27, c['soft']) + k.icon('check', 580, 264, 22, c['blue']) + k.text(612, 282, k.t('/ship is running', '/ship 开始干活'), 18, c['blue'], 600))
    k.cursor([(0, 3.4, 700, 322, []), (4.7, 5.6, 660, 76, [5.3]), (6.4, 6.9, 816, 278, [6.7]), (7.8, 9, 700, 322, [])], (660, 76))
    return k.svg(k.t('Command files from Claude Code, Cursor and Gemini CLI slide into the slash menu. A click runs one.', 'Claude Code、Cursor、Gemini CLI 的命令文件进到斜杠菜单里，点一下就能用。'))


# ---------- writing ----------
def writing(c, lang):
    k = Card(c, lang, 10)
    k.title([k.t('Write better', '写东西'), k.t('in one click', '也能帮你')], [k.t('Polish, translate, summarize,', '润色、翻译、总结、'), k.t('explain, email, save.', '讲解、写邮件、存文件。')])
    a, b = 3.0, 6.0
    texts = ([['hey can u send me', 'that report thx'], ['Could you please send me', 'the report? Thank you.'], ['¿Podrías enviarme el', 'informe? Gracias.']] if lang == 'en'
             else [['那个报告你赶紧', '发我一下 急用'], ['方便的话，请把报告', '发给我，谢谢。'], ['Could you please send', 'me the report? Thanks.']])
    k.body += k.box(380, 36, 456, 122)
    spans = [(0, a), (a + .2, b), (b + .2, 9.6)]
    for i, rows in enumerate(texts):
        k.body += k.group(k.show(spans[i], base=int(i == 2)), ''.join(k.text(408, 90 + j * 36, s, 26, c['sub'] if i == 0 else None, 400 if i == 0 else 600) for j, s in enumerate(rows)))
    shine = k.key([(0, 'transform:translateX(0);opacity:0'), (a - .05, 'transform:translateX(0);opacity:0'), (a, 'transform:translateX(0);opacity:.5'), (a + .5, 'transform:translateX(400px);opacity:0'), (a + .52, 'transform:translateX(0);opacity:0'), (b - .05, 'transform:translateX(0);opacity:0'), (b, 'transform:translateX(0);opacity:.5'), (b + .5, 'transform:translateX(400px);opacity:0')], 'opacity:0', 'ease-out')
    k.body += k.group(shine, k.rect(384, 40, 48, 114, 14, c['blue']))
    names = [('/polish', '润色'), ('/translate', '翻译'), ('/summarize', '总结')]
    w = 456 / 3
    for i, (cmd, zh) in enumerate(names):
        x = 380 + i * w
        hot = [(a - .5, a + .7)] if i == 0 else [(b - .5, b + .7)] if i == 1 else None
        k.body += k.box(x + 2, 196, w - 14, 78 if lang == 'zh' else 56, 14)
        if hot: k.body += k.group(k.show(*hot), k.rect(x + 2, 196, w - 14, 78 if lang == 'zh' else 56, 14, c['soft']))
        k.body += k.text(x + w / 2 - 5, 231, cmd, 19, weight=600, extra='text-anchor="middle"')
        if lang == 'zh': k.body += k.text(x + w / 2 - 5, 258, zh, 15, c['sub'], extra='text-anchor="middle"')
    k.cursor([(0, 1.6, 800, 316, []), (2.5, 3.5, 380 + w / 2 + 14, 238, [2.95]), (5.1, 6.6, 380 + w * 1.5 + 14, 238, [5.95]), (7.8, 10, 800, 316, [])], (380 + w * 1.5 + 14, 238))
    return k.svg(k.t('A rough sentence. A click on /polish makes it polite, a click on /translate turns it into Spanish.', '一句随手写的话。点 /polish 变得体，点 /translate 变成英文。'))


# ---------- the film: one take, the camera follows the mouse ----------
# How it moves: show the whole window first, push in once, stay close and pan with the mouse, pull back at the end.
# The camera eases like a dolly (sine), the mouse never freezes, and the frame holds still while there is something to read.
def sine(t): return .5 - .5 * math.cos(math.pi * min(1, max(0, t)))


class Shots:
    """Camera positions: (start, end, x, y, zoom). x and y are the point of the window in the middle of the frame."""

    def __init__(self, first, shots, stage):
        self.stage, self.first, self.list, at = stage, first, [], first
        for n, (a, b, x, y, z) in enumerate(shots):
            until = shots[n + 1][0] if n + 1 < len(shots) else b
            creep = 1.035 if n + 1 < len(shots) else 1
            self.list.append((a, b, at, (x, y, z), until, creep))
            at = (x, y, z * creep)

    def at(self, t):
        now = self.first
        for a, b, p, q, until, creep in self.list:
            if t < a: return now
            if t < b:
                e = sine((t - a) / (b - a))
                z = p[2] * (q[2] / p[2]) ** e
                # Zooming towards a fixed point looks like a push, not like a slide.
                w = e if abs(q[2] / p[2] - 1) < .02 else (1 - p[2] / z) / (1 - p[2] / q[2])
                far = math.hypot(q[0] - p[0], q[1] - p[1])
                lift = 1 - min(.13, far / 2600) * math.sin(math.pi * e) if abs(q[2] / p[2] - 1) < .3 else 1
                return p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, z * lift
            now = (q[0], q[1], q[2] * creep ** sine((t - b) / max(.01, until - b)))
        return now

    def screen(self, t, x, y):
        cx, cy, z = self.at(t)
        return self.stage[0] + (x - cx) * z, self.stage[1] + (y - cy) * z


class Hand:
    """The mouse, in window coordinates: (start, end, x, y). It travels in slight arcs."""

    def __init__(self, first, moves): self.first, self.moves = first, moves

    def at(self, t):
        x, y = self.first
        for n, (a, b, tx, ty, *straight) in enumerate(self.moves):
            if t < a: break
            e = sine((t - a) / (b - a))
            bow = 0 if straight else .09 * math.sin(math.pi * e) * (1 if n % 2 else -1)
            x, y = x + (tx - x) * e - (ty - y) * bow, y + (ty - y) * e + (tx - x) * bow
            if t < b: break
        return x + 1.3 * math.sin(t * 1.9), y + 1.1 * math.cos(t * 1.5)


def track(k, fn, still, tolerance=.35, step=.05):
    """A class that follows fn(second) -> [(name, unit, digits, weight, value)], with as few keyframes as possible."""
    n = round(k.T / step)
    rows = [fn(i * step) for i in range(n)]
    rows.append(rows[0])
    keep, stack = {0, n}, [(0, n)]
    while stack:
        a, b = stack.pop()
        worst, where = 0, None
        for i in range(a + 1, b):
            p = (i - a) / (b - a)
            off = max(abs(v[4] - (u[4] + (w[4] - u[4]) * p)) * v[3] for u, v, w in zip(rows[a], rows[i], rows[b]))
            if off > worst: worst, where = off, i
        if worst > tolerance: keep.add(where); stack += [(a, where), (where, b)]
    def css(row):
        parts, i = [], 0
        while i < len(row):
            name, unit, digits, _, v = row[i]
            if name == 'translate': parts.append(f'translate({v:.1f}px,{row[i + 1][4]:.1f}px)'); i += 2
            else: parts.append(f'{name}({v:.{digits}f}{unit})'); i += 1
        return 'transform:' + ' '.join(parts)
    k.n += 1
    steps = ''.join(f'{i / n * 100:.2f}%{{{css(rows[i])}}}' for i in sorted(keep))
    k.css += f'.a{k.n}{{{css(fn(still))};animation:a{k.n} {k.T}s infinite linear}}@keyframes a{k.n}{{{steps}}}'
    return f'a{k.n}'


FILM = 23


def window(k):
    """The DSH window, 760 by 440, with everything that happens in it."""
    c, t, T = k.c, k.t, k.T
    W, H = 760, 440

    def card(x, y, w, h, r, fill=None):  # Blurred shadows would be drawn again for every frame of the camera.
        far = float(c['shadow'])
        return ''.join(k.rect(x - g, y - g + 3 + g, w + 2 * g, h + 2 * g, r + g, '#000', f'opacity="{far * o:.3f}"') for g, o in ((9, .10), (5, .16), (2, .24))) + k.rect(x, y, w, h, r, fill or c['panel'], f'stroke="{c["line"]}"')

    def pop(a, b, s, x=0, y=0):
        cls = k.key([(0, 'transform:translateY(7px) scale(.96);opacity:0'), (a, 'transform:translateY(7px) scale(.96);opacity:0'), (a + .24, 'transform:none;opacity:1'), (b, 'transform:none;opacity:1'), (b + .18, 'transform:translateY(4px) scale(.98);opacity:0')], f'opacity:0;transform-origin:{x}px {y}px', 'cubic-bezier(.2,.9,.3,1)')
        return k.group(cls, s)

    def swap(at, before, after, back=T - .75):
        return k.group(k.show((0, at), (back, T), base=1), before) + k.group(k.show((at + .06, back - .1)), after)

    s = card(0, 0, W, H, 16) + f'<path d="M0 16A16 16 0 0 1 16 0H150V{H}H16A16 16 0 0 1 0 {H - 16}Z" fill="{c["side"]}"/><path d="M150 0V{H}M150 44H{W}" stroke="{c["line"]}"/>'
    s += ''.join(f'<circle cx="{20 + i * 16}" cy="21" r="5" fill="{f}"/>' for i, f in enumerate(('#FF5F57', '#FEBC2E', '#28C840')))
    s += k.rect(12, 50, 126, 26, 8, c['hover']) + ''.join(k.rect(22, 59 + i * 28, w, 8, 4, c['faint']) for i, w in enumerate((92, 74, 98, 66, 84)))
    s += k.rect(172, 17, 118, 10, 5, c['faint'])
    # the question
    s += k.rect(520, 62, 214, 34, 17, c['soft']) + k.text(627, 84, t('Make the page nicer', '把页面弄好看点'), 15, extra='text-anchor="middle"')

    # 1. undo, in the card with the changed files
    u, gone = 2.75, 7.6
    w1, w2 = t(88, 80), t(112, 80)
    files = card(190, 146, 410, 112, 12) + f'<path d="M190 188H600" stroke="{c["line"]}"/>'
    pale = k.key([(0, 'opacity:1'), (u + .1, 'opacity:1'), (u + .35, 'opacity:.45'), (gone + 1, 'opacity:.45'), (gone + 1.1, 'opacity:1')], '', 'linear')
    rows = k.text(208, 173, t('Edited 2 files', '已编辑 2 个文件'), 16, weight=600)
    for i, (f, a, b) in enumerate((('index.html', 24, 18), ('style.css', 9, 6))):
        rows += k.icon('file', 207, 197 + i * 28, 16) + k.text(232, 211 + i * 28, f, 14.5)
        rows += k.text(584, 211 + i * 28, f'<tspan fill="{c["green"]}">+{a}</tspan><tspan dx="7" fill="{c["red"]}">−{b}</tspan>', 14.5, weight=600, extra='text-anchor="end"')
    files += k.group(pale, rows)
    files += k.group(k.show((0, u + .06), (gone + 1, T), base=1), k.button(592 - w1, 152, w1, 30, 'back', t('Undo', '撤销'), size=15))
    files += k.group(k.show((u + .16, gone + .9)), k.button(592 - w2, 152, w2, 30, 'again', t('Put back', '恢复'), False, 15))
    files += pop(u + .3, 5.1, k.rect(600 - t(134, 116), 270, t(134, 116), 34, 17, c['blue']) + k.icon('check', 611 - t(134, 116), 278, 17, '#fff') + k.text(634 - t(134, 116), 292, t('Files are back', '文件回来了'), 14, '#fff', 600), 540, 270)
    s += k.rect(190, 116, 330, 9, 4.5, c['faint'])
    # While the camera looks at the top bar, a different answer takes this place.
    s += k.group(k.show((0, gone), (T - .7, T), base=1), files)

    # 4. how it answers
    r, pick, n0 = 15.0, 16.15, 11.95
    long = (('I made the heading larger, gave the photo round', 'corners and changed the button to a clearer blue.', 'I also moved the text up a little, so everything', 'lines up now, and the photo loads faster.') if k.lang == 'en'
            else ('我把标题放大了一些，给照片加了圆角，按钮也换成', '了更清楚的蓝色。旁边的文字往上挪了一点，现在整', '个页面都对齐了。另外我还压缩了照片，这样在手机', '上打开也会更快。'))
    spin = k.key([(0, 'transform:rotate(0)'), (T, f'transform:rotate({360 * 20}deg)')], 'transform-origin:199px 155px', 'linear')
    s += k.group(k.show((gone + .1, n0 - .15)), f'<g class="{spin}"><circle cx="199" cy="155" r="8" fill="none" stroke="{c["blue"]}" stroke-width="2.4" stroke-dasharray="34 17" stroke-linecap="round"/></g>' + k.text(218, 160.5, t('Working…', '正在干活…'), 16, c['blue']))
    answer = k.group(k.show((n0 - .05, pick + .15)), ''.join(k.text(190, 160 + i * 23, x, 16) for i, x in enumerate(long)))
    answer += pop(pick + .25, T - .9, k.text(190, 160, t('Bigger heading, round photo, clearer button.', '标题更大，照片圆角，按钮更清楚。'), 16, weight=600), 190, 160)
    s += answer

    # the input box
    m, d, full = 5.85, 6.9, 8.35
    b2 = 11.0
    typed, menu = 18.55, 18.65
    s += card(176, 330, 562, 74, 16) + k.group(k.show((0, typed), (T - 1.3, T), base=1), k.rect(196, 348, 170, 9, 4.5, c['faint'])) + f'<circle cx="712" cy="380" r="14" fill="{c["blue"]}"/>' + k.icon('send', 704, 372, 16, '#fff')
    s += k.group(k.show((typed + .02, T - 1.7)), k.text(196, 358, '/', 17, weight=500) + f'<rect x="204" y="343" width="1.6" height="19" fill="{c["blue"]}"/>')
    lw = t(78, 66)
    s += k.group(k.show((r - .35, 17.6)), k.rect(188, 368, 32 + lw, 28, 8, c['hover'])) + k.icon('reply', 195, 373, 18)
    s += k.group(k.show((pick + .1, T - .7)), k.text(220, 387, t('Short', '简短'), 14.5, c['ink'], 500))

    # 2. the length of the conversation
    s += k.group(k.show((m - .4, 9.7)), k.rect(556, 409, 160, 26, 8, c['hover'])) + k.rect(566, 420, 40, 5, 2.5, c['faint'])
    bar = k.key([(0, 'transform:scaleX(.19)'), (d + .1, 'transform:scaleX(.19)'), (d + .45, 'transform:scaleX(.38)'), (d + .8, 'transform:scaleX(.95)'), (full, 'transform:scaleX(1)'), (full + .45, 'transform:scaleX(.12)'), (T - .6, 'transform:scaleX(.12)'), (T, 'transform:scaleX(.19)')], 'transform-origin:566px 420px;transform:scaleX(.19)', 'cubic-bezier(.4,0,.2,1)')
    s += k.group(bar, k.rect(566, 420, 40, 5, 2.5, c['blue']))
    def meter(x, *span, base=0): return k.group(k.show(*span, base=base, fade=.04), k.text(615, 427, x, 14, c['sub'], extra='style="font-variant-numeric:tabular-nums"'))
    s += meter('190K / 1M', (0, d + .3), (T - .5, T), base=1) + meter('190K / 500K', (d + .34, d + .58)) + meter('190K / 200K', (d + .62, full + .15)) + meter('24K / 200K', (full + .2, T - .55))
    p = card(508, 292, 224, 106, 14) + k.text(524, 320, t('Auto-compact', '自动压缩'), 15, weight=600)
    def value(x, *span): return k.group(k.show(*span, fade=.04), k.text(716, 324, x, 26, weight=700, extra='text-anchor="end" letter-spacing="-.6"'))
    p += value('1M', (0, d + .3)) + value('500K', (d + .34, d + .58)) + value('200K', (d + .62, T))
    p += k.rect(526, 346, 188, 4, 2, c['faint'])
    knob = lambda x: 706 - 128 * sine((x - d) / .9)
    p += f'<g class="{track(k, lambda x: [("translate", "px", 1, 1, knob(x) - 706), ("", "", 1, 1, 0)], 9)}"><circle cx="706" cy="348" r="10" fill="#fff" stroke="{c["line"]}"/></g>'
    p += k.text(526, 382, t('Shorten the chat at this length', '聊到这么长就压缩'), 13, c['sub'])
    s += pop(m + .05, 9.6, p, 636, 398)
    s += pop(full + .4, 9.6, k.rect(548 - t(196, 118), 408, t(196, 118), 28, 14, c['blue']) + k.icon('check', 557 - t(196, 118), 413.5, 16, '#fff') + k.text(578 - t(196, 118), 427, t('Conversation shortened', '对话变短了'), 13, '#fff', 600), 546, 422)

    # 3. tell me when it is done
    bw = t(168, 108)
    x0 = 746 - bw
    s += k.group(k.show((5, T - .6), base=1), k.group(k.show((b2 - .4, 13.6)), k.rect(x0, 7, bw, 30, 15, c['hover']))
                 + k.group(k.show((0, b2 + .02), (T - .5, T), base=1), k.icon('bell', x0 + 11, 13, 17) + k.text(x0 + 35, 27, t('Tell me when done', '做完叫我'), 14.5, c['sub']))
                 + k.group(k.show((b2 + .1, T - .7)), k.icon('bell', x0 + 11, 13, 17, c['blue'], c['soft']) + k.text(x0 + 35, 27, t('Will tell you', '会叫你'), 14.5, c['blue'], 600)))
    note = card(486, 56, 252, 62, 14) + k.rect(500, 70, 34, 34, 9, c['blue']) + k.icon('check', 507, 77, 20, '#fff')
    note += k.text(546, 84, t('Done', '做完了'), 15, weight=600) + k.text(546, 104, t('Your page is ready.', '页面改好了。'), 13.5, c['sub'])
    slide = k.key([(0, 'transform:translateX(60px);opacity:0'), (n0, 'transform:translateX(60px);opacity:0'), (n0 + .45, 'transform:none;opacity:1'), (13.7, 'transform:none;opacity:1'), (14.1, 'transform:translateX(30px);opacity:0')], 'opacity:0', 'cubic-bezier(.2,.9,.3,1)')
    s += k.group(slide, note)

    # 4. its panel
    q = card(184, 262, 258, 98, 14)
    def pair(y, name, a, b, at=None):
        z = k.text(200, y + 20, name, 14, c['sub'])
        z += k.rect(274, y, 152, 30, 9, c['hover'])
        on = lambda x: k.rect(x, y + 3, 72, 24, 7, c['chosen'], f'stroke="{c["line"]}"')
        if at:
            z += f'<g class="{track(k, lambda v: [("translate", "px", 1, 1, 74 * sine((v - at) / .25)), ("", "", 1, 1, 0)], 17)}">{on(277)}</g>'
        else: z += on(277)
        return z + k.text(313, y + 20, a, 13.5, weight=500, extra='text-anchor="middle"') + k.text(387, y + 20, b, 13.5, weight=500, extra='text-anchor="middle"')
    q += pair(274, t('Language', '语言'), t('English', '中文'), t('中文', 'English')) + pair(316, t('Length', '长短'), t('Normal', '正常'), t('Short', '简短'), pick)
    s += pop(r + .05, 17.5, q, 210, 360)

    # 5. commands of other tools
    v = card(184, 180, 366, 142, 14)
    hot = lambda x: 44 * (sine((x - 19.35) / .3) + sine((x - 19.95) / .3))
    v += f'<g class="{track(k, lambda x: [("translate", "px", 1, 1, 0), ("", "", 1, 1, hot(x))], 20.5)}">{k.rect(190, 186, 354, 42, 9, c["hover"])}</g>'
    for i, (name, tool, col) in enumerate((('/ship', 'Claude Code', '#D97757'), ('/review', 'Cursor', '#8A8F98'), ('/deploy', 'Gemini CLI', '#4C8DF6'))):
        y = 186 + i * 44
        v += k.icon('file', 201, y + 12, 18, col) + k.text(230, y + 27, name, 15.5, weight=600) + k.text(532, y + 27, tool, 14, c['sub'], extra='text-anchor="end"')
    s += pop(menu, 20.9, v, 200, 322)
    return s


def film(c, lang, w, h, stage, view, caption, first, close, dots):
    """view: clip and fade of the stage; first and close: the whole window and the four close-ups; caption: draws page n; dots: where the pages are shown."""
    k = Card(c, lang, FILM, w=w, h=h)
    T = k.T
    shots = Shots(first, [(a, b, *to) for (a, b), to in zip(((1.35, 2.5), (4.65, 5.75), (9.75, 10.9), (13.8, 14.95), (20.95, 22.3)), (*close, first))], stage)
    w1, bw = k.t(88, 80), k.t(168, 108)
    hand = Hand((470, 300), [(.5, 1.3, 440, 268), (1.35, 2.45, 592 - 22, 176), (3.5, 4.6, 618, 232), (4.65, 5.6, 640, 424), (6.2, 6.8, 707, 350), (6.9, 7.8, 579, 350, 1), (8.2, 9.3, 620, 404), (9.7, 10.75, 746 - 22, 27), (11.6, 12.6, 700, 142), (13.8, 14.8, 207, 384), (15.4, 15.95, 389, 334), (16.7, 17.4, 420, 372), (17.6, 18.2, 300, 358), (18.9, 19.3, 330, 210), (19.35, 19.65, 330, 254, 1), (19.95, 20.25, 330, 298, 1), (20.95, 22.4, 470, 300)])
    clicks = (2.75, 5.8, 6.87, 11.0, 15.0, 16.15, 18.4)
    k.body += view[0]

    def cam(t):
        x, y, z = shots.at(t)
        return [('translate', 'px', 1, 1, stage[0] - x * z), ('', '', 1, 1, stage[1] - y * z), ('scale', '', 4, 420, z)]
    k.body += f'<g {view[1]}>{k.group(track(k, cam, 0), window(k))}'

    def mouse(t):
        x, y = shots.screen(t, *hand.at(t))
        x2, _ = shots.screen(t + .05, *hand.at(t + .05))
        lean = max(-9, min(9, (x2 - x) * .55))
        return [('translate', 'px', 1, 1, x), ('', '', 1, 1, y), ('rotate', 'deg', 1, .35, lean)]
    press = [(0, 'transform:scale(1)')]
    for n in clicks:
        long = .95 if n == 6.87 else .06
        press += [(n - .1, 'transform:scale(1)'), (n, 'transform:scale(.8)'), (n + long, 'transform:scale(.8)'), (n + long + .16, 'transform:scale(1)')]
        if n == 6.87: continue
        x, y = shots.screen(n, *hand.at(n))
        ring = k.key([(0, 'transform:scale(.2);opacity:0'), (n - .02, 'transform:scale(.2);opacity:0'), (n, 'transform:scale(.3);opacity:.5'), (n + .5, 'transform:scale(1.3);opacity:0')], 'opacity:0', 'ease-out')
        k.body += f'<g transform="translate({x:.1f} {y:.1f})"><circle class="{ring}" r="26" fill="{c["blue"]}"/></g>'
    arrow = '<path d="M0 0V21.5L5.3 16.7L8.7 24.6L12.4 23L9 15.3H16.2Z" fill="#111" stroke="#fff" stroke-width="1.7" stroke-linejoin="round" transform="scale(1.18)"/>'
    k.body += k.group(track(k, mouse, 0), k.group(k.key(press, ''), arrow)) + '</g>' + view[2]

    # the pages: a line of text that turns like a page, and a dot that fills up
    turn = (0, 1.55, 5.05, 10.15, 14.2, 17.8, 21.3)
    for n in range(6):
        a, b = turn[n], turn[n + 1]
        up, down = 'transform:translateY(-22px);opacity:0', 'transform:translateY(22px);opacity:0'
        if n == 0: frames = [(0, 'transform:none;opacity:1'), (b - .3, 'transform:none;opacity:1'), (b, up), (T - 1.75, up), (T - 1.74, down), (T - 1.3, 'transform:none;opacity:1')]
        else: frames = [(0, down), (a, down), (a + .42, 'transform:none;opacity:1'), (b - .3, 'transform:none;opacity:1'), (b, up)]
        k.body += k.group(k.key(frames, 'opacity:1' if n == 0 else 'opacity:0', 'cubic-bezier(.3,0,.2,1)'), caption(k, n))
    x, y = dots
    for n in range(1, 6):
        a, b, px = turn[n], turn[n + 1], x + (n - 1) * 34
        on = k.show((a, b), fade=.25)
        off = k.key([(0, 'opacity:1'), (a - .25, 'opacity:1'), (a, 'opacity:0'), (b, 'opacity:0'), (b + .25, 'opacity:1')], 'opacity:1', 'linear')
        k.body += f'<circle class="{off}" cx="{px}" cy="{y}" r="3.5" fill="{c["faint"]}"/>'
        grow = k.key([(0, 'transform:translateX(-26px)'), (a, 'transform:translateX(-26px)'), (b - .1, 'transform:translateX(0)'), (b + .3, 'transform:translateX(0)'), (b + .31, 'transform:translateX(-26px)')], '', 'linear')
        k.body += k.group(on, f'<clipPath id="d{n}"><rect x="{px - 13}" y="{y - 3.5}" width="26" height="7" rx="3.5"/></clipPath>' + k.rect(px - 13, y - 3.5, 26, 7, 3.5, c['faint']) + f'<g clip-path="url(#d{n})">{k.group(grow, k.rect(px - 13, y - 3.5, 26, 7, 3.5, c["ink"]))}</g>')
    return k


PAGES = (('One click undoes it.', '点一下就撤销。'), ('You set the limit.', '到多长压缩，你定。'), ('Go get a coffee.', '去喝杯咖啡，做完叫你。'), ('Shorter? Click.', '想听短的，点一下。'), ('Bring your commands.', '别的工具的命令，照用。'))


def hero(c, lang):
    def caption(k, n):
        mid = 'text-anchor="middle"'
        if n == 0: return k.text(440, 62, 'dsh-crossover', 42, weight=700, extra=mid + ' letter-spacing="-1"') + k.text(440, 96, k.t('Small buttons for DeepSeek Harness, right where you need them.', '给 DeepSeek Harness 加几个小按钮，就在你用得到的地方。'), 18, c['sub'], extra=mid)
        return k.text(440, 78, k.t(*PAGES[n - 1]), 40, weight=700, extra=mid + ' letter-spacing="-.9"')
    fade = f'<linearGradient id="fade" x2="0" y2="1"><stop stop-color="{c["bg"]}"/><stop offset="1" stop-color="{c["bg"]}" stop-opacity="0"/></linearGradient>'
    k = film(c, lang, 880, 580, (440, 327), ('<clipPath id="stage"><rect y="118" width="880" height="418"/></clipPath>' + fade, 'clip-path="url(#stage)"', '<rect y="117" width="880" height="26" fill="url(#fade)"/><rect y="511" width="880" height="26" fill="url(#fade)" transform="rotate(180 440 524)"/>'), caption, (380, 222, .87), ((412, 206, 1.86), (560, 368, 1.86), (474, 116, 1.5), (398, 268, 1.47)), (372, 559))
    return k.svg(k.t('One take through a DSH window. The camera follows the mouse from button to button: undo next to the changed files, a slider for the length of the conversation, tell me when done, shorter answers, and the commands of other tools.', '一镜到底看 DSH 窗口，镜头跟着鼠标走过每个按钮：文件旁边的撤销、对话长度的滑块、做完叫我、回答长短，还有别的工具的命令。'))


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    for name, draw in dict(hero=hero, undo=undo, compact=compact, away=away, reply=reply, commands=commands, writing=writing).items():
        for lang in ('en', 'zh'):
            for theme, colors in (('light', LIGHT), ('dark', DARK)):
                (OUT / f'{name}{"" if lang == "en" else "-zh"}-{theme}.svg').write_text(draw(colors, lang), encoding='utf-8')
    print(sum(f.stat().st_size for f in OUT.glob('*.svg')) // 1024, 'KB')
