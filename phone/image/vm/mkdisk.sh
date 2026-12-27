#!/bin/bash
# The phone's storage for the virtual phone: its partition table, little in it.
set -e; cd "$(dirname "$0")"; O=~/anser-work/out/phone; D=disk.img; rm -f disk.img disk-a.img; truncate -s 32G $D
dd if=gpt-head.bin of=$D conv=notrunc status=none; dd if=gpt-tail.bin of=$D bs=512 seek=$((61071360-40)) conv=notrunc status=none
ext() { mke2fs -q -F -t ext4 -O ^metadata_csum_seed,^orphan_file -E offset=$(($1*512)),lazy_itable_init=1,lazy_journal_init=1 ${4:+-d $4} -L "$3" $D $2; }
fakeroot mke2fs -q -F -t ext4 -d droid android-rootfs.img 32M
rm -rf data; mkdir data; ln $O/anser.img data/anser.img; ln android-rootfs.img data/; mkdir -p data/anser data/luneos-data data/android-data; echo "LuneOS's own" > data/luneos-data/mark; echo x > data/rootfs.img
rsync -a --link-dest=$O/anser/ $O/anser/ data/anser/
printf 'ANSER_PLATFORM=offscreen\nANSER_DEV=dev\n' > data/anser/system.env; rm data/anser/run/profile/user.js; sed 's/webrender.software", false/webrender.software", true/; s/webrender.all", true/webrender.all", false/' $O/anser/run/profile/user.js > data/anser/run/profile/user.js
ext 4352 32M persist; ext 3587432 64M vendor vend; ext 5328232 64M vendor vend
ext 7217152 20480M userdata data
for p in 453632 584704; do dd if=$O/anser-boot.img of=$D bs=512 seek=$p conv=notrunc status=none; done
debugfs -w -R "write check.sh anser/check.sh" "$D?offset=$((7217152*512))" >/dev/null 2>&1
python3 grow.py $D
sums() { { dd if=$D bs=512 count=34; dd if=$D bs=512 skip=$((67108864-33)) count=33; } 2>/dev/null | md5sum | cut -c1-32; }
echo "table with slot a: $(sums)" > sums-disk; ../anser-slot-pc b $D; echo "table with slot b: $(sums)" >> sums-disk; cat sums-disk
du -m $D | cut -f1
