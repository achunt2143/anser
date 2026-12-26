#!/bin/bash
# run.sh <slot a|b> <log> [seconds]
cd "$(dirname "$0")"; S=$1; L=$2; D=disk.img; [ -e k/Image ] || { zcat k/boot/vmlinuz* > k/Image 2>/dev/null || cp k/boot/vmlinuz* k/Image; }
(cd ov && find . | LC_ALL=C sort | cpio -o -H newc --quiet --owner=0:0 | gzip -1) > ov-$S.gz; cp ../ramdisk rd-$S.img; truncate -s %4 rd-$S.img; cat ov-$S.gz >> rd-$S.img
CMD="$(python3 -c "print(open('../../../backup/boot_b.img','rb').read(4096)[64:576].split(b'\0')[0].decode().replace('console=tty0',''))") androidboot.slot_suffix=_$S androidboot.serialno=VIRTUAL systemd.unified_cgroup_hierarchy=0 SYSTEMD_CGROUP_ENABLE_LEGACY_FORCE=1 loglevel=6 console=ttyAMA0 systemd.log_target=console systemd.show_status=1 systemd.journald.forward_to_console=1 systemd.journald.max_level_console=info systemd.set_credential_binary=systemd.extra-unit.anser-check.service:$(printf "[Unit]\nAfter=basic.target\n[Service]\nExecStart=/bin/sh /userdata/anser/check.sh\n" | base64 -w0) systemd.wants=anser-check.service systemd.set_credential_binary=systemd.unit-dropin.android-system.service:$(printf "[Service]\nExecStartPost=\n" | base64 -w0)"
export TMPDIR=/tmp/claude-1000/s/279671294351/scratchpad/vmtmp; mkdir -p $TMPDIR
exec timeout ${3:-100} q/usr/bin/qemu-system-aarch64 -L q/usr/share/qemu -M virt -cpu max,pauth-impdef=on,sve=off -accel tcg,thread=multi -smp ${CPUS:-4} -m 2600 -display none -monitor none -serial file:$L \
  -kernel k/Image -initrd rd-$S.img -append "$CMD" -drive if=none,id=d,file=$D,format=raw,cache=unsafe,snapshot=on -device sdhci-pci -device ${CARD:-emmc},drive=d \
  -nic none -no-reboot
