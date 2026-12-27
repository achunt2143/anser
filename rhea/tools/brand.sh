#!/bin/bash
# Draws the wallpaper, and Anser's mark in the sizes Gaia's branding uses.
# Needs ImageMagick, and Chrome or Chromium to draw the feathers.
cd "$(dirname "$0")/.." || exit 1
B=shared/resources/branding/anser; T=$(mktemp -d); mkdir -p $B
F=skin/fonts/FiraSans-LightItalic.ttf
CHROME=$(command -v google-chrome chromium chromium-browser | head -1)
draw() { # <svg> <width> <height> <png>, on a clear ground
  echo "<style>*{margin:0}img{display:block;width:$2px;height:$3px}</style><img src='file://$PWD/$1'>" > "$T/page.html"
  "$CHROME" --headless=new --disable-gpu --no-first-run --hide-scrollbars \
    --allow-file-access-from-files --default-background-color=00000000 \
    --user-data-dir="$T/chrome" --window-size="$2,$3" --screenshot="$4" \
    "file://$T/page.html" > /dev/null 2>&1
}
draw skin/brand/feathers.svg 1170 2532 "$T/feathers.png"
draw skin/brand/mark.svg 660 660 "$T/mark.png"
[ -s "$T/feathers.png" ] && [ -s "$T/mark.png" ] || { echo "could not draw"; exit 1; }
magick "$T/feathers.png" -quality 90 -sampling-factor 4:4:4 skin/wallpaper.jpg
magick -background none -density 1200 skin/brand/anser.svg -resize 800x800 "$T/goose.png"

tile() { magick "$T/mark.png" -resize "$1x$1" "$2"; }
screen() { # <w> <h> <goose px> <file>: the goose and the name over dark feathers
  magick "$T/feathers.png" -resize "$1x$2^" -gravity center -extent "$1x$2" \
    -fill '#3A0604' -colorize 62 \( "$T/goose.png" -resize "$3x$3" \) \
    -gravity center -geometry "+0-$(($3 / 3))" -composite \
    -font $F -fill white -pointsize $(($3 * 46 / 100)) \
    -annotate "+0+$(($3 * 55 / 100))" 'anser' "$4"
}
for s in ': 1' '@1.5x: 1.5' '@2x: 2' '@2.25x: 2.25'; do
  x=${s%%:*}; n=$(echo "${s##*: } * 100 / 1" | bc)
  tile $((165 * n / 100)) "$B/about_logo$x.png"
  screen $((320 * n / 100)) $((480 * n / 100)) $((120 * n / 100)) "$B/initlogo$x.png"
  screen $((320 * n / 100)) $((480 * n / 100)) $((96 * n / 100)) "$B/powered$x.png"
  h=$((53 * n / 100)); tile $h "$T/t.png"
  magick -size "$((200 * n / 100))x$h" xc:none "$T/t.png" -gravity west -composite \
    -font $F -fill '#14232B' -pointsize $((h * 76 / 100)) \
    -annotate "+$((h * 122 / 100))+0" 'anser' "$B/logosmall$x.png"
done
screen 1280 800 240 "$B/initlogo_large.png"
cp shared/resources/branding/unofficial/privacy_sprite*.png $B/
for n in 1 1.5 2 2.25; do
  x=$([ $n = 1 ] || echo "@${n}x"); s=$(echo "32 * $n / 1" | bc)
  tile "$s" "$T/p.png"
  magick "$B/privacy_sprite$x.png" \( -size "${s}x${s}" xc:none \) -gravity northwest \
    -compose copy -composite "$T/p.png" -compose over -composite "$B/privacy_sprite$x.png"
done
for n in 84 126 142 189 284 336; do tile $n "$B/browser_$n.png"; done
rm -rf "$T"
