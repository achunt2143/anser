#!/bin/bash
# page.sh <app> <page> <title> <colour> [background of the first paint] [script] : an app's page, drawn by src/<script>.ts,
# which is the page's name if none is given
cd "$(dirname "$0")/apps/$1" && mkdir -p "$(dirname "$2")" && cat > "$2.html" <<H
<!DOCTYPE html>
<html lang="en-US">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, user-scalable=no, initial-scale=1" />
    <meta name="theme-color" content="$4" />
    <title>$3</title>
    <style>html, body { background: ${5:-$4}; }</style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/${6:-$2}.ts"></script>
  </body>
</html>
H
