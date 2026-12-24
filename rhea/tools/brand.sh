#!/bin/bash
# Draws Anser's mark in the sizes Gaia's branding uses (ImageMagick).
cd "$(dirname "$0")/.." || exit 1
B=shared/resources/branding/anser; F=skin/fonts/Inter.ttf; T=$(mktemp -d)
mkdir -p $B
# mark <px> <file>: the white goose; tile <px> <file>: on its coloured ground
mark() { magick -background none -density 1200 skin/brand/anser.svg -resize "$1x$1" "$2"; }
tile() {
  local r=$(($1 * 26 / 100))
  magick -size "$1x$1" gradient:'#5b6bff'-'#c0457f' \
    \( -size "$1x$1" xc:none -fill white -draw "roundrectangle 0,0,$(($1-1)),$(($1-1)),$r,$r" \) \
    -alpha off -compose CopyOpacity -composite "$T/ground.png"
  mark $(($1 * 66 / 100)) "$T/m.png"
  magick "$T/ground.png" "$T/m.png" -gravity center -compose over -composite "$2"
}
# screen <w> <h> <mark px> <file>
screen() {
  mark "$3" "$T/m.png"
  magick -size "$1x$2" xc:'#101114' "$T/m.png" -gravity center \
    -geometry "+0-$(($3 / 3))" -composite -font $F -fill white -stroke white \
    -strokewidth "$(($3 / 90))" -pointsize $(($3 * 34 / 100)) \
    -annotate "+0+$(($3 / 2))" 'anser' "$4"
}
for s in ': 1' '@1.5x: 1.5' '@2x: 2' '@2.25x: 2.25'; do
  x=${s%%:*}; n=$(echo "${s##*: } * 100 / 1" | bc)
  tile $((165 * n / 100)) "$B/about_logo$x.png"
  screen $((320 * n / 100)) $((480 * n / 100)) $((110 * n / 100)) "$B/initlogo$x.png"
  screen $((320 * n / 100)) $((480 * n / 100)) $((90 * n / 100)) "$B/powered$x.png"
  h=$((53 * n / 100)); tile $h "$T/t.png"
  magick -size "$((200 * n / 100))x$h" xc:none "$T/t.png" -gravity west -composite \
    -font $F -fill '#17181c' -stroke '#17181c' -strokewidth 1 \
    -pointsize $((h * 60 / 100)) -annotate "+$((h * 125 / 100))+0" 'anser' "$B/logosmall$x.png"
done
screen 1280 800 220 "$B/initlogo_large.png"
cp shared/resources/branding/unofficial/privacy_sprite*.png $B/
for n in 1 1.5 2 2.25; do
  x=$([ $n = 1 ] || echo "@${n}x"); s=$(echo "32 * $n / 1" | bc)
  tile "$s" "$T/p.png"
  magick "$B/privacy_sprite$x.png" \( -size "${s}x${s}" xc:none \) -gravity northwest \
    -compose copy -composite "$T/p.png" -compose over -composite "$B/privacy_sprite$x.png"
done
for n in 84 126 142 189 284 336; do tile $n "$B/browser_$n.png"; done
rm -rf "$T"
