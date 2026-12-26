#!/bin/bash
# Copies the parts of LuneOS's system that Anser needs from the phone to
# work/base.tar. Reads only; LuneOS stays as it is. exclude.txt lists what is
# left out.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p work
adb push exclude.txt /tmp/anser-exclude.txt >/dev/null
# A second view of the system file, without what is mounted over it.
adb shell 'mkdir -p /tmp/anser-root && mount -o bind / /tmp/anser-root'
trap 'adb shell "umount /tmp/anser-root && rmdir /tmp/anser-root; rm -f /tmp/anser-exclude.txt"' EXIT
# "| cat": tar will not write to what it takes for a terminal.
adb exec-out 'cd /tmp/anser-root && { tar --numeric-owner --xattrs --xattrs-include=security.capability -X /tmp/anser-exclude.txt -cf - . 2>/tmp/anser-tar.log; echo $? >/tmp/anser-tar.rc; } | cat' > work/base.part
[ "$(adb shell cat /tmp/anser-tar.rc)" = 0 ] || { adb shell 'tail -n 5 /tmp/anser-tar.log'; exit 1; }
tar -tf work/base.part > work/base.lst
mv work/base.part work/base.tar
echo "$(wc -l < work/base.lst) files, $(du -m work/base.tar | cut -f1) MB"
