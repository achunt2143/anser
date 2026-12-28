#!/bin/sh
# Makes out/phone/org.anser.start_<version>_all.ipk, the LuneOS app that restarts the phone into Anser.
set -e
H=$(cd "$(dirname "$0")" && pwd); O=$H/../../out/phone; ID=org.anser.start
V=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' "$H/app/appinfo.json")
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
P=$W/data/usr/palm; mkdir -p "$P/applications/$ID" "$P/services/$ID.service" "$P/packages/$ID" "$W/control" "$O"
cp -r "$H/app/." "$P/applications/$ID/"; cp -r "$H/service/." "$P/services/$ID.service/"
echo "{ \"id\": \"$ID\", \"version\": \"$V\", \"app\": \"$ID\", \"services\": [ \"$ID.service\" ] }" > "$P/packages/$ID/packageinfo.json"
cat > "$W/control/control" <<C
Package: $ID
Version: $V
Section: misc
Priority: optional
Architecture: all
Installed-Size: $(du -sb "$W/data" | cut -f1)
Maintainer: Anser
Description: Restarts the phone into Anser
webOS-Package-Format-Version: 2
C
echo 2.0 > "$W/debian-binary"
for part in control data; do
  tar -C "$W/$part" --owner=0 --group=0 --numeric-owner --mode=go-w -czf "$W/$part.tar.gz" .
done
ipk=$O/${ID}_${V}_all.ipk; rm -f "$ipk"
(cd "$W" && ar rc "$ipk" debian-binary control.tar.gz data.tar.gz)
echo "$(realpath --relative-to="$PWD" "$ipk"), $(stat -c %s "$ipk") bytes"
