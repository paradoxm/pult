"""Draw the icon: python dev/icon.py | uvx cairosvg - --output-width 512 -o icon@2x.png"""

from math import cos, pi, sin


def at(part, radius):
    angle = pi * (1.17 - 1.34 * part)
    return f"{256 + radius * cos(angle):.1f} {292 - radius * sin(angle):.1f}"


COUNT, LIT = 14, 0.68
marks = "".join(
    f'<path d="M{at(i / COUNT, 158)}L{at(i / COUNT, 100)}" stroke-width="20" '
    f'stroke="{"#ffc247" if i / COUNT <= LIT else "#4a545e"}"/>'
    for i in range(COUNT + 1)
)
print(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">'
    '<rect width="512" height="512" rx="112" fill="#000"/>'
    f'<path d="M{at(0, 196)}A196 196 0 1 1 {at(1, 196)}" stroke="#4a545e" stroke-width="10"/>'
    f'<path d="M{at(0, 196)}A196 196 0 0 1 {at(LIT, 196)}" stroke="#ffc247" stroke-width="24" stroke-linecap="round"/>'
    f'{marks}<circle cx="{at(LIT, 196).split()[0]}" cy="{at(LIT, 196).split()[1]}" r="32" fill="#fff"/></svg>'
)
